"use server";

import { checkIsAdminForUser } from "@/lib/auth/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getPrismaDb, isPrismaDbConfigured } from "@/prisma/db";
import type { CatalogOverrideRecord, CustomVariantInput } from "@/types";

export type AdminActionResult<T = void> =
  | { ok: true; data: T }
  | {
      ok: false;
      reason: "unconfigured" | "unauthenticated" | "forbidden" | "error";
      message?: string;
    };

function parseExtraImages(
  val: unknown,
): { src: string; thumb?: string; name: string; provider?: string }[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
    .map((x) => ({
      src: typeof x.src === "string" ? x.src : "",
      thumb: typeof x.thumb === "string" ? x.thumb : undefined,
      name: typeof x.name === "string" ? x.name : "extra.jpg",
      provider: typeof x.provider === "string" ? x.provider : undefined,
    }))
    .filter((x) => Boolean(x.src));
}

function parseStringList(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((x): x is string => typeof x === "string");
}

function parseCustomVariants(val: unknown): CustomVariantInput[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
    .map((x) => ({
      id: typeof x.id === "string" ? x.id : `var-${Date.now()}`,
      label: typeof x.label === "string" ? x.label : "Variante",
      year: typeof x.year === "number" ? x.year : null,
      provider: typeof x.provider === "string" ? x.provider : undefined,
      notes: typeof x.notes === "string" ? x.notes : undefined,
      images: parseExtraImages(x.images),
    }));
}

function mapOverrideRow(row: {
  dollId: string;
  title: string | null;
  brand: string | null;
  character: string | null;
  line: string | null;
  type: string | null;
  year: number | null;
  generation: string | null;
  source: string | null;
  badges: unknown;
  hidden: boolean;
  mergedIntoId: string | null;
  mergeMode: string | null;
  variantLabel: string | null;
  coverOverride: string | null;
  extraImages: unknown;
  hiddenImageSrcs: unknown;
  customVariants: unknown;
  adminNotes: string;
  updatedAt: Date | string;
}): CatalogOverrideRecord {
  return {
    dollId: row.dollId,
    title: row.title,
    brand: row.brand,
    character: row.character,
    line: row.line,
    type: row.type,
    year: row.year,
    generation: row.generation,
    source: row.source,
    badges: Array.isArray(row.badges) ? parseStringList(row.badges) : null,
    hidden: Boolean(row.hidden),
    mergedIntoId: row.mergedIntoId,
    mergeMode:
      row.mergeMode === "variant" || row.mergeMode === "images"
        ? row.mergeMode
        : null,
    variantLabel: row.variantLabel,
    coverOverride: row.coverOverride,
    extraImages: parseExtraImages(row.extraImages),
    hiddenImageSrcs: parseStringList(row.hiddenImageSrcs),
    customVariants: parseCustomVariants(row.customVariants),
    adminNotes: row.adminNotes || "",
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : String(row.updatedAt || ""),
  };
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
  if (isPrismaDbConfigured()) {
    try {
      const db = await getPrismaDb();
      const rows = await db.asAnon().orm.public.CatalogOverride.all();
      const out: Record<string, CatalogOverrideRecord> = {};
      for (const row of rows) {
        out[row.dollId] = mapOverrideRow(row);
      }
      return out;
    } catch {
      // Fallback to Supabase client if Prisma pool not ready
    }
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) return {};

  const { data, error } = await supabase
    .from("catalog_overrides")
    .select("*");
  if (error || !data) return {};

  const out: Record<string, CatalogOverrideRecord> = {};
  for (const r of data) {
    out[String(r.doll_id)] = mapOverrideRow({
      dollId: String(r.doll_id),
      title: r.title ?? null,
      brand: r.brand ?? null,
      character: r.character ?? null,
      line: r.line ?? null,
      type: r.type ?? null,
      year: typeof r.year === "number" ? r.year : null,
      generation: r.generation ?? null,
      source: r.source ?? null,
      badges: r.badges ?? null,
      hidden: Boolean(r.hidden),
      mergedIntoId: r.merged_into_id ?? null,
      mergeMode: r.merge_mode ?? null,
      variantLabel: r.variant_label ?? null,
      coverOverride: r.cover_override ?? null,
      extraImages: r.extra_images ?? [],
      hiddenImageSrcs: r.hidden_image_srcs ?? [],
      customVariants: r.custom_variants ?? [],
      adminNotes: String(r.admin_notes || ""),
      updatedAt: String(r.updated_at || ""),
    });
  }
  return out;
}

async function getAdminExecutionContext() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { status: "unconfigured" as const };
  }

  const [{ data: userData }, { data: sessionData }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.getSession(),
  ]);

  const user = userData.user;
  if (!user) return { status: "unauthenticated" as const };

  const isAdmin = await checkIsAdminForUser(user.id, user.email);
  if (!isAdmin) return { status: "forbidden" as const };

  if (isPrismaDbConfigured()) {
    const db = await getPrismaDb();
    const jwt = sessionData.session?.access_token;
    const roleDb = jwt ? await db.asUser(jwt) : db.asServiceRole();
    return {
      status: "ok" as const,
      mode: "prisma" as const,
      userId: user.id,
      roleDb,
      supabase,
    };
  }

  return {
    status: "ok" as const,
    mode: "supabase" as const,
    userId: user.id,
    supabase,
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

    const clean: CatalogOverrideRecord = {
      dollId: record.dollId,
      title: record.title?.trim() || null,
      brand: record.brand?.trim() || null,
      character: record.character?.trim() || null,
      line: record.line?.trim() || null,
      type: record.type?.trim() || null,
      year:
        typeof record.year === "number" && Number.isFinite(record.year)
          ? record.year
          : null,
      generation: record.generation?.trim() || null,
      source: record.source?.trim() || null,
      badges: Array.isArray(record.badges) ? record.badges : null,
      hidden: Boolean(record.hidden),
      mergedIntoId: record.mergedIntoId?.trim() || null,
      mergeMode: record.mergeMode || null,
      variantLabel: record.variantLabel?.trim() || null,
      coverOverride: record.coverOverride?.trim() || null,
      extraImages: record.extraImages || [],
      hiddenImageSrcs: record.hiddenImageSrcs || [],
      customVariants: record.customVariants || [],
      adminNotes: (record.adminNotes || "").trim(),
      updatedAt: new Date().toISOString(),
    };

    if (ctx.mode === "prisma") {
      const extraImagesJson = clean.extraImages.map((img) => ({
        src: img.src,
        thumb: img.thumb ?? null,
        name: img.name,
        provider: img.provider ?? null,
      }));
      const customVariantsJson = clean.customVariants.map((v) => ({
        id: v.id,
        label: v.label,
        year: v.year ?? null,
        provider: v.provider ?? null,
        notes: v.notes ?? null,
        images: v.images.map((img) => ({
          src: img.src,
          thumb: img.thumb ?? null,
          name: img.name,
          provider: img.provider ?? null,
        })),
      }));

      await ctx.roleDb.orm.public.CatalogOverride.upsert({
        create: {
          dollId: clean.dollId,
          title: clean.title,
          brand: clean.brand,
          character: clean.character,
          line: clean.line,
          type: clean.type,
          year: clean.year,
          generation: clean.generation,
          source: clean.source,
          badges: clean.badges,
          hidden: Boolean(clean.hidden),
          mergedIntoId: clean.mergedIntoId,
          mergeMode: clean.mergeMode,
          variantLabel: clean.variantLabel,
          coverOverride: clean.coverOverride,
          extraImages: extraImagesJson,
          hiddenImageSrcs: clean.hiddenImageSrcs,
          customVariants: customVariantsJson,
          adminNotes: clean.adminNotes || "",
          updatedBy: ctx.userId,
        },
        update: {
          title: clean.title,
          brand: clean.brand,
          character: clean.character,
          line: clean.line,
          type: clean.type,
          year: clean.year,
          generation: clean.generation,
          source: clean.source,
          badges: clean.badges,
          hidden: Boolean(clean.hidden),
          mergedIntoId: clean.mergedIntoId,
          mergeMode: clean.mergeMode,
          variantLabel: clean.variantLabel,
          coverOverride: clean.coverOverride,
          extraImages: extraImagesJson,
          hiddenImageSrcs: clean.hiddenImageSrcs,
          customVariants: customVariantsJson,
          adminNotes: clean.adminNotes || "",
          updatedBy: ctx.userId,
        },
      });
    } else {
      const { error } = await ctx.supabase.from("catalog_overrides").upsert(
        {
          doll_id: clean.dollId,
          title: clean.title,
          brand: clean.brand,
          character: clean.character,
          line: clean.line,
          type: clean.type,
          year: clean.year,
          generation: clean.generation,
          source: clean.source,
          badges: clean.badges,
          hidden: Boolean(clean.hidden),
          merged_into_id: clean.mergedIntoId,
          merge_mode: clean.mergeMode,
          variant_label: clean.variantLabel,
          cover_override: clean.coverOverride,
          extra_images: clean.extraImages,
          hidden_image_srcs: clean.hiddenImageSrcs,
          custom_variants: clean.customVariants,
          admin_notes: clean.adminNotes || "",
          updated_by: ctx.userId,
          updated_at: clean.updatedAt,
        },
        { onConflict: "doll_id" },
      );
      if (error) {
        return { ok: false, reason: "error", message: error.message };
      }
    }

    return { ok: true, data: clean };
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

    if (ctx.mode === "prisma") {
      await ctx.roleDb.orm.public.CatalogOverride.where({ dollId }).delete();
    } else {
      const { error } = await ctx.supabase
        .from("catalog_overrides")
        .delete()
        .eq("doll_id", dollId);
      if (error) {
        return { ok: false, reason: "error", message: error.message };
      }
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
    mode: "images" | "variant";
    variantLabel?: string;
  }[];
}): Promise<AdminActionResult<CatalogOverrideRecord[]>> {
  try {
    const ctx = await getAdminExecutionContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    const updatedRecords: CatalogOverrideRecord[] = [];
    const now = new Date().toISOString();

    if (ctx.mode === "prisma") {
      await ctx.roleDb.transaction(async (tx) => {
        const { CatalogOverride } = tx.orm.public;
        for (const entry of payload.entries) {
          if (entry.childDollId === payload.targetDollId) continue;
          const existing = await CatalogOverride.where({
            dollId: entry.childDollId,
          }).first();
          const row = await CatalogOverride.upsert({
            create: {
              dollId: entry.childDollId,
              mergedIntoId: payload.targetDollId,
              mergeMode: entry.mode,
              variantLabel: entry.variantLabel?.trim() || null,
              extraImages: [],
              hiddenImageSrcs: [],
              customVariants: [],
              adminNotes: "",
              updatedBy: ctx.userId,
            },
            update: {
              mergedIntoId: payload.targetDollId,
              mergeMode: entry.mode,
              variantLabel:
                entry.variantLabel?.trim() || existing?.variantLabel || null,
              updatedBy: ctx.userId,
            },
          });
          updatedRecords.push(mapOverrideRow(row));
        }
      });
    } else {
      for (const entry of payload.entries) {
        if (entry.childDollId === payload.targetDollId) continue;
        const rec: CatalogOverrideRecord = {
          dollId: entry.childDollId,
          mergedIntoId: payload.targetDollId,
          mergeMode: entry.mode,
          variantLabel: entry.variantLabel?.trim() || null,
          extraImages: [],
          hiddenImageSrcs: [],
          customVariants: [],
          adminNotes: "",
          updatedAt: now,
        };
        const { error } = await ctx.supabase.from("catalog_overrides").upsert(
          {
            doll_id: rec.dollId,
            merged_into_id: rec.mergedIntoId,
            merge_mode: rec.mergeMode,
            variant_label: rec.variantLabel,
            updated_by: ctx.userId,
            updated_at: now,
          },
          { onConflict: "doll_id" },
        );
        if (error) {
          return { ok: false, reason: "error", message: error.message };
        }
        updatedRecords.push(rec);
      }
    }

    return { ok: true, data: updatedRecords };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}
