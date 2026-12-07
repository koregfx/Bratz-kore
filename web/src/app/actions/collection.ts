"use server";

import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getPrismaDb, isPrismaDbConfigured } from "@/prisma/db";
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

const PHOTO_BUCKET = "user-doll-photos";

export interface WorkspacePayload {
  preferences: UserPreferences;
  collection: UserCollectionState;
  photos: UserPhotoRecord[];
  hasCloudData: boolean;
}

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; reason: "unconfigured" | "unauthenticated" | "error"; message?: string };

async function getAuthorizedPrismaContext() {
  if (!isPrismaDbConfigured()) {
    return { status: "unconfigured" as const };
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { status: "unconfigured" as const };
  }

  const [{ data: userData }, { data: sessionData }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.getSession(),
  ]);

  const user = userData.user;
  const jwt = sessionData.session?.access_token;
  if (!user || !jwt) {
    return { status: "unauthenticated" as const };
  }

  const db = await getPrismaDb();
  const userDb = await db.asUser(jwt);

  return {
    status: "ok" as const,
    userId: user.id,
    supabase,
    userDb,
  };
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is string => typeof x === "string");
}

export async function loadWorkspaceAction(
  coreCharacters: string[],
  brands?: string[],
): Promise<ActionResult<WorkspacePayload>> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    const { userId, supabase, userDb } = ctx;
    const { Profile, UserDollState, UserGoal, UserCustomDoll, UserPhoto } =
      userDb.orm.public;

    const [profileRow, stateRows, goalRows, customRows, photoRows] =
      await Promise.all([
        Profile.where({ id: userId }).first(),
        UserDollState.where({ userId }).all(),
        UserGoal.where({ userId })
          .orderBy((g) => g.sortOrder.asc())
          .all(),
        UserCustomDoll.where({ userId })
          .orderBy((d) => d.createdAt.asc())
          .all(),
        UserPhoto.where({ userId })
          .orderBy((p) => p.createdAt.asc())
          .all(),
      ]);

    const preferences: UserPreferences = profileRow
      ? sanitizePreferences({
          displayName: profileRow.displayName,
          favoriteBrand: profileRow.favoriteBrand,
          themeAccent: profileRow.themeAccent,
          defaultView: profileRow.defaultView,
          defaultSort: profileRow.defaultSort,
          cardSize: profileRow.cardSize,
          defaultBackdrop: profileRow.defaultBackdrop,
        })
      : { ...DEFAULT_PREFERENCES };

    const owned: Record<string, boolean> = {};
    const wish: Record<string, boolean> = {};
    const fav: Record<string, boolean> = {};
    const notes: Record<string, string> = {};
    const customCovers: Record<string, string> = {};

    for (const row of stateRows) {
      if (row.owned) owned[row.dollId] = true;
      if (row.wish) wish[row.dollId] = true;
      if (row.fav) fav[row.dollId] = true;
      if (row.note && row.note.trim()) notes[row.dollId] = row.note;
      if (row.customCoverPhotoId) {
        customCovers[row.dollId] = row.customCoverPhotoId;
      }
    }

    const defaultGoals = createDefaultGoals(coreCharacters, brands);
    const cloudGoals: CollectionGoal[] = goalRows.map((g) => ({
      id: g.id,
      name: g.name || "Mi objetivo",
      type: (g.type || "all") as GoalType,
      brand: g.brand || undefined,
      characters: toStringArray(g.characters),
      lines: toStringArray(g.lines),
      dollIds: toStringArray(g.dollIds),
    }));

    const goals = cloudGoals.length ? cloudGoals : defaultGoals;
    const activeRow = goalRows.find((g) => g.isActive);
    const activeGoalId = activeRow?.id || goals[0]?.id || "goal-all";

    const customDolls: CustomDollRecord[] = customRows.map((d) => ({
      id: d.id,
      title: d.title,
      brand: d.brand || undefined,
      character: d.character || "Otros",
      line: d.line || "Mi Colección",
      type: d.type || "Mi Muñeca",
      createdAt:
        d.createdAt instanceof Date
          ? d.createdAt.toISOString()
          : String(d.createdAt),
    }));

    let photos: UserPhotoRecord[] = [];
    if (photoRows.length > 0) {
      const paths = photoRows.map((p) => p.storagePath);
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
          const signed = urlByPath.get(p.storagePath) || "";
          if (!signed) return null;
          return {
            id: p.id,
            dollId: p.dollId,
            name: p.name,
            caption: p.caption || "",
            createdAt:
              p.createdAt instanceof Date
                ? p.createdAt.toISOString()
                : String(p.createdAt),
            dataUrl: signed,
            thumbUrl: signed,
            storagePath: p.storagePath,
            width: p.width || 0,
            height: p.height || 0,
          } as UserPhotoRecord;
        })
        .filter((x): x is UserPhotoRecord => x !== null);
    }

    const hasCloudData =
      stateRows.length > 0 ||
      goalRows.length > 0 ||
      customRows.length > 0 ||
      photoRows.length > 0;

    return {
      ok: true,
      data: {
        preferences,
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
      },
    };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function savePreferencesAction(
  prefs: UserPreferences,
): Promise<ActionResult> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    const clean = sanitizePreferences(prefs);
    await ctx.userDb.orm.public.Profile.upsert({
      create: {
        id: ctx.userId,
        displayName: clean.displayName.trim(),
        favoriteBrand: clean.favoriteBrand,
        themeAccent: clean.themeAccent,
        defaultView: clean.defaultView,
        defaultSort: clean.defaultSort,
        cardSize: clean.cardSize,
        defaultBackdrop: clean.defaultBackdrop,
      },
      update: {
        displayName: clean.displayName.trim(),
        favoriteBrand: clean.favoriteBrand,
        themeAccent: clean.themeAccent,
        defaultView: clean.defaultView,
        defaultSort: clean.defaultSort,
        cardSize: clean.cardSize,
        defaultBackdrop: clean.defaultBackdrop,
      },
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function upsertDollStateAction(
  dollId: string,
  payload: {
    owned: boolean;
    wish: boolean;
    fav: boolean;
    note: string;
    customCoverPhotoId: string | null;
  },
): Promise<ActionResult> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    const { UserDollState } = ctx.userDb.orm.public;
    const trimmedNote = payload.note.trim();

    if (
      !payload.owned &&
      !payload.wish &&
      !payload.fav &&
      !trimmedNote &&
      !payload.customCoverPhotoId
    ) {
      await UserDollState.where({ userId: ctx.userId, dollId }).delete();
      return { ok: true, data: undefined };
    }

    await UserDollState.upsert({
      create: {
        userId: ctx.userId,
        dollId,
        owned: payload.owned,
        wish: payload.wish,
        fav: payload.fav,
        note: trimmedNote,
        customCoverPhotoId: payload.customCoverPhotoId,
      },
      update: {
        owned: payload.owned,
        wish: payload.wish,
        fav: payload.fav,
        note: trimmedNote,
        customCoverPhotoId: payload.customCoverPhotoId,
      },
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function syncGoalsAction(
  goals: CollectionGoal[],
  activeGoalId: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    await ctx.userDb.transaction(async (tx) => {
      const { UserGoal } = tx.orm.public;

      for (let idx = 0; idx < goals.length; idx++) {
        const g = goals[idx];
        await UserGoal.upsert({
          create: {
            userId: ctx.userId,
            id: g.id,
            name: g.name,
            type: g.type,
            brand: g.brand || null,
            characters: g.characters,
            lines: g.lines,
            dollIds: g.dollIds,
            isActive: g.id === activeGoalId,
            sortOrder: idx,
          },
          update: {
            name: g.name,
            type: g.type,
            brand: g.brand || null,
            characters: g.characters,
            lines: g.lines,
            dollIds: g.dollIds,
            isActive: g.id === activeGoalId,
            sortOrder: idx,
          },
        });
      }

      const existing = await UserGoal.where({ userId: ctx.userId })
        .select("id")
        .all();
      const keepIds = new Set(goals.map((g) => g.id));
      const staleIds = existing
        .map((r) => r.id)
        .filter((id) => !keepIds.has(id));

      if (staleIds.length > 0) {
        await UserGoal.where((g) => g.userId.eq(ctx.userId))
          .where((g) => g.id.in(staleIds))
          .deleteAll();
      }
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function upsertCustomDollAction(
  doll: CustomDollRecord,
): Promise<ActionResult> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    await ctx.userDb.orm.public.UserCustomDoll.upsert({
      create: {
        userId: ctx.userId,
        id: doll.id,
        title: doll.title,
        brand: doll.brand || null,
        character: doll.character,
        line: doll.line,
        type: doll.type,
      },
      update: {
        title: doll.title,
        brand: doll.brand || null,
        character: doll.character,
        line: doll.line,
        type: doll.type,
      },
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function deleteCustomDollAction(
  dollId: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    await ctx.userDb.transaction(async (tx) => {
      await tx.orm.public.UserCustomDoll.where({
        userId: ctx.userId,
        id: dollId,
      }).delete();
      await tx.orm.public.UserDollState.where({
        userId: ctx.userId,
        dollId,
      }).delete();
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function registerUserPhotoAction(photo: {
  id: string;
  dollId: string;
  name: string;
  caption: string;
  storagePath: string;
  width: number;
  height: number;
}): Promise<ActionResult> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    await ctx.userDb.orm.public.UserPhoto.upsert({
      create: {
        userId: ctx.userId,
        id: photo.id,
        dollId: photo.dollId,
        name: photo.name,
        caption: photo.caption,
        storagePath: photo.storagePath,
        width: photo.width,
        height: photo.height,
      },
      update: {
        caption: photo.caption,
        storagePath: photo.storagePath,
        width: photo.width,
        height: photo.height,
      },
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function updatePhotoCaptionAction(
  photoId: string,
  caption: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    await ctx.userDb.orm.public.UserPhoto.where({
      userId: ctx.userId,
      id: photoId,
    }).update({ caption });

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function deleteUserPhotoAction(
  photoId: string,
  storagePath?: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    await ctx.userDb.orm.public.UserPhoto.where({
      userId: ctx.userId,
      id: photoId,
    }).delete();

    if (storagePath) {
      await ctx.supabase.storage.from(PHOTO_BUCKET).remove([storagePath]);
    }

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}

export async function pushFullStateAction(
  state: UserCollectionState,
): Promise<ActionResult> {
  try {
    const ctx = await getAuthorizedPrismaContext();
    if (ctx.status !== "ok") {
      return { ok: false, reason: ctx.status };
    }

    const dollIds = new Set<string>([
      ...Object.keys(state.owned),
      ...Object.keys(state.wish),
      ...Object.keys(state.fav),
      ...Object.keys(state.notes),
      ...Object.keys(state.customCovers),
    ]);

    await ctx.userDb.transaction(async (tx) => {
      const { UserDollState, UserGoal, UserCustomDoll } = tx.orm.public;

      for (const dollId of dollIds) {
        const owned = Boolean(state.owned[dollId]);
        const wish = Boolean(state.wish[dollId]);
        const fav = Boolean(state.fav[dollId]);
        const note = (state.notes[dollId] || "").trim();
        const customCoverPhotoId = state.customCovers[dollId] || null;

        if (!owned && !wish && !fav && !note && !customCoverPhotoId) continue;
        await UserDollState.upsert({
          create: {
            userId: ctx.userId,
            dollId,
            owned,
            wish,
            fav,
            note,
            customCoverPhotoId,
          },
          update: {
            owned,
            wish,
            fav,
            note,
            customCoverPhotoId,
          },
        });
      }

      for (let idx = 0; idx < state.goals.length; idx++) {
        const g = state.goals[idx];
        await UserGoal.upsert({
          create: {
            userId: ctx.userId,
            id: g.id,
            name: g.name,
            type: g.type,
            brand: g.brand || null,
            characters: g.characters,
            lines: g.lines,
            dollIds: g.dollIds,
            isActive: g.id === state.activeGoalId,
            sortOrder: idx,
          },
          update: {
            name: g.name,
            type: g.type,
            brand: g.brand || null,
            characters: g.characters,
            lines: g.lines,
            dollIds: g.dollIds,
            isActive: g.id === state.activeGoalId,
            sortOrder: idx,
          },
        });
      }

      for (const d of state.customDolls) {
        await UserCustomDoll.upsert({
          create: {
            userId: ctx.userId,
            id: d.id,
            title: d.title,
            brand: d.brand || null,
            character: d.character,
            line: d.line,
            type: d.type,
          },
          update: {
            title: d.title,
            brand: d.brand || null,
            character: d.character,
            line: d.line,
            type: d.type,
          },
        });
      }
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, reason: "error", message: String(err) };
  }
}
