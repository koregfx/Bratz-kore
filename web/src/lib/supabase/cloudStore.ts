import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CollectionGoal,
  CustomDollRecord,
  DisplayStatus,
  DollRotationStats,
  GoalType,
  MonthlyPurchaseRecord,
  OwnShopState,
  UserCollectionState,
  UserPhotoRecord,
  UserPreferences,
  WishlistItemMeta,
} from "@/types";
import {
  createDefaultGoals,
  DEFAULT_PREFERENCES,
  sanitizePreferences,
} from "@/utils/catalog";
import { dataUrlToBlob } from "@/utils/photoStore";
import {
  sanitizeMonthlyBudget,
  sanitizePurchasesList,
  sanitizeWishlistMetaEntry,
} from "@/utils/purchases";
import {
  createDefaultShopState,
  sanitizeDollRotationEntry,
  sanitizeShopState,
} from "@/utils/shop";
import type { Database, Json } from "./database.types";

const PHOTO_BUCKET = "user-doll-photos";

export type CloudResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface CloudHydrationResult {
  preferences: UserPreferences;
  collection: UserCollectionState;
  photos: UserPhotoRecord[];
  hasCloudData: boolean;
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is string => typeof x === "string");
}

function isMissingExtendedSchemaError(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  if (
    code === "42703" ||
    code === "42P01" ||
    code === "PGRST204" ||
    code === "PGRST205"
  ) {
    return true;
  }
  const msg = String(err.message || "").toLowerCase();
  return (
    msg.includes("display_status") ||
    msg.includes("shop_price") ||
    msg.includes("user_shop_states") ||
    msg.includes("wish_priority") ||
    msg.includes("wish_target_price") ||
    msg.includes("wish_link") ||
    msg.includes("wish_added_at") ||
    msg.includes("monthly_budget") ||
    msg.includes("user_purchases") ||
    msg.includes("last_shop_purchased_at") ||
    msg.includes("last_shop_returned_at") ||
    msg.includes("shop_purchase_count") ||
    msg.includes("shop_return_count") ||
    msg.includes("rotation_log") ||
    msg.includes("schema cache")
  );
}

export async function loadUserProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<CloudResult<UserPreferences>> {
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "display_name, favorite_brand, theme_accent, default_view, default_sort, card_size, default_backdrop",
    )
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return { ok: false, error: error.message };
  }

  if (!data) {
    return { ok: true, data: { ...DEFAULT_PREFERENCES } };
  }

  return {
    ok: true,
    data: sanitizePreferences({
      displayName: data.display_name,
      favoriteBrand: data.favorite_brand,
      themeAccent: data.theme_accent,
      defaultView: data.default_view,
      defaultSort: data.default_sort,
      cardSize: data.card_size,
      defaultBackdrop: data.default_backdrop,
    }),
  };
}

export async function saveUserProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
  prefs: UserPreferences,
): Promise<CloudResult> {
  const clean = sanitizePreferences(prefs);
  const { error } = await supabase.from("profiles").upsert(
    {
      id: userId,
      display_name: clean.displayName.trim(),
      favorite_brand: clean.favoriteBrand,
      theme_accent: clean.themeAccent,
      default_view: clean.defaultView,
      default_sort: clean.defaultSort,
      card_size: clean.cardSize,
      default_backdrop: clean.defaultBackdrop,
    },
    { onConflict: "id" },
  );

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

export async function loadCloudWorkspace(
  supabase: SupabaseClient<Database>,
  userId: string,
  coreCharacters: string[],
  brands?: string[],
): Promise<CloudResult<CloudHydrationResult>> {
  const [
    profileRes,
    budgetRes,
    statesRes,
    shopRes,
    purchasesRes,
    goalsRes,
    customRes,
    photosRes,
  ] = await Promise.all([
    loadUserProfile(supabase, userId),
    supabase
      .from("profiles")
      .select("monthly_budget")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("user_doll_states")
      .select(
        "doll_id, owned, wish, fav, note, custom_cover_photo_id, display_status, shop_price, wish_priority, wish_target_price, wish_link, wish_added_at, last_shop_purchased_at, last_shop_returned_at, shop_purchase_count, shop_return_count",
      )
      .eq("user_id", userId),
    supabase
      .from("user_shop_states")
      .select(
        "enabled, shop_name, points_balance, daily_points, default_doll_price, last_daily_claim_date, streak_days, linked_card, require_linked_card, require_physical_rfid, accept_non_ndef_tap, sound_enabled, transactions, rotation_log",
      )
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("user_purchases")
      .select(
        "id, doll_id, title, brand, character, line, cover, price, currency, purchase_date, store, condition, note, created_at",
      )
      .eq("user_id", userId)
      .order("purchase_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("user_goals")
      .select(
        "id, name, type, brand, characters, lines, doll_ids, is_active, sort_order",
      )
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("user_custom_dolls")
      .select("id, title, brand, character, line, type, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("user_photos")
      .select(
        "id, doll_id, name, caption, storage_path, width, height, created_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  if (!profileRes.ok) return { ok: false, error: profileRes.error };

  let monthlyBudget: number | null = null;
  if (!budgetRes.error && budgetRes.data) {
    monthlyBudget = sanitizeMonthlyBudget(budgetRes.data.monthly_budget);
  } else if (budgetRes.error && !isMissingExtendedSchemaError(budgetRes.error)) {
    return { ok: false, error: budgetRes.error.message };
  }

  let dollStateRows: {
    doll_id: string;
    owned: boolean;
    wish: boolean;
    fav: boolean;
    note: string;
    custom_cover_photo_id: string | null;
    display_status?: string;
    shop_price?: number | null;
    wish_priority?: string;
    wish_target_price?: number | null;
    wish_link?: string;
    wish_added_at?: string | null;
    last_shop_purchased_at?: string | null;
    last_shop_returned_at?: string | null;
    shop_purchase_count?: number;
    shop_return_count?: number;
  }[] = [];

  if (statesRes.error) {
    if (isMissingExtendedSchemaError(statesRes.error)) {
      const preRotationFallback = await supabase
        .from("user_doll_states")
        .select(
          "doll_id, owned, wish, fav, note, custom_cover_photo_id, display_status, shop_price, wish_priority, wish_target_price, wish_link, wish_added_at",
        )
        .eq("user_id", userId);
      if (!preRotationFallback.error) {
        dollStateRows = preRotationFallback.data || [];
      } else if (isMissingExtendedSchemaError(preRotationFallback.error)) {
        const shopFallback = await supabase
          .from("user_doll_states")
          .select(
            "doll_id, owned, wish, fav, note, custom_cover_photo_id, display_status, shop_price",
          )
          .eq("user_id", userId);
        if (!shopFallback.error) {
          dollStateRows = shopFallback.data || [];
        } else if (isMissingExtendedSchemaError(shopFallback.error)) {
          const legacyStates = await supabase
            .from("user_doll_states")
            .select("doll_id, owned, wish, fav, note, custom_cover_photo_id")
            .eq("user_id", userId);
          if (legacyStates.error) {
            return { ok: false, error: legacyStates.error.message };
          }
          dollStateRows = legacyStates.data || [];
        } else {
          return { ok: false, error: shopFallback.error.message };
        }
      } else {
        return { ok: false, error: preRotationFallback.error.message };
      }
    } else {
      return { ok: false, error: statesRes.error.message };
    }
  } else {
    dollStateRows = statesRes.data || [];
  }

  let shopRow: Database["public"]["Tables"]["user_shop_states"]["Row"] | null =
    null;
  if (shopRes.error) {
    if (isMissingExtendedSchemaError(shopRes.error)) {
      const legacyShopRes = await supabase
        .from("user_shop_states")
        .select(
          "enabled, shop_name, points_balance, daily_points, default_doll_price, last_daily_claim_date, streak_days, linked_card, require_linked_card, require_physical_rfid, accept_non_ndef_tap, sound_enabled, transactions",
        )
        .eq("user_id", userId)
        .maybeSingle();
      if (!legacyShopRes.error && legacyShopRes.data) {
        shopRow = {
          ...legacyShopRes.data,
          rotation_log: [],
          user_id: userId,
          updated_at: new Date().toISOString(),
        };
      } else if (
        legacyShopRes.error &&
        !isMissingExtendedSchemaError(legacyShopRes.error)
      ) {
        return { ok: false, error: legacyShopRes.error.message };
      }
    } else {
      return { ok: false, error: shopRes.error.message };
    }
  } else if (shopRes.data) {
    shopRow = {
      ...shopRes.data,
      user_id: userId,
      updated_at: new Date().toISOString(),
    };
  }

  let purchases: MonthlyPurchaseRecord[] = [];
  if (purchasesRes.error) {
    if (!isMissingExtendedSchemaError(purchasesRes.error)) {
      return { ok: false, error: purchasesRes.error.message };
    }
  } else {
    purchases = sanitizePurchasesList(
      (purchasesRes.data || []).map((p) => ({
        id: p.id,
        dollId: p.doll_id || undefined,
        title: p.title,
        brand: p.brand || undefined,
        character: p.character || undefined,
        line: p.line || undefined,
        cover: p.cover || undefined,
        price: Number(p.price || 0),
        currency: p.currency || "EUR",
        purchaseDate: p.purchase_date,
        store: p.store || undefined,
        condition: p.condition || "complete",
        note: p.note || undefined,
        createdAt: p.created_at,
      })),
    );
  }

  if (goalsRes.error) return { ok: false, error: goalsRes.error.message };
  if (customRes.error) return { ok: false, error: customRes.error.message };
  if (photosRes.error) return { ok: false, error: photosRes.error.message };

  const owned: Record<string, boolean> = {};
  const wish: Record<string, boolean> = {};
  const fav: Record<string, boolean> = {};
  const notes: Record<string, string> = {};
  const customCovers: Record<string, string> = {};
  const displayStatus: Record<string, DisplayStatus> = {};
  const shopPrices: Record<string, number> = {};
  const dollRotation: Record<string, DollRotationStats> = {};
  const wishlistMeta: Record<string, WishlistItemMeta> = {};

  for (const row of dollStateRows) {
    if (row.owned) owned[row.doll_id] = true;
    if (row.wish) wish[row.doll_id] = true;
    if (row.fav) fav[row.doll_id] = true;
    if (row.note && String(row.note).trim()) notes[row.doll_id] = row.note;
    if (row.custom_cover_photo_id) {
      customCovers[row.doll_id] = row.custom_cover_photo_id;
    }
    if (row.display_status === "stored" && row.owned) {
      displayStatus[row.doll_id] = "stored";
    }
    if (
      typeof row.shop_price === "number" &&
      Number.isFinite(row.shop_price) &&
      row.shop_price >= 0
    ) {
      shopPrices[row.doll_id] = Math.round(row.shop_price);
    }
    const rotEntry = sanitizeDollRotationEntry({
      lastPurchasedAt: row.last_shop_purchased_at,
      lastReturnedAt: row.last_shop_returned_at,
      purchaseCount: row.shop_purchase_count,
      returnCount: row.shop_return_count,
    });
    if (rotEntry) {
      dollRotation[row.doll_id] = rotEntry;
    }
    const metaEntry = sanitizeWishlistMetaEntry({
      priority: row.wish_priority,
      targetPrice: row.wish_target_price,
      link: row.wish_link,
      addedAt: row.wish_added_at,
    });
    if (
      metaEntry &&
      (metaEntry.priority !== "medium" ||
        metaEntry.targetPrice !== null ||
        Boolean(metaEntry.link) ||
        Boolean(metaEntry.addedAt))
    ) {
      wishlistMeta[row.doll_id] = metaEntry;
    }
  }

  const shop: OwnShopState = shopRow
    ? sanitizeShopState({
        enabled: shopRow.enabled,
        shopName: shopRow.shop_name,
        pointsBalance: shopRow.points_balance,
        dailyPoints: shopRow.daily_points,
        defaultDollPrice: shopRow.default_doll_price,
        lastDailyClaimDate: shopRow.last_daily_claim_date,
        streakDays: shopRow.streak_days,
        linkedCard: shopRow.linked_card,
        requireLinkedCard: shopRow.require_linked_card,
        requirePhysicalRfid: shopRow.require_physical_rfid,
        acceptNonNdefTap: shopRow.accept_non_ndef_tap,
        soundEnabled: shopRow.sound_enabled,
        transactions: shopRow.transactions,
        rotationLog: shopRow.rotation_log,
      })
    : createDefaultShopState();

  const defaultGoals = createDefaultGoals(coreCharacters, brands);
  const cloudGoals: CollectionGoal[] = (goalsRes.data || []).map((g) => ({
    id: String(g.id),
    name: String(g.name || "Mi objetivo"),
    type: (g.type || "all") as GoalType,
    brand: g.brand || undefined,
    characters: toStringArray(g.characters),
    lines: toStringArray(g.lines),
    dollIds: toStringArray(g.doll_ids),
  }));

  const goals = cloudGoals.length ? cloudGoals : defaultGoals;
  const activeRow = (goalsRes.data || []).find((g) => g.is_active);
  const activeGoalId =
    (activeRow && String(activeRow.id)) || goals[0]?.id || "goal-all";

  const customDolls: CustomDollRecord[] = (customRes.data || []).map((d) => ({
    id: String(d.id),
    title: String(d.title),
    brand: d.brand || undefined,
    character: String(d.character || "Otros"),
    line: String(d.line || "Mi Colección"),
    type: String(d.type || "Mi Muñeca"),
    createdAt: String(d.created_at || new Date().toISOString()),
  }));

  const photoRows = photosRes.data || [];
  let photos: UserPhotoRecord[] = [];
  if (photoRows.length > 0) {
    const paths = photoRows.map((p) => String(p.storage_path));
    const { data: signedList, error: signedErr } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(paths, 60 * 60 * 24);

    if (signedErr) {
      return { ok: false, error: signedErr.message };
    }

    const urlByPath = new Map<string, string>();
    for (const entry of signedList || []) {
      if (entry.path && entry.signedUrl) {
        urlByPath.set(entry.path, entry.signedUrl);
      }
    }

    photos = photoRows
      .map((p) => {
        const signed = urlByPath.get(String(p.storage_path)) || "";
        if (!signed) return null;
        return {
          id: String(p.id),
          dollId: String(p.doll_id),
          name: String(p.name),
          caption: String(p.caption || ""),
          createdAt: String(p.created_at || new Date().toISOString()),
          dataUrl: signed,
          thumbUrl: signed,
          storagePath: String(p.storage_path),
          width: Number(p.width || 0),
          height: Number(p.height || 0),
        } as UserPhotoRecord;
      })
      .filter((x): x is UserPhotoRecord => x !== null);
  }

  const hasCloudData =
    dollStateRows.length > 0 ||
    purchases.length > 0 ||
    monthlyBudget !== null ||
    (goalsRes.data?.length || 0) > 0 ||
    (customRes.data?.length || 0) > 0 ||
    photoRows.length > 0 ||
    Boolean(
      shopRow &&
        (shop.enabled ||
          shop.pointsBalance > 0 ||
          shop.transactions.length > 0 ||
          shop.rotationLog.length > 0 ||
          shop.linkedCard),
    );

  return {
    ok: true,
    data: {
      preferences: profileRes.data,
      collection: {
        owned,
        wish,
        fav,
        notes,
        goals,
        activeGoalId,
        customCovers,
        customDolls,
        displayStatus,
        shopPrices,
        dollRotation,
        shop,
        wishlistMeta,
        purchases,
        monthlyBudget,
      },
      photos,
      hasCloudData,
    },
  };
}

function buildDollStateRow(
  userId: string,
  dollId: string,
  state: UserCollectionState,
) {
  const owned = Boolean(state.owned[dollId]);
  const wish = Boolean(state.wish[dollId]);
  const fav = Boolean(state.fav[dollId]);
  const note = (state.notes[dollId] || "").trim();
  const customCover = state.customCovers[dollId] || null;
  const displayStatus: DisplayStatus =
    owned && state.displayStatus[dollId] === "stored" ? "stored" : "displayed";
  const rawPrice = state.shopPrices[dollId];
  const shopPrice =
    typeof rawPrice === "number" && Number.isFinite(rawPrice) && rawPrice >= 0
      ? Math.round(rawPrice)
      : null;
  const wMeta = state.wishlistMeta[dollId];
  const wishPriority = wMeta?.priority || "medium";
  const wishTargetPrice =
    typeof wMeta?.targetPrice === "number" &&
    Number.isFinite(wMeta.targetPrice) &&
    wMeta.targetPrice >= 0
      ? Math.round(wMeta.targetPrice * 100) / 100
      : null;
  const wishLink = (wMeta?.link || "").trim();
  const wishAddedAt = wMeta?.addedAt || null;
  const hasWishMeta =
    wishPriority !== "medium" ||
    wishTargetPrice !== null ||
    Boolean(wishLink) ||
    Boolean(wishAddedAt);

  const rot = state.dollRotation[dollId];
  const lastShopPurchasedAt = rot?.lastPurchasedAt ?? null;
  const lastShopReturnedAt = rot?.lastReturnedAt ?? null;
  const shopPurchaseCount = Math.max(0, Math.round(rot?.purchaseCount ?? 0));
  const shopReturnCount = Math.max(0, Math.round(rot?.returnCount ?? 0));
  const hasRotation = Boolean(
    lastShopPurchasedAt ||
      lastShopReturnedAt ||
      shopPurchaseCount > 0 ||
      shopReturnCount > 0,
  );

  const isEmpty =
    !owned &&
    !wish &&
    !fav &&
    !note &&
    !customCover &&
    displayStatus === "displayed" &&
    shopPrice === null &&
    !hasWishMeta &&
    !hasRotation;

  return {
    isEmpty,
    row: {
      user_id: userId,
      doll_id: dollId,
      owned,
      wish,
      fav,
      note,
      custom_cover_photo_id: customCover,
      display_status: displayStatus,
      shop_price: shopPrice,
      wish_priority: wishPriority,
      wish_target_price: wishTargetPrice,
      wish_link: wishLink,
      wish_added_at: wishAddedAt,
      last_shop_purchased_at: lastShopPurchasedAt,
      last_shop_returned_at: lastShopReturnedAt,
      shop_purchase_count: shopPurchaseCount,
      shop_return_count: shopReturnCount,
    },
    withoutRotationRow: {
      user_id: userId,
      doll_id: dollId,
      owned,
      wish,
      fav,
      note,
      custom_cover_photo_id: customCover,
      display_status: displayStatus,
      shop_price: shopPrice,
      wish_priority: wishPriority,
      wish_target_price: wishTargetPrice,
      wish_link: wishLink,
      wish_added_at: wishAddedAt,
    },
    shopOnlyRow: {
      user_id: userId,
      doll_id: dollId,
      owned,
      wish,
      fav,
      note,
      custom_cover_photo_id: customCover,
      display_status: displayStatus,
      shop_price: shopPrice,
    },
    legacyRow: {
      user_id: userId,
      doll_id: dollId,
      owned,
      wish,
      fav,
      note,
      custom_cover_photo_id: customCover,
    },
  };
}

export async function upsertDollStateInCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  dollId: string,
  state: UserCollectionState,
): Promise<CloudResult> {
  const built = buildDollStateRow(userId, dollId, state);

  if (built.isEmpty) {
    const { error } = await supabase
      .from("user_doll_states")
      .delete()
      .eq("user_id", userId)
      .eq("doll_id", dollId);
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: undefined };
  }

  const { error } = await supabase
    .from("user_doll_states")
    .upsert(built.row, { onConflict: "user_id,doll_id" });

  if (error) {
    if (isMissingExtendedSchemaError(error)) {
      const noRotFallback = await supabase
        .from("user_doll_states")
        .upsert(built.withoutRotationRow, { onConflict: "user_id,doll_id" });
      if (!noRotFallback.error) return { ok: true, data: undefined };
      if (isMissingExtendedSchemaError(noRotFallback.error)) {
        const shopFallback = await supabase
          .from("user_doll_states")
          .upsert(built.shopOnlyRow, { onConflict: "user_id,doll_id" });
        if (!shopFallback.error) return { ok: true, data: undefined };
        if (isMissingExtendedSchemaError(shopFallback.error)) {
          const legacy = await supabase
            .from("user_doll_states")
            .upsert(built.legacyRow, { onConflict: "user_id,doll_id" });
          if (legacy.error) return { ok: false, error: legacy.error.message };
          return { ok: true, data: undefined };
        }
        return { ok: false, error: shopFallback.error.message };
      }
      return { ok: false, error: noRotFallback.error.message };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

export async function upsertDollStatesBatchInCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  dollIds: string[],
  state: UserCollectionState,
): Promise<CloudResult> {
  const uniqueIds = [...new Set(dollIds.filter(Boolean))];
  if (!uniqueIds.length) return { ok: true, data: undefined };

  const upsertRows: ReturnType<typeof buildDollStateRow>["row"][] = [];
  const withoutRotationRows: ReturnType<
    typeof buildDollStateRow
  >["withoutRotationRow"][] = [];
  const shopOnlyRows: ReturnType<typeof buildDollStateRow>["shopOnlyRow"][] = [];
  const legacyUpsertRows: ReturnType<typeof buildDollStateRow>["legacyRow"][] =
    [];
  const deleteIds: string[] = [];

  for (const id of uniqueIds) {
    const built = buildDollStateRow(userId, id, state);
    if (built.isEmpty) {
      deleteIds.push(id);
    } else {
      upsertRows.push(built.row);
      withoutRotationRows.push(built.withoutRotationRow);
      shopOnlyRows.push(built.shopOnlyRow);
      legacyUpsertRows.push(built.legacyRow);
    }
  }

  for (let i = 0; i < upsertRows.length; i += 200) {
    const chunk = upsertRows.slice(i, i + 200);
    const { error } = await supabase
      .from("user_doll_states")
      .upsert(chunk, { onConflict: "user_id,doll_id" });
    if (error) {
      if (isMissingExtendedSchemaError(error)) {
        const noRotChunk = withoutRotationRows.slice(i, i + 200);
        const noRotRes = await supabase
          .from("user_doll_states")
          .upsert(noRotChunk, { onConflict: "user_id,doll_id" });
        if (noRotRes.error) {
          if (isMissingExtendedSchemaError(noRotRes.error)) {
            const shopChunk = shopOnlyRows.slice(i, i + 200);
            const shopRes = await supabase
              .from("user_doll_states")
              .upsert(shopChunk, { onConflict: "user_id,doll_id" });
            if (shopRes.error) {
              if (isMissingExtendedSchemaError(shopRes.error)) {
                const legacyChunk = legacyUpsertRows.slice(i, i + 200);
                const legacyRes = await supabase
                  .from("user_doll_states")
                  .upsert(legacyChunk, { onConflict: "user_id,doll_id" });
                if (legacyRes.error) {
                  return { ok: false, error: legacyRes.error.message };
                }
              } else {
                return { ok: false, error: shopRes.error.message };
              }
            }
          } else {
            return { ok: false, error: noRotRes.error.message };
          }
        }
      } else {
        return { ok: false, error: error.message };
      }
    }
  }

  for (let i = 0; i < deleteIds.length; i += 200) {
    const chunk = deleteIds.slice(i, i + 200);
    const { error } = await supabase
      .from("user_doll_states")
      .delete()
      .eq("user_id", userId)
      .in("doll_id", chunk);
    if (error) return { ok: false, error: error.message };
  }

  return { ok: true, data: undefined };
}

export async function upsertShopStateInCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  shop: OwnShopState,
): Promise<CloudResult> {
  const clean = sanitizeShopState(shop);
  const basePayload = {
    user_id: userId,
    enabled: clean.enabled,
    shop_name: clean.shopName,
    points_balance: clean.pointsBalance,
    daily_points: clean.dailyPoints,
    default_doll_price: clean.defaultDollPrice,
    last_daily_claim_date: clean.lastDailyClaimDate,
    streak_days: clean.streakDays,
    linked_card: (clean.linkedCard as unknown as Json) ?? null,
    require_linked_card: clean.requireLinkedCard,
    require_physical_rfid: clean.requirePhysicalRfid,
    accept_non_ndef_tap: clean.acceptNonNdefTap,
    sound_enabled: clean.soundEnabled,
    transactions: clean.transactions as unknown as NonNullable<Json>,
  };

  const { error } = await supabase.from("user_shop_states").upsert(
    {
      ...basePayload,
      rotation_log: clean.rotationLog as unknown as NonNullable<Json>,
    },
    { onConflict: "user_id" },
  );

  if (error) {
    if (isMissingExtendedSchemaError(error)) {
      const legacyShop = await supabase
        .from("user_shop_states")
        .upsert(basePayload, { onConflict: "user_id" });
      if (!legacyShop.error || isMissingExtendedSchemaError(legacyShop.error)) {
        return { ok: true, data: undefined };
      }
      return { ok: false, error: legacyShop.error.message };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

export async function upsertPurchaseInCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  purchase: MonthlyPurchaseRecord,
): Promise<CloudResult> {
  const { error } = await supabase.from("user_purchases").upsert(
    {
      user_id: userId,
      id: purchase.id,
      doll_id: purchase.dollId || null,
      title: purchase.title,
      brand: purchase.brand || null,
      character: purchase.character || null,
      line: purchase.line || null,
      cover: purchase.cover || null,
      price: purchase.price,
      currency: purchase.currency || "EUR",
      purchase_date: purchase.purchaseDate,
      store: purchase.store || "",
      condition: purchase.condition || "complete",
      note: purchase.note || "",
      created_at: purchase.createdAt,
    },
    { onConflict: "user_id,id" },
  );

  if (error) {
    if (isMissingExtendedSchemaError(error)) {
      return { ok: true, data: undefined };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

export async function deletePurchaseFromCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  purchaseId: string,
): Promise<CloudResult> {
  const { error } = await supabase
    .from("user_purchases")
    .delete()
    .eq("user_id", userId)
    .eq("id", purchaseId);

  if (error) {
    if (isMissingExtendedSchemaError(error)) {
      return { ok: true, data: undefined };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

export async function saveMonthlyBudgetInCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  budget: number | null,
): Promise<CloudResult> {
  const clean = sanitizeMonthlyBudget(budget);
  const { error } = await supabase
    .from("profiles")
    .upsert({ id: userId, monthly_budget: clean }, { onConflict: "id" });

  if (error) {
    if (isMissingExtendedSchemaError(error)) {
      return { ok: true, data: undefined };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

export async function syncGoalsToCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  goals: CollectionGoal[],
  activeGoalId: string,
): Promise<CloudResult> {
  const rows = goals.map((g, idx) => ({
    user_id: userId,
    id: g.id,
    name: g.name,
    type: g.type,
    brand: g.brand || null,
    characters: g.characters as unknown as NonNullable<Json>,
    lines: g.lines as unknown as NonNullable<Json>,
    doll_ids: g.dollIds as unknown as NonNullable<Json>,
    is_active: g.id === activeGoalId,
    sort_order: idx,
  }));

  if (rows.length > 0) {
    const { error } = await supabase
      .from("user_goals")
      .upsert(rows, { onConflict: "user_id,id" });
    if (error) return { ok: false, error: error.message };
  }

  const { data: existing, error: selectErr } = await supabase
    .from("user_goals")
    .select("id")
    .eq("user_id", userId);

  if (selectErr) return { ok: false, error: selectErr.message };

  const keepIds = new Set(goals.map((g) => g.id));
  const staleIds = (existing || [])
    .map((r) => String(r.id))
    .filter((id) => !keepIds.has(id));

  if (staleIds.length > 0) {
    const { error: deleteErr } = await supabase
      .from("user_goals")
      .delete()
      .eq("user_id", userId)
      .in("id", staleIds);
    if (deleteErr) return { ok: false, error: deleteErr.message };
  }

  return { ok: true, data: undefined };
}

export async function upsertCustomDollInCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  doll: CustomDollRecord,
): Promise<CloudResult> {
  const { error } = await supabase.from("user_custom_dolls").upsert(
    {
      user_id: userId,
      id: doll.id,
      title: doll.title,
      brand: doll.brand || null,
      character: doll.character,
      line: doll.line,
      type: doll.type,
      created_at: doll.createdAt,
    },
    { onConflict: "user_id,id" },
  );

  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function deleteCustomDollFromCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  dollId: string,
): Promise<CloudResult> {
  const [customRes, stateRes] = await Promise.all([
    supabase
      .from("user_custom_dolls")
      .delete()
      .eq("user_id", userId)
      .eq("id", dollId),
    supabase
      .from("user_doll_states")
      .delete()
      .eq("user_id", userId)
      .eq("doll_id", dollId),
  ]);

  if (customRes.error) return { ok: false, error: customRes.error.message };
  if (stateRes.error) return { ok: false, error: stateRes.error.message };
  return { ok: true, data: undefined };
}

export async function uploadUserPhotoToCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  photo: UserPhotoRecord,
): Promise<CloudResult<UserPhotoRecord>> {
  try {
    const blob = await dataUrlToBlob(photo.dataUrl);
    const ext = blob.type.includes("webp")
      ? "webp"
      : blob.type.includes("png")
        ? "png"
        : "jpg";
    const storagePath = `${userId}/${photo.id}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(storagePath, blob, {
        contentType: blob.type || "image/webp",
        upsert: true,
      });

    if (uploadErr) {
      return { ok: false, error: uploadErr.message };
    }

    const { error: rowErr } = await supabase.from("user_photos").upsert(
      {
        user_id: userId,
        id: photo.id,
        doll_id: photo.dollId,
        name: photo.name,
        caption: photo.caption,
        storage_path: storagePath,
        width: photo.width,
        height: photo.height,
        created_at: photo.createdAt,
      },
      { onConflict: "user_id,id" },
    );

    if (rowErr) {
      await supabase.storage.from(PHOTO_BUCKET).remove([storagePath]);
      return { ok: false, error: rowErr.message };
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrl(storagePath, 60 * 60 * 24);

    if (signErr || !signed?.signedUrl) {
      return {
        ok: false,
        error: signErr?.message || "No se pudo firmar la URL de la foto",
      };
    }

    return {
      ok: true,
      data: {
        ...photo,
        storagePath,
        dataUrl: signed.signedUrl,
        thumbUrl: signed.signedUrl,
      },
    };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function updateUserPhotoCaptionInCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  photoId: string,
  caption: string,
): Promise<CloudResult> {
  const { error } = await supabase
    .from("user_photos")
    .update({ caption })
    .eq("user_id", userId)
    .eq("id", photoId);

  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function deleteUserPhotoFromCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  photoId: string,
  storagePath?: string,
): Promise<CloudResult> {
  const { data, error } = await supabase
    .from("user_photos")
    .delete()
    .eq("user_id", userId)
    .eq("id", photoId)
    .select("storage_path")
    .maybeSingle();

  if (error) return { ok: false, error: error.message };

  const resolvedPath =
    data?.storage_path ||
    (storagePath && storagePath.startsWith(`${userId}/`) ? storagePath : "");

  if (resolvedPath) {
    const { error: storageErr } = await supabase.storage
      .from(PHOTO_BUCKET)
      .remove([resolvedPath]);
    if (storageErr) return { ok: false, error: storageErr.message };
  }

  return { ok: true, data: undefined };
}

export async function pushFullStateToCloud(
  supabase: SupabaseClient<Database>,
  userId: string,
  state: UserCollectionState,
): Promise<CloudResult> {
  const dollIds = new Set<string>([
    ...Object.keys(state.owned),
    ...Object.keys(state.wish),
    ...Object.keys(state.fav),
    ...Object.keys(state.notes),
    ...Object.keys(state.customCovers),
    ...Object.keys(state.displayStatus),
    ...Object.keys(state.shopPrices),
    ...Object.keys(state.dollRotation),
    ...Object.keys(state.wishlistMeta),
  ]);

  const builtRows = [...dollIds]
    .map((dollId) => buildDollStateRow(userId, dollId, state))
    .filter((b) => !b.isEmpty);

  if (builtRows.length > 0) {
    for (let i = 0; i < builtRows.length; i += 200) {
      const chunk = builtRows.slice(i, i + 200).map((b) => b.row);
      const { error } = await supabase
        .from("user_doll_states")
        .upsert(chunk, { onConflict: "user_id,doll_id" });
      if (error) {
        if (isMissingExtendedSchemaError(error)) {
          const noRotChunk = builtRows
            .slice(i, i + 200)
            .map((b) => b.withoutRotationRow);
          const noRotRes = await supabase
            .from("user_doll_states")
            .upsert(noRotChunk, { onConflict: "user_id,doll_id" });
          if (noRotRes.error) {
            if (isMissingExtendedSchemaError(noRotRes.error)) {
              const shopChunk = builtRows
                .slice(i, i + 200)
                .map((b) => b.shopOnlyRow);
              const shopRes = await supabase
                .from("user_doll_states")
                .upsert(shopChunk, { onConflict: "user_id,doll_id" });
              if (shopRes.error) {
                if (isMissingExtendedSchemaError(shopRes.error)) {
                  const legacyChunk = builtRows
                    .slice(i, i + 200)
                    .map((b) => b.legacyRow);
                  const legacyRes = await supabase
                    .from("user_doll_states")
                    .upsert(legacyChunk, { onConflict: "user_id,doll_id" });
                  if (legacyRes.error) {
                    return { ok: false, error: legacyRes.error.message };
                  }
                } else {
                  return { ok: false, error: shopRes.error.message };
                }
              }
            } else {
              return { ok: false, error: noRotRes.error.message };
            }
          }
        } else {
          return { ok: false, error: error.message };
        }
      }
    }
  }

  const shopRes = await upsertShopStateInCloud(supabase, userId, state.shop);
  if (!shopRes.ok) return shopRes;

  const budgetRes = await saveMonthlyBudgetInCloud(
    supabase,
    userId,
    state.monthlyBudget,
  );
  if (!budgetRes.ok) return budgetRes;

  if (state.purchases.length > 0) {
    const purchaseRows = state.purchases.map((p) => ({
      user_id: userId,
      id: p.id,
      doll_id: p.dollId || null,
      title: p.title,
      brand: p.brand || null,
      character: p.character || null,
      line: p.line || null,
      cover: p.cover || null,
      price: p.price,
      currency: p.currency || "EUR",
      purchase_date: p.purchaseDate,
      store: p.store || "",
      condition: p.condition || "complete",
      note: p.note || "",
      created_at: p.createdAt,
    }));
    for (let i = 0; i < purchaseRows.length; i += 200) {
      const { error } = await supabase
        .from("user_purchases")
        .upsert(purchaseRows.slice(i, i + 200), { onConflict: "user_id,id" });
      if (error && !isMissingExtendedSchemaError(error)) {
        return { ok: false, error: error.message };
      }
    }
  }

  const goalsRes = await syncGoalsToCloud(
    supabase,
    userId,
    state.goals,
    state.activeGoalId,
  );
  if (!goalsRes.ok) return goalsRes;

  if (state.customDolls.length > 0) {
    const customRows = state.customDolls.map((d) => ({
      user_id: userId,
      id: d.id,
      title: d.title,
      brand: d.brand || null,
      character: d.character,
      line: d.line,
      type: d.type,
      created_at: d.createdAt,
    }));
    const { error } = await supabase
      .from("user_custom_dolls")
      .upsert(customRows, { onConflict: "user_id,id" });
    if (error) return { ok: false, error: error.message };
  }

  return { ok: true, data: undefined };
}
