import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CollectionGoal,
  CustomDollRecord,
  GoalType,
  UserCollectionState,
  UserPhotoRecord,
  UserPreferences,
} from "@/types";
import {
  createDefaultGoals,
  DEFAULT_PREFERENCES,
  sanitizePreferences,
} from "@/utils/catalog";
import { dataUrlToBlob } from "@/utils/photoStore";

const PHOTO_BUCKET = "user-doll-photos";

export interface CloudHydrationResult {
  preferences: UserPreferences;
  collection: UserCollectionState;
  photos: UserPhotoRecord[];
  hasCloudData: boolean;
}

export async function loadUserProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<UserPreferences> {
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "display_name, favorite_brand, theme_accent, default_view, default_sort, card_size, default_backdrop",
    )
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) {
    return { ...DEFAULT_PREFERENCES };
  }

  return sanitizePreferences({
    displayName: data.display_name,
    favoriteBrand: data.favorite_brand,
    themeAccent: data.theme_accent,
    defaultView: data.default_view,
    defaultSort: data.default_sort,
    cardSize: data.card_size,
    defaultBackdrop: data.default_backdrop,
  });
}

export async function saveUserProfile(
  supabase: SupabaseClient,
  userId: string,
  prefs: UserPreferences,
): Promise<boolean> {
  const { error } = await supabase.from("profiles").upsert(
    {
      id: userId,
      display_name: prefs.displayName.trim(),
      favorite_brand: prefs.favoriteBrand,
      theme_accent: prefs.themeAccent,
      default_view: prefs.defaultView,
      default_sort: prefs.defaultSort,
      card_size: prefs.cardSize,
      default_backdrop: prefs.defaultBackdrop,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  return !error;
}

export async function loadCloudWorkspace(
  supabase: SupabaseClient,
  userId: string,
  coreCharacters: string[],
  brands?: string[],
): Promise<CloudHydrationResult> {
  const [profileRes, statesRes, goalsRes, customRes, photosRes] =
    await Promise.all([
      loadUserProfile(supabase, userId),
      supabase
        .from("user_doll_states")
        .select("doll_id, owned, wish, fav, note, custom_cover_photo_id")
        .eq("user_id", userId),
      supabase
        .from("user_goals")
        .select("id, name, type, brand, characters, lines, doll_ids, is_active, sort_order")
        .eq("user_id", userId)
        .order("sort_order", { ascending: true }),
      supabase
        .from("user_custom_dolls")
        .select("id, title, brand, character, line, type, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
      supabase
        .from("user_photos")
        .select("id, doll_id, name, caption, storage_path, width, height, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
    ]);

  const owned: Record<string, boolean> = {};
  const wish: Record<string, boolean> = {};
  const fav: Record<string, boolean> = {};
  const notes: Record<string, string> = {};
  const customCovers: Record<string, string> = {};

  for (const row of statesRes.data || []) {
    if (row.owned) owned[row.doll_id] = true;
    if (row.wish) wish[row.doll_id] = true;
    if (row.fav) fav[row.doll_id] = true;
    if (row.note && String(row.note).trim()) notes[row.doll_id] = row.note;
    if (row.custom_cover_photo_id) {
      customCovers[row.doll_id] = row.custom_cover_photo_id;
    }
  }

  const defaultGoals = createDefaultGoals(coreCharacters, brands);
  const cloudGoals: CollectionGoal[] = (goalsRes.data || []).map((g) => ({
    id: String(g.id),
    name: String(g.name || "Mi objetivo"),
    type: (g.type || "all") as GoalType,
    brand: g.brand || undefined,
    characters: Array.isArray(g.characters) ? g.characters : [],
    lines: Array.isArray(g.lines) ? g.lines : [],
    dollIds: Array.isArray(g.doll_ids) ? g.doll_ids : [],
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

  // Resolve signed URLs for all stored user photos in a single batch call
  const photoRows = photosRes.data || [];
  let photos: UserPhotoRecord[] = [];
  if (photoRows.length > 0) {
    const paths = photoRows.map((p) => String(p.storage_path));
    const { data: signedList } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(paths, 60 * 60 * 24);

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
    (statesRes.data?.length || 0) > 0 ||
    (goalsRes.data?.length || 0) > 0 ||
    (customRes.data?.length || 0) > 0 ||
    photoRows.length > 0;

  return {
    preferences: profileRes,
    collection: {
      owned,
      wish,
      fav,
      notes,
      goals,
      activeGoalId,
      customCovers,
      customDolls,
    },
    photos,
    hasCloudData,
  };
}

export async function upsertDollStateInCloud(
  supabase: SupabaseClient,
  userId: string,
  dollId: string,
  state: UserCollectionState,
): Promise<void> {
  const owned = Boolean(state.owned[dollId]);
  const wish = Boolean(state.wish[dollId]);
  const fav = Boolean(state.fav[dollId]);
  const note = (state.notes[dollId] || "").trim();
  const customCover = state.customCovers[dollId] || null;

  if (!owned && !wish && !fav && !note && !customCover) {
    await supabase
      .from("user_doll_states")
      .delete()
      .eq("user_id", userId)
      .eq("doll_id", dollId);
    return;
  }

  await supabase.from("user_doll_states").upsert(
    {
      user_id: userId,
      doll_id: dollId,
      owned,
      wish,
      fav,
      note,
      custom_cover_photo_id: customCover,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,doll_id" },
  );
}

export async function syncGoalsToCloud(
  supabase: SupabaseClient,
  userId: string,
  goals: CollectionGoal[],
  activeGoalId: string,
): Promise<void> {
  const rows = goals.map((g, idx) => ({
    user_id: userId,
    id: g.id,
    name: g.name,
    type: g.type,
    brand: g.brand || null,
    characters: g.characters,
    lines: g.lines,
    doll_ids: g.dollIds,
    is_active: g.id === activeGoalId,
    sort_order: idx,
    updated_at: new Date().toISOString(),
  }));

  if (rows.length > 0) {
    await supabase
      .from("user_goals")
      .upsert(rows, { onConflict: "user_id,id" });
  }

  const { data: existing } = await supabase
    .from("user_goals")
    .select("id")
    .eq("user_id", userId);

  const keepIds = new Set(goals.map((g) => g.id));
  const staleIds = (existing || [])
    .map((r) => String(r.id))
    .filter((id) => !keepIds.has(id));

  if (staleIds.length > 0) {
    await supabase
      .from("user_goals")
      .delete()
      .eq("user_id", userId)
      .in("id", staleIds);
  }
}

export async function upsertCustomDollInCloud(
  supabase: SupabaseClient,
  userId: string,
  doll: CustomDollRecord,
): Promise<void> {
  await supabase.from("user_custom_dolls").upsert(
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
}

export async function deleteCustomDollFromCloud(
  supabase: SupabaseClient,
  userId: string,
  dollId: string,
): Promise<void> {
  await Promise.all([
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
}

export async function uploadPhotoBlobToStorage(
  supabase: SupabaseClient,
  userId: string,
  photo: UserPhotoRecord,
): Promise<{ storagePath: string; signedUrl: string } | null> {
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

    if (uploadErr) return null;

    const { data: signed } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrl(storagePath, 60 * 60 * 24);

    return {
      storagePath,
      signedUrl: signed?.signedUrl || photo.dataUrl,
    };
  } catch {
    return null;
  }
}

export async function uploadUserPhotoToCloud(
  supabase: SupabaseClient,
  userId: string,
  photo: UserPhotoRecord,
): Promise<UserPhotoRecord | null> {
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
      return null;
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
      return null;
    }

    const { data: signed } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrl(storagePath, 60 * 60 * 24);

    const url = signed?.signedUrl || photo.dataUrl;
    return {
      ...photo,
      storagePath,
      dataUrl: url,
      thumbUrl: url,
    };
  } catch {
    return null;
  }
}

export async function updateUserPhotoCaptionInCloud(
  supabase: SupabaseClient,
  userId: string,
  photoId: string,
  caption: string,
): Promise<void> {
  await supabase
    .from("user_photos")
    .update({ caption })
    .eq("user_id", userId)
    .eq("id", photoId);
}

export async function deleteUserPhotoFromCloud(
  supabase: SupabaseClient,
  userId: string,
  photoId: string,
  storagePath?: string,
): Promise<void> {
  await supabase
    .from("user_photos")
    .delete()
    .eq("user_id", userId)
    .eq("id", photoId);

  if (storagePath) {
    await supabase.storage.from(PHOTO_BUCKET).remove([storagePath]);
  }
}

export async function pushFullStateToCloud(
  supabase: SupabaseClient,
  userId: string,
  state: UserCollectionState,
): Promise<void> {
  const dollIds = new Set<string>([
    ...Object.keys(state.owned),
    ...Object.keys(state.wish),
    ...Object.keys(state.fav),
    ...Object.keys(state.notes),
    ...Object.keys(state.customCovers),
  ]);

  const now = new Date().toISOString();
  const stateRows = [...dollIds].map((dollId) => ({
    user_id: userId,
    doll_id: dollId,
    owned: Boolean(state.owned[dollId]),
    wish: Boolean(state.wish[dollId]),
    fav: Boolean(state.fav[dollId]),
    note: (state.notes[dollId] || "").trim(),
    custom_cover_photo_id: state.customCovers[dollId] || null,
    updated_at: now,
  }));

  if (stateRows.length > 0) {
    for (let i = 0; i < stateRows.length; i += 200) {
      await supabase
        .from("user_doll_states")
        .upsert(stateRows.slice(i, i + 200), { onConflict: "user_id,doll_id" });
    }
  }

  await syncGoalsToCloud(supabase, userId, state.goals, state.activeGoalId);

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
    await supabase
      .from("user_custom_dolls")
      .upsert(customRows, { onConflict: "user_id,id" });
  }
}
