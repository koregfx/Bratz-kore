"use server";

import { checkIsAdminForUser } from "@/lib/auth/admin";
import { getSupabaseServiceRoleClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type {
  CatalogOverrideRecord,
  CustomVariantInput,
  MergeMode,
  VariantDisplayBehavior,
} from "@/types";

export type AdminActionResult<T = void> =
  | { ok: true; data: T }
  | {
      ok: false;
      reason: "unconfigured" | "unauthenticated" | "forbidden" | "error";
      message?: string;
    };

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function sanitizeImageEntries(
  val: unknown,
): { src: string; thumb?: string; name: string; provider?: string }[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
    .map((x) => {
      const src = typeof x.src === "string" ? x.src.trim() : "";
      const rawThumb = typeof x.thumb === "string" ? x.thumb.trim() : "";
      return {
        src,
        thumb: rawThumb && isSafeHttpUrl(rawThumb) ? rawThumb : undefined,
        name:
          typeof x.name === "string" && x.name.trim()
            ? x.name.trim()
            : "extra.jpg",
        provider:
          typeof x.provider === "string" && x.provider.trim()
            ? x.provider.trim()
            : undefined,
      };
    })
    .filter((x) => Boolean(x.src) && isSafeHttpUrl(x.src));
}

function parseStringList(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((x): x is string => typeof x === "string");
}

function parseDisplayBehavior(
  val: unknown,
): VariantDisplayBehavior | undefined {
  if (val === "auto" || val === "grouped" || val === "separated") {
    return val;
  }
  return undefined;
}

function parseMergeMode(val: unknown): MergeMode | null {
  if (
    val === "images" ||
    val === "variant" ||
    val === "variant-grouped" ||
    val === "variant-separate"
  ) {
    return val;
  }
  return null;
}

function sanitizeCustomVariants(val: unknown): CustomVariantInput[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
    .map((x) => ({
      id:
        typeof x.id === "string" && x.id.trim()
          ? x.id.trim()
          : `var-${Date.now()}`,
      label:
        typeof x.label === "string" && x.label.trim()
          ? x.label.trim()
          : "Variante",
      year:
        typeof x.year === "number" && Number.isFinite(x.year) ? x.year : null,
      provider:
        typeof x.provider === "string" && x.provider.trim()
          ? x.provider.trim()
          : undefined,
      notes:
        typeof x.notes === "string" && x.notes.trim()
          ? x.notes.trim()
          : undefined,
      displayBehavior: parseDisplayBehavior(x.displayBehavior),
      images: sanitizeImageEntries(x.images),
    }));
}

function mapOverrideRow(row: {
  doll_id: string;
  title: string | null;
  brand: string | null;
  character: string | null;
  line: string | null;
  type: string | null;
  release_date?: string | null;
  year: number | null;
  generation: string | null;
  source: string | null;
  badges: unknown;
  hidden: boolean;
  merged_into_id: string | null;
  merge_mode: string | null;
  variant_label: string | null;
  cover_override: string | null;
  extra_images: unknown;
  hidden_image_srcs: unknown;
  custom_variants: unknown;
  admin_notes: string;
  updated_at: string;
}): CatalogOverrideRecord {
  return {
    dollId: String(row.doll_id),
    title: row.title ?? null,
    brand: row.brand ?? null,
    character: row.character ?? null,
    line: row.line ?? null,
    type: row.type ?? null,
    releaseDate: row.release_date ?? null,
    year: typeof row.year === "number" ? row.year : null,
    generation: row.generation ?? null,
    source: row.source ?? null,
    badges: Array.isArray(row.badges) ? parseStringList(row.badges) : null,
    hidden: Boolean(row.hidden),
    mergedIntoId: row.merged_into_id ?? null,
    mergeMode: parseMergeMode(row.merge_mode),
    variantLabel: row.variant_label ?? null,
    coverOverride: row.cover_override ?? null,
    extraImages: sanitizeImageEntries(row.extra_images),
    hiddenImageSrcs: parseStringList(row.hidden_image_srcs),
    customVariants: sanitizeCustomVariants(row.custom_variants),
    adminNotes: String(row.admin_notes || ""),
    updatedAt: String(row.updated_at || ""),
  };
}

function formatAdminDbError(error: { code?: string; message: string }): string {
  const isRls =
    error.code === "42501" ||
    error.message.toLowerCase().includes("row-level security");
  if (isRls) {
    return "Permiso denegado por RLS en catalog_overrides. Configura SUPABASE_SERVICE_ROLE_KEY (o SUPABASE_SECRET_KEY) junto con ADMIN_EMAILS, o marca is_admin = true en la tabla profiles desde Supabase Studio.";
  }
  return error.message;
}

export async function checkMyAdminStatusAction(): Promise<{ isAdmin: boolean }> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { isAdmin: false };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { isAdmin: false };
  const isAdmin = await checkIsAdminForUser(data.user.id, data.user.email);
  return { isAdmin };
}

export async function loadCatalogOverridesAction(): Promise<
  Record<string, CatalogOverrideRecord>
> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return {};

  const { data, error } = await supabase
    .from("catalog_overrides")
    .select("*");
  if (error || !data) return {};

  const out: Record<string, CatalogOverrideRecord> = {};
  for (const r of data) {
    out[String(r.doll_id)] = mapOverrideRow(r);
  }
  return out;
}

async function getAdminExecutionContext() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { status: "unconfigured" as const };
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { status: "unauthenticated" as const };

  const isAdmin = await checkIsAdminForUser(user.id, user.email);
  if (!isAdmin) return { status: "forbidden" as const };

  return {
    status: "ok" as const,
    userId: user.id,
    supabase,
    db: getSupabaseServiceRoleClient() ?? supabase,
  };
}

export async function saveCatalogOverrideAction(
  record: CatalogOverrideRecord,
): Promise<AdminActionResult<CatalogOverrideRecord>> {
  try {
    const ctx = await getAdminExecutionContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    const rawCover = record.coverOverride?.trim() || null;
    const safeCover = rawCover && isSafeHttpUrl(rawCover) ? rawCover : null;

    const clean: CatalogOverrideRecord = {
      dollId: record.dollId,
      title: record.title?.trim() || null,
      brand: record.brand?.trim() || null,
      character: record.character?.trim() || null,
      line: record.line?.trim() || null,
      type: record.type?.trim() || null,
      releaseDate: record.releaseDate || null,
      year: record.releaseDate ? Number(record.releaseDate.slice(0, 4)) :
        typeof record.year === "number" && Number.isFinite(record.year)
          ? record.year
          : null,
      generation: record.generation?.trim() || null,
      source: record.source?.trim() || null,
      badges: Array.isArray(record.badges) ? record.badges : null,
      hidden: Boolean(record.hidden),
      mergedIntoId: record.mergedIntoId?.trim() || null,
      mergeMode: parseMergeMode(record.mergeMode),
      variantLabel: record.variantLabel?.trim() || null,
      coverOverride: safeCover,
      extraImages: sanitizeImageEntries(record.extraImages),
      hiddenImageSrcs: parseStringList(record.hiddenImageSrcs),
      customVariants: sanitizeCustomVariants(record.customVariants),
      adminNotes: (record.adminNotes || "").trim(),
      updatedAt: new Date().toISOString(),
    };

    const { data, error } = await ctx.db
      .from("catalog_overrides")
      .upsert(
        {
          doll_id: clean.dollId,
          title: clean.title,
          brand: clean.brand,
          character: clean.character,
          line: clean.line,
          type: clean.type,
          year: clean.year,
          release_date: clean.releaseDate,
          generation: clean.generation,
          source: clean.source,
          badges: clean.badges as Json,
          hidden: Boolean(clean.hidden),
          merged_into_id: clean.mergedIntoId,
          merge_mode: clean.mergeMode,
          variant_label: clean.variantLabel,
          cover_override: clean.coverOverride,
          extra_images: clean.extraImages as unknown as NonNullable<Json>,
          hidden_image_srcs: clean.hiddenImageSrcs as unknown as NonNullable<Json>,
          custom_variants: clean.customVariants as unknown as NonNullable<Json>,
          admin_notes: clean.adminNotes || "",
          updated_by: ctx.userId,
        },
        { onConflict: "doll_id" },
      )
      .select("*")
      .single();

    if (error) {
      return {
        ok: false,
        reason: "error",
        message: formatAdminDbError(error),
      };
    }

    return { ok: true, data: data ? mapOverrideRow(data) : clean };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function deleteCatalogOverrideAction(
  dollId: string,
): Promise<AdminActionResult> {
  try {
    const ctx = await getAdminExecutionContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    const { error } = await ctx.db
      .from("catalog_overrides")
      .delete()
      .eq("doll_id", dollId);
    if (error) {
      return {
        ok: false,
        reason: "error",
        message: formatAdminDbError(error),
      };
    }

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function mergeDollsAction(payload: {
  targetDollId: string;
  entries: {
    childDollId: string;
    mode: MergeMode;
    variantLabel?: string;
  }[];
}): Promise<AdminActionResult<CatalogOverrideRecord[]>> {
  try {
    const ctx = await getAdminExecutionContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    const dedupEntries = new Map<
      string,
      { childDollId: string; mode: MergeMode; variantLabel?: string }
    >();
    for (const entry of payload.entries) {
      if (!entry.childDollId || entry.childDollId === payload.targetDollId) {
        continue;
      }
      dedupEntries.set(entry.childDollId, entry);
    }

    const childIds = [...dedupEntries.keys()];
    if (childIds.length === 0) {
      return { ok: true, data: [] };
    }

    const { data: existingRows, error: fetchErr } = await ctx.db
      .from("catalog_overrides")
      .select("*")
      .in("doll_id", childIds);

    if (fetchErr) {
      return {
        ok: false,
        reason: "error",
        message: formatAdminDbError(fetchErr),
      };
    }

    const existingById = new Map(
      (existingRows || []).map((row) => [row.doll_id, row]),
    );

    const upsertPayloads = [...dedupEntries.values()].map((entry) => {
      const existing = existingById.get(entry.childDollId);
      const nextLabel =
        entry.variantLabel?.trim() || existing?.variant_label || null;

      return {
        doll_id: entry.childDollId,
        title: existing?.title ?? null,
        brand: existing?.brand ?? null,
        character: existing?.character ?? null,
        line: existing?.line ?? null,
        type: existing?.type ?? null,
        year: existing?.year ?? null,
        generation: existing?.generation ?? null,
        source: existing?.source ?? null,
        badges: existing?.badges ?? null,
        hidden: existing?.hidden ?? false,
        merged_into_id: payload.targetDollId,
        merge_mode: parseMergeMode(entry.mode) || "images",
        variant_label: nextLabel,
        cover_override: existing?.cover_override ?? null,
        extra_images: (existing?.extra_images ?? []) as NonNullable<Json>,
        hidden_image_srcs: (existing?.hidden_image_srcs ?? []) as NonNullable<Json>,
        custom_variants: (existing?.custom_variants ?? []) as NonNullable<Json>,
        admin_notes: existing?.admin_notes ?? "",
        updated_by: ctx.userId,
      };
    });

    const { data: savedRows, error: upsertErr } = await ctx.db
      .from("catalog_overrides")
      .upsert(upsertPayloads, { onConflict: "doll_id" })
      .select("*");

    if (upsertErr) {
      return {
        ok: false,
        reason: "error",
        message: formatAdminDbError(upsertErr),
      };
    }

    return {
      ok: true,
      data: (savedRows || []).map(mapOverrideRow),
    };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}
