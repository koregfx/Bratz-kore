"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Camera,
  Cloud,
  CloudOff,
  Compass,
  Download,
  Filter,
  LogIn,
  Search,
  Settings,
  Shield,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Target,
  Upload,
  User,
  X,
} from "lucide-react";
import type {
  AuthUserSummary,
  CatalogData,
  CatalogImage,
  CatalogOverrideRecord,
  CollectionGoal,
  CustomDollRecord,
  DollItem,
  FiltersState,
  SortMode,
  StatusFilter,
  UserCollectionState,
  UserPhotoRecord,
  UserPreferences,
  ViewMode,
} from "@/types";
import {
  computeGoalProgress,
  DEFAULT_PREFERENCES,
  getBrandColor,
  getCharColor,
  getGoalTypeLabel,
  hasLocalProgress,
  isCollectorItem,
  loadLocalPreferences,
  loadUserState,
  norm,
  parseUserState,
  saveLocalPreferences,
  saveUserState,
  STORAGE_KEY,
} from "@/utils/catalog";
import {
  deleteUserPhoto,
  loadAllUserPhotos,
  processUploadedPhoto,
  replaceAllUserPhotos,
  sanitizeImportedPhotos,
  saveUserPhoto,
  saveUserPhotosBulk,
} from "@/utils/photoStore";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  deleteCustomDollFromCloud,
  deleteUserPhotoFromCloud,
  loadCloudWorkspace,
  pushFullStateToCloud,
  saveUserProfile,
  syncGoalsToCloud,
  updateUserPhotoCaptionInCloud,
  uploadPhotoBlobToStorage,
  uploadUserPhotoToCloud,
  upsertCustomDollInCloud,
  upsertDollStateInCloud,
} from "@/lib/supabase/cloudStore";
import {
  deleteCustomDollAction,
  deleteUserPhotoAction,
  loadWorkspaceAction,
  pushFullStateAction,
  registerUserPhotoAction,
  savePreferencesAction,
  syncGoalsAction,
  updatePhotoCaptionAction,
  upsertCustomDollAction,
  upsertDollStateAction,
} from "@/app/actions/collection";
import { DollCard } from "@/components/DollCard";
import { DetailModal } from "@/components/DetailModal";
import { GoalModal } from "@/components/GoalModal";
import { CompareModal } from "@/components/CompareModal";
import { UploadPhotosModal } from "@/components/UploadPhotosModal";
import {
  applyCatalogOverrides,
  loadLocalOverrides,
  saveLocalOverrides,
} from "@/utils/overrides";
import {
  checkMyAdminStatusAction,
  deleteCatalogOverrideAction,
  loadCatalogOverridesAction,
  mergeDollsAction,
  saveCatalogOverrideAction,
} from "@/app/actions/admin";
import { AdminModal } from "@/components/AdminModal";
import { AuthModal } from "@/components/AuthModal";
import { PreferencesModal } from "@/components/PreferencesModal";

const PAGE_SIZE = 72;

const EMPTY_CATALOG: CatalogData = {
  title: "BRATZ & MONSTER HIGH ARCHIVE",
  eyebrow: "✦ REGISTRO DE COLECCIONES · NEXT.JS + SUPABASE",
  mode: "remote",
  storageKey: STORAGE_KEY,
  generatedAt: "",
  brands: ["Bratz", "Monster High"],
  coreCharacters: [
    "Cloe",
    "Jade",
    "Sasha",
    "Yasmin",
    "Draculaura",
    "Frankie Stein",
    "Clawdeen Wolf",
    "Lagoona Blue",
    "Cleo de Nile",
  ],
  totalDolls: 0,
  totalImages: 0,
  items: [],
};

interface ArchiveAppProps {
  initialUser: AuthUserSummary | null;
  supabaseConfigured: boolean;
  prismaConfigured: boolean;
  initialOverrides: Record<string, CatalogOverrideRecord>;
}

export const ArchiveApp: React.FC<ArchiveAppProps> = ({
  initialUser,
  supabaseConfigured,
  prismaConfigured,
  initialOverrides,
}) => {
  const [catalog, setCatalog] = useState<CatalogData>(EMPTY_CATALOG);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [overrides, setOverrides] =
    useState<Record<string, CatalogOverrideRecord>>(initialOverrides);

  const [user, setUser] = useState<AuthUserSummary | null>(initialUser);
  const [syncState, setSyncState] = useState<"local" | "syncing" | "synced">(
    initialUser ? "syncing" : "local",
  );
  const [preferences, setPreferences] = useState<UserPreferences>(
    DEFAULT_PREFERENCES,
  );
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [userState, setUserState] = useState<UserCollectionState>(() =>
    parseUserState(null, EMPTY_CATALOG.coreCharacters, EMPTY_CATALOG.brands),
  );
  const [userPhotos, setUserPhotos] = useState<UserPhotoRecord[]>([]);
  const [hydratedLocal, setHydratedLocal] = useState(false);

  const [filters, setFilters] = useState<FiltersState>({
    query: "",
    brand: "all",
    provider: "all",
    generation: "all",
    year: "all",
    character: "all",
    line: "all",
    status: "all",
    sort: "title-asc",
    view: "grid",
  });
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [cardMin, setCardMin] = useState<number>(235);

  const [activeDoll, setActiveDoll] = useState<{
    id: string;
    photoIdx: number;
  } | null>(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [prefsModalOpen, setPrefsModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminTargetDollId, setAdminTargetDollId] = useState<string | null>(
    null,
  );
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparePhotoIndex, setComparePhotoIndex] = useState<
    Record<string, number>
  >({});
  const [compareOpen, setCompareOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastVisible, setToastVisible] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const noteTimersRef = useRef<Map<string, number>>(new Map());
  const captionTimersRef = useRef<Map<string, number>>(new Map());
  const searchRef = useRef<HTMLInputElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const userStateRef = useRef(userState);
  userStateRef.current = userState;

  const storageKey = catalog.storageKey || STORAGE_KEY;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(
      () => setToastVisible(false),
      2800,
    );
  }, []);

  const applyPreferencesToView = useCallback((prefs: UserPreferences) => {
    setPreferences(prefs);
    setCardMin(prefs.cardSize || 235);
    setFilters((prev) => ({
      ...prev,
      brand: prefs.favoriteBrand || "all",
      view: prefs.defaultView || "grid",
      sort: prefs.defaultSort || "title-asc",
    }));
  }, []);

  // 1. Load static catalog JSON from /catalogo_colecciones.json
  useEffect(() => {
    let active = true;
    fetch("/catalogo_colecciones.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<CatalogData>;
      })
      .then((data) => {
        if (!active) return;
        setCatalog({
          ...EMPTY_CATALOG,
          ...data,
          eyebrow: prismaConfigured
            ? "✦ REGISTRO DE COLECCIONES · NEXT.JS + PRISMA 8 + SUPABASE"
            : "✦ REGISTRO DE COLECCIONES · NEXT.JS + SUPABASE POSTGRES",
        });
        setCatalogLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setCatalogError(
          `No se pudo cargar /catalogo_colecciones.json (${String(err)})`,
        );
        setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // 2. Hydrate local guest state & preferences on client mount
  useEffect(() => {
    const localPrefs = loadLocalPreferences();
    applyPreferencesToView(localPrefs);

    if (!supabaseConfigured) {
      const localOv = loadLocalOverrides();
      if (Object.keys(localOv).length > 0) {
        setOverrides(localOv);
      }
    }

    if (!initialUser) {
      const localState = loadUserState(
        EMPTY_CATALOG.coreCharacters,
        STORAGE_KEY,
        EMPTY_CATALOG.brands,
      );
      setUserState(localState);
      void loadAllUserPhotos().then((photos) => {
        setUserPhotos(photos);
      });
    }
    setHydratedLocal(true);
  }, [initialUser, applyPreferencesToView]);

  // 3. Hydrate cloud data whenever a user is authenticated (Prisma 8 Server Actions first)
  const hydrateFromCloud = useCallback(
    async (authUser: AuthUserSummary) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      setSyncState("syncing");
      try {
        let result = null;
        if (prismaConfigured) {
          const actionRes = await loadWorkspaceAction(
            EMPTY_CATALOG.coreCharacters,
            EMPTY_CATALOG.brands,
          );
          if (actionRes.ok) {
            result = actionRes.data;
          }
        }

        if (!result) {
          result = await loadCloudWorkspace(
            supabase,
            authUser.id,
            EMPTY_CATALOG.coreCharacters,
            EMPTY_CATALOG.brands,
          );
        }

        const localState = loadUserState(
          EMPTY_CATALOG.coreCharacters,
          STORAGE_KEY,
          EMPTY_CATALOG.brands,
        );

        // If brand-new cloud account and user already had local items, migrate automatically!
        if (!result.hasCloudData && hasLocalProgress(localState)) {
          const pushed = prismaConfigured
            ? (await pushFullStateAction(localState)).ok
            : false;
          if (!pushed) {
            await pushFullStateToCloud(supabase, authUser.id, localState);
          }
          setUserState(localState);
          showToast("Tu colección local se ha migrado a PostgreSQL ☁️");
        } else {
          setUserState(result.collection);
        }

        setUserPhotos(result.photos);
        applyPreferencesToView(result.preferences);
        setSyncState("synced");
      } catch {
        setSyncState("local");
        showToast("No se pudo conectar con la base de datos; usando modo local");
      }
    },
    [prismaConfigured, applyPreferencesToView, showToast],
  );

  // 4. Listen to Supabase Auth state changes
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;

    void supabase.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      if (data.user) {
        const { isAdmin } = await checkMyAdminStatusAction();
        if (!active) return;
        const summary: AuthUserSummary = {
          id: data.user.id,
          email: data.user.email || "",
          isAdmin,
        };
        setUser(summary);
        void hydrateFromCloud(summary);
      } else {
        setUser(null);
        setSyncState("local");
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session?.user) {
        void checkMyAdminStatusAction().then(({ isAdmin }) => {
          if (!active) return;
          const summary: AuthUserSummary = {
            id: session.user.id,
            email: session.user.email || "",
            isAdmin,
          };
          setUser(summary);
          void hydrateFromCloud(summary);
        });
      } else {
        setUser(null);
        setSyncState("local");
        const localState = loadUserState(
          EMPTY_CATALOG.coreCharacters,
          STORAGE_KEY,
          EMPTY_CATALOG.brands,
        );
        setUserState(localState);
        void loadAllUserPhotos().then(setUserPhotos);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [hydrateFromCloud]);

  // Persist local backup in localStorage when guest
  useEffect(() => {
    if (!hydratedLocal || user) return;
    saveUserState(userState, storageKey);
  }, [userState, storageKey, hydratedLocal, user]);

  // Body scroll lock when any modal is open
  useEffect(() => {
    const anyModal = Boolean(
      activeDoll ||
        goalModalOpen ||
        compareOpen ||
        uploadModalOpen ||
        authModalOpen ||
        prefsModalOpen ||
        adminModalOpen,
    );
    document.body.style.overflow = anyModal ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [
    activeDoll,
    goalModalOpen,
    compareOpen,
    uploadModalOpen,
    authModalOpen,
    prefsModalOpen,
    adminModalOpen,
  ]);

  // Global keyboard shortcuts (Escape & /)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if (e.key === "Escape") {
        if (adminModalOpen) setAdminModalOpen(false);
        else if (prefsModalOpen) setPrefsModalOpen(false);
        else if (authModalOpen) setAuthModalOpen(false);
        else if (compareOpen) setCompareOpen(false);
        else if (uploadModalOpen) setUploadModalOpen(false);
        else if (goalModalOpen) setGoalModalOpen(false);
        else if (activeDoll) setActiveDoll(null);
        return;
      }

      if (
        !inField &&
        e.key === "/" &&
        !activeDoll &&
        !goalModalOpen &&
        !compareOpen &&
        !uploadModalOpen &&
        !authModalOpen &&
        !prefsModalOpen &&
        !adminModalOpen
      ) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    activeDoll,
    goalModalOpen,
    compareOpen,
    uploadModalOpen,
    authModalOpen,
    prefsModalOpen,
    adminModalOpen,
  ]);

  // Cloud sync helper for single doll state (Prisma 8 Server Action -> fallback)
  const syncSingleDoll = useCallback(
    (dollId: string, nextState: UserCollectionState) => {
      if (!user) return;
      setSyncState("syncing");
      void (async () => {
        if (prismaConfigured) {
          const res = await upsertDollStateAction(dollId, {
            owned: Boolean(nextState.owned[dollId]),
            wish: Boolean(nextState.wish[dollId]),
            fav: Boolean(nextState.fav[dollId]),
            note: nextState.notes[dollId] || "",
            customCoverPhotoId: nextState.customCovers[dollId] || null,
          });
          if (res.ok) {
            setSyncState("synced");
            return;
          }
        }
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          await upsertDollStateInCloud(supabase, user.id, dollId, nextState);
        }
        setSyncState("synced");
      })();
    },
    [user, prismaConfigured],
  );

  // Cloud sync helper for goals (Prisma 8 Server Action -> fallback)
  const syncGoals = useCallback(
    (goals: CollectionGoal[], activeGoalId: string) => {
      if (!user) return;
      setSyncState("syncing");
      void (async () => {
        if (prismaConfigured) {
          const res = await syncGoalsAction(goals, activeGoalId);
          if (res.ok) {
            setSyncState("synced");
            return;
          }
        }
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          await syncGoalsToCloud(supabase, user.id, goals, activeGoalId);
        }
        setSyncState("synced");
      })();
    },
    [user, prismaConfigured],
  );

  // Index user photos by dollId
  const photosByDollId = useMemo(() => {
    const map = new Map<string, UserPhotoRecord[]>();
    for (const p of userPhotos) {
      const arr = map.get(p.dollId) || [];
      arr.push(p);
      map.set(p.dollId, arr);
    }
    return map;
  }, [userPhotos]);

  // Apply admin catalog overrides (edits, merges, variants, extra images, providers)
  const curatedCatalogItems = useMemo(
    () => applyCatalogOverrides(catalog.items, overrides),
    [catalog.items, overrides],
  );

  // Merge catalog items + custom dolls + user uploaded photos & custom covers
  const items = useMemo<DollItem[]>(() => {
    const mergedCatalog: DollItem[] = curatedCatalogItems.map((item) => {
      const extraPhotos = photosByDollId.get(item.id) || [];
      const extraImages: CatalogImage[] = extraPhotos.map((p) => ({
        src: p.dataUrl,
        thumb: p.thumbUrl,
        name: p.name,
        isUserPhoto: true,
        userPhotoId: p.id,
        caption: p.caption,
        createdAt: p.createdAt,
      }));
      const coverPhotoId = userState.customCovers[item.id];
      const coverRecord = coverPhotoId
        ? extraPhotos.find((p) => p.id === coverPhotoId)
        : undefined;

      if (!extraImages.length) return item;
      return {
        ...item,
        cover: coverRecord
          ? coverRecord.thumbUrl || coverRecord.dataUrl
          : item.cover,
        images: [...item.images, ...extraImages],
        count: item.images.length + extraImages.length,
      };
    });

    const customItems: DollItem[] = userState.customDolls
      .map((cd): DollItem | null => {
        const photos = photosByDollId.get(cd.id) || [];
        if (!photos.length) return null;
        const coverPhotoId = userState.customCovers[cd.id];
        const coverRecord =
          (coverPhotoId && photos.find((p) => p.id === coverPhotoId)) ||
          photos[0];
        const hoverRecord = photos.find((p) => p.id !== coverRecord.id);
        return {
          id: cd.id,
          title: cd.title,
          brand: cd.brand,
          character: cd.character,
          line: cd.line,
          type: cd.type,
          badges: [],
          tags: ["Mi muñeca"],
          url: "",
          folder: "",
          cover: coverRecord.thumbUrl || coverRecord.dataUrl,
          hover: hoverRecord ? hoverRecord.thumbUrl || hoverRecord.dataUrl : "",
          count: photos.length,
          images: photos.map((p) => ({
            src: p.dataUrl,
            thumb: p.thumbUrl,
            name: p.name,
            isUserPhoto: true,
            userPhotoId: p.id,
            caption: p.caption,
            createdAt: p.createdAt,
          })),
          isCustomDoll: true,
        };
      })
      .filter((x): x is DollItem => x !== null);

    return [...mergedCatalog, ...customItems];
  }, [
    curatedCatalogItems,
    photosByDollId,
    userState.customCovers,
    userState.customDolls,
  ]);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  const totalImagesAll = useMemo(
    () => items.reduce((acc, item) => acc + item.count, 0),
    [items],
  );

  // Derived metadata
  const { brandCounts, availableBrands } = useMemo(() => {
    const bMap = new Map<string, number>();
    for (const item of items) {
      if (item.brand) {
        bMap.set(item.brand, (bMap.get(item.brand) || 0) + 1);
      }
    }
    const ordered =
      catalog.brands && catalog.brands.length
        ? catalog.brands.filter((b) => bMap.has(b))
        : [...bMap.keys()].sort((a, b) => a.localeCompare(b, "es"));
    for (const b of bMap.keys()) {
      if (!ordered.includes(b)) ordered.push(b);
    }
    return { brandCounts: bMap, availableBrands: ordered };
  }, [items, catalog.brands]);

  const hasMultiBrand = availableBrands.length > 1;

  const brandScopedItems = useMemo(() => {
    if (filters.brand === "all") return items;
    return items.filter((item) => item.brand === filters.brand);
  }, [items, filters.brand]);

  const {
    charCounts,
    lineCounts,
    providerCounts,
    genCounts,
    yearCounts,
    sortedChars,
    sortedLines,
    sortedProviders,
    sortedGens,
    sortedYears,
  } = useMemo(() => {
    const cMap = new Map<string, number>();
    const lMap = new Map<string, number>();
    const pMap = new Map<string, number>();
    const gMap = new Map<string, number>();
    const yMap = new Map<string, number>();
    for (const item of brandScopedItems) {
      cMap.set(item.character, (cMap.get(item.character) || 0) + 1);
      lMap.set(item.line, (lMap.get(item.line) || 0) + 1);
      for (const prov of item.providers || []) {
        pMap.set(prov, (pMap.get(prov) || 0) + 1);
      }
      if (item.generation) {
        gMap.set(item.generation, (gMap.get(item.generation) || 0) + 1);
      }
      if (item.year) {
        const yStr = String(item.year);
        yMap.set(yStr, (yMap.get(yStr) || 0) + 1);
      }
    }
    const core = catalog.coreCharacters;
    const sChars = [...cMap.keys()].sort((a, b) => {
      const ai = core.indexOf(a);
      const bi = core.indexOf(b);
      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      return a.localeCompare(b, "es");
    });
    const sLines = [...lMap.keys()].sort((a, b) => a.localeCompare(b, "es"));
    const sProviders = [...pMap.keys()].sort(
      (a, b) => (pMap.get(b) || 0) - (pMap.get(a) || 0) || a.localeCompare(b, "es"),
    );
    const genOrder = [
      "G1",
      "G2",
      "G3",
      "Collector",
      "Skullector",
      "Bratz (2001–2009)",
      "Bratz (2010–2016)",
      "Bratz (2021–2026)",
    ];
    const sGens = [...gMap.keys()].sort((a, b) => {
      const ai = genOrder.indexOf(a);
      const bi = genOrder.indexOf(b);
      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      return a.localeCompare(b, "es");
    });
    const sYears = [...yMap.keys()].sort((a, b) => Number(b) - Number(a));
    return {
      charCounts: cMap,
      lineCounts: lMap,
      providerCounts: pMap,
      genCounts: gMap,
      yearCounts: yMap,
      sortedChars: sChars,
      sortedLines: sLines,
      sortedProviders: sProviders,
      sortedGens: sGens,
      sortedYears: sYears,
    };
  }, [brandScopedItems, catalog.coreCharacters]);

  const { allSortedChars, allSortedLines } = useMemo(() => {
    const cSet = new Set<string>();
    const lSet = new Set<string>();
    for (const item of items) {
      cSet.add(item.character);
      lSet.add(item.line);
    }
    const core = catalog.coreCharacters;
    return {
      allSortedChars: [...cSet].sort((a, b) => {
        const ai = core.indexOf(a);
        const bi = core.indexOf(b);
        if (ai !== -1 && bi !== -1) return ai - bi;
        if (ai !== -1) return -1;
        if (bi !== -1) return 1;
        return a.localeCompare(b, "es");
      }),
      allSortedLines: [...lSet].sort((a, b) => a.localeCompare(b, "es")),
    };
  }, [items, catalog.coreCharacters]);

  const activeGoal = useMemo(
    () =>
      userState.goals.find((g) => g.id === userState.activeGoalId) ||
      userState.goals[0],
    [userState.goals, userState.activeGoalId],
  );

  const goalProgress = useMemo(
    () => computeGoalProgress(activeGoal, items, userState.owned),
    [activeGoal, items, userState.owned],
  );

  const globalOwnedCount = useMemo(
    () => Object.keys(userState.owned).filter((id) => itemById.has(id)).length,
    [userState.owned, itemById],
  );
  const globalWishCount = useMemo(
    () => Object.keys(userState.wish).filter((id) => itemById.has(id)).length,
    [userState.wish, itemById],
  );
  const collectorCount = useMemo(
    () => items.filter(isCollectorItem).length,
    [items],
  );
  const dollsWithUserPhotosCount = useMemo(
    () => items.filter((i) => (photosByDollId.get(i.id)?.length || 0) > 0).length,
    [items, photosByDollId],
  );

  // Filtered & sorted items
  const filteredItems = useMemo(() => {
    const q = norm(filters.query.trim());
    const list = items.filter((item) => {
      if (filters.brand !== "all" && item.brand !== filters.brand) return false;
      if (
        filters.provider !== "all" &&
        !(item.providers || []).includes(filters.provider)
      ) {
        return false;
      }
      if (
        filters.generation !== "all" &&
        item.generation !== filters.generation
      ) {
        return false;
      }
      if (filters.year !== "all" && String(item.year || "") !== filters.year) {
        return false;
      }
      if (filters.character !== "all" && item.character !== filters.character) {
        return false;
      }
      if (filters.line !== "all" && item.line !== filters.line) return false;

      switch (filters.status) {
        case "goal-all":
          if (!goalProgress.targetIds.has(item.id)) return false;
          break;
        case "goal-missing":
          if (!goalProgress.targetIds.has(item.id) || userState.owned[item.id]) {
            return false;
          }
          break;
        case "goal-owned":
          if (!goalProgress.targetIds.has(item.id) || !userState.owned[item.id]) {
            return false;
          }
          break;
        case "owned":
          if (!userState.owned[item.id]) return false;
          break;
        case "wish":
          if (!userState.wish[item.id]) return false;
          break;
        case "fav":
          if (!userState.fav[item.id]) return false;
          break;
        case "with-photos":
          if (!photosByDollId.get(item.id)?.length) return false;
          break;
        case "missing":
          if (userState.owned[item.id]) return false;
          break;
        case "collector":
          if (!isCollectorItem(item)) return false;
          break;
      }

      if (q) {
        const captions = (photosByDollId.get(item.id) || [])
          .map((p) => p.caption)
          .join(" ");
        const hay = norm(
          `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${(item.providers || []).join(" ")} ${item.generation || ""} ${item.year || ""} ${item.type} ${item.badges.join(" ")} ${userState.notes[item.id] || ""} ${captions}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (filters.sort) {
        case "title-desc":
          return b.title.localeCompare(a.title, "es");
        case "year-desc":
          return (
            (b.year || 0) - (a.year || 0) ||
            a.title.localeCompare(b.title, "es")
          );
        case "year-asc":
          return (
            (a.year || 9999) - (b.year || 9999) ||
            a.title.localeCompare(b.title, "es")
          );
        case "photos-desc":
          return b.count - a.count || a.title.localeCompare(b.title, "es");
        case "character":
          return (
            a.character.localeCompare(b.character, "es") ||
            a.title.localeCompare(b.title, "es")
          );
        case "line":
          return (
            a.line.localeCompare(b.line, "es") ||
            a.title.localeCompare(b.title, "es")
          );
        default:
          return a.title.localeCompare(b.title, "es");
      }
    });

    return list;
  }, [items, filters, userState, goalProgress.targetIds, photosByDollId]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filters]);

  const hasMoreToRender = visibleCount < filteredItems.length;
  useEffect(() => {
    if (!hasMoreToRender) return;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) =>
            Math.min(filteredItems.length, prev + PAGE_SIZE),
          );
        }
      },
      { rootMargin: "500px" },
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, [hasMoreToRender, filteredItems.length]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount],
  );

  const groupedSections = useMemo(() => {
    if (filters.view === "grid") return null;
    const map = new Map<string, DollItem[]>();
    for (const item of filteredItems) {
      const key =
        filters.view === "character"
          ? item.character
          : filters.view === "year"
            ? item.year
              ? String(item.year)
              : "Sin año"
            : item.line;
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    }
    const core = catalog.coreCharacters;
    const keys = [...map.keys()].sort((a, b) => {
      if (filters.view === "year") {
        if (a === "Sin año") return 1;
        if (b === "Sin año") return -1;
        return Number(b) - Number(a);
      }
      if (filters.view === "character") {
        const ai = core.indexOf(a);
        const bi = core.indexOf(b);
        if (ai !== -1 && bi !== -1) return ai - bi;
        if (ai !== -1) return -1;
        if (bi !== -1) return 1;
      }
      return a.localeCompare(b, "es");
    });

    const out: { key: string; items: DollItem[]; totalInGroup: number }[] = [];
    let remaining = visibleCount;
    for (const key of keys) {
      if (remaining <= 0) break;
      const full = map.get(key) || [];
      const slice = full.slice(0, remaining);
      out.push({ key, items: slice, totalInGroup: full.length });
      remaining -= slice.length;
    }
    return out;
  }, [filteredItems, filters.view, catalog.coreCharacters, visibleCount]);

  // Actions
  const toggleOwned = useCallback(
    (id: string) => {
      setUserState((prev) => {
        const nextOwned = { ...prev.owned };
        const nextWish = { ...prev.wish };
        if (nextOwned[id]) {
          delete nextOwned[id];
        } else {
          nextOwned[id] = true;
          delete nextWish[id];
        }
        const next = { ...prev, owned: nextOwned, wish: nextWish };
        syncSingleDoll(id, next);
        return next;
      });
    },
    [syncSingleDoll],
  );

  const toggleWish = useCallback(
    (id: string) => {
      setUserState((prev) => {
        const nextWish = { ...prev.wish };
        if (nextWish[id]) delete nextWish[id];
        else nextWish[id] = true;
        const next = { ...prev, wish: nextWish };
        syncSingleDoll(id, next);
        return next;
      });
    },
    [syncSingleDoll],
  );

  const toggleFav = useCallback(
    (id: string) => {
      setUserState((prev) => {
        const nextFav = { ...prev.fav };
        if (nextFav[id]) delete nextFav[id];
        else nextFav[id] = true;
        const next = { ...prev, fav: nextFav };
        syncSingleDoll(id, next);
        return next;
      });
    },
    [syncSingleDoll],
  );

  const toggleCustomGoalDoll = useCallback(
    (dollId: string) => {
      setUserState((prev) => {
        const goals = prev.goals.map((g) => {
          if (g.id !== prev.activeGoalId || g.type !== "custom") return g;
          const exists = g.dollIds.includes(dollId);
          return {
            ...g,
            dollIds: exists
              ? g.dollIds.filter((x) => x !== dollId)
              : [...g.dollIds, dollId],
          };
        });
        syncGoals(goals, prev.activeGoalId);
        return { ...prev, goals };
      });
    },
    [syncGoals],
  );

  const toggleCompare = useCallback(
    (id: string) => {
      setCompareIds((prev) => {
        if (prev.includes(id)) {
          const next = prev.filter((x) => x !== id);
          if (next.length < 2) setCompareOpen(false);
          return next;
        }
        if (prev.length >= 4) {
          showToast("Máximo 4 muñecas a la vez en el comparador");
          return prev;
        }
        setComparePhotoIndex((idxMap) => ({ ...idxMap, [id]: 0 }));
        return [...prev, id];
      });
    },
    [showToast],
  );

  const changeNote = useCallback(
    (id: string, value: string) => {
      setUserState((prev) => {
        const nextNotes = { ...prev.notes };
        if (value.trim()) nextNotes[id] = value;
        else delete nextNotes[id];
        const next = { ...prev, notes: nextNotes };

        if (user) {
          const prevTimer = noteTimersRef.current.get(id);
          if (prevTimer) window.clearTimeout(prevTimer);
          const timer = window.setTimeout(() => {
            syncSingleDoll(id, userStateRef.current);
          }, 600);
          noteTimersRef.current.set(id, timer);
        }
        return next;
      });
    },
    [user, syncSingleDoll],
  );

  const handleUploadPhotosToDoll = useCallback(
    async (
      dollId: string,
      files: FileList | File[],
      options?: { caption?: string; markOwned?: boolean; setAsCover?: boolean },
    ): Promise<number> => {
      const imageFiles = Array.from(files).filter((f) =>
        f.type.startsWith("image/"),
      );
      if (!imageFiles.length) {
        showToast("Selecciona archivos de imagen válidos");
        return 0;
      }

      const processed: UserPhotoRecord[] = [];
      for (const file of imageFiles) {
        try {
          const rec = await processUploadedPhoto(
            file,
            dollId,
            options?.caption || "",
          );
          processed.push(rec);
        } catch {
          // Skip invalid files
        }
      }

      if (!processed.length) {
        showToast("No se pudieron procesar las imágenes seleccionadas");
        return 0;
      }

      let savedRecords = processed;
      const supabase = user ? getSupabaseBrowserClient() : null;
      if (user && supabase) {
        setSyncState("syncing");
        const uploaded: UserPhotoRecord[] = [];
        for (const rec of processed) {
          if (prismaConfigured) {
            const stored = await uploadPhotoBlobToStorage(
              supabase,
              user.id,
              rec,
            );
            if (stored) {
              const dbRes = await registerUserPhotoAction({
                id: rec.id,
                dollId: rec.dollId,
                name: rec.name,
                caption: rec.caption,
                storagePath: stored.storagePath,
                width: rec.width,
                height: rec.height,
              });
              if (dbRes.ok) {
                uploaded.push({
                  ...rec,
                  storagePath: stored.storagePath,
                  dataUrl: stored.signedUrl,
                  thumbUrl: stored.signedUrl,
                });
                continue;
              }
            }
          }
          const cloudRec = await uploadUserPhotoToCloud(supabase, user.id, rec);
          uploaded.push(cloudRec || rec);
        }
        savedRecords = uploaded;
        setSyncState("synced");
      } else {
        await saveUserPhotosBulk(processed);
      }

      setUserPhotos((prev) => [...prev, ...savedRecords]);

      if (options?.markOwned || options?.setAsCover) {
        setUserState((prev) => {
          const nextOwned = { ...prev.owned };
          const nextWish = { ...prev.wish };
          const nextCovers = { ...prev.customCovers };
          if (options.markOwned) {
            nextOwned[dollId] = true;
            delete nextWish[dollId];
          }
          if (options.setAsCover && savedRecords[0]) {
            nextCovers[dollId] = savedRecords[0].id;
          }
          const next = {
            ...prev,
            owned: nextOwned,
            wish: nextWish,
            customCovers: nextCovers,
          };
          syncSingleDoll(dollId, next);
          return next;
        });
      }

      showToast(
        `${savedRecords.length} ${
          savedRecords.length === 1 ? "foto guardada" : "fotos guardadas"
        }${user ? " en la nube ☁️" : " ✓"}`,
      );
      return savedRecords.length;
    },
    [user, showToast, syncSingleDoll],
  );

  const handleCreateCustomDoll = useCallback(
    async (payload: {
      title: string;
      character: string;
      line: string;
      note: string;
      files: File[];
    }): Promise<string | null> => {
      const dollId = `custom-doll-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      const processed: UserPhotoRecord[] = [];
      for (const file of payload.files) {
        try {
          const rec = await processUploadedPhoto(file, dollId, "");
          processed.push(rec);
        } catch {
          // Skip invalid files
        }
      }
      if (!processed.length) {
        showToast("No se pudieron leer las imágenes seleccionadas");
        return null;
      }

      const record: CustomDollRecord = {
        id: dollId,
        title: payload.title,
        character: payload.character,
        line: payload.line,
        type: "Mi Muñeca",
        createdAt: new Date().toISOString(),
      };

      let savedPhotos = processed;
      const supabase = user ? getSupabaseBrowserClient() : null;
      if (user && supabase) {
        setSyncState("syncing");
        const createdViaPrisma = prismaConfigured
          ? (await upsertCustomDollAction(record)).ok
          : false;
        if (!createdViaPrisma) {
          await upsertCustomDollInCloud(supabase, user.id, record);
        }
        const uploaded: UserPhotoRecord[] = [];
        for (const rec of processed) {
          if (prismaConfigured) {
            const stored = await uploadPhotoBlobToStorage(
              supabase,
              user.id,
              rec,
            );
            if (stored) {
              const dbRes = await registerUserPhotoAction({
                id: rec.id,
                dollId: rec.dollId,
                name: rec.name,
                caption: rec.caption,
                storagePath: stored.storagePath,
                width: rec.width,
                height: rec.height,
              });
              if (dbRes.ok) {
                uploaded.push({
                  ...rec,
                  storagePath: stored.storagePath,
                  dataUrl: stored.signedUrl,
                  thumbUrl: stored.signedUrl,
                });
                continue;
              }
            }
          }
          const cloudRec = await uploadUserPhotoToCloud(supabase, user.id, rec);
          uploaded.push(cloudRec || rec);
        }
        savedPhotos = uploaded;
        setSyncState("synced");
      } else {
        await saveUserPhotosBulk(processed);
      }

      setUserPhotos((prev) => [...prev, ...savedPhotos]);

      setUserState((prev) => {
        const nextNotes = { ...prev.notes };
        if (payload.note) nextNotes[dollId] = payload.note;
        const next = {
          ...prev,
          owned: { ...prev.owned, [dollId]: true },
          notes: nextNotes,
          customDolls: [...prev.customDolls, record],
        };
        syncSingleDoll(dollId, next);
        return next;
      });

      showToast(`"${payload.title}" añadida a tu galería ✓`);
      return dollId;
    },
    [user, showToast, syncSingleDoll],
  );

  const handleDeleteUserPhoto = useCallback(
    (photoId: string) => {
      const target = userPhotos.find((p) => p.id === photoId);
      const supabase = user ? getSupabaseBrowserClient() : null;
      if (user && supabase) {
        setSyncState("syncing");
        void (async () => {
          if (prismaConfigured) {
            const res = await deleteUserPhotoAction(
              photoId,
              target?.storagePath,
            );
            if (res.ok) {
              setSyncState("synced");
              return;
            }
          }
          await deleteUserPhotoFromCloud(
            supabase,
            user.id,
            photoId,
            target?.storagePath,
          );
          setSyncState("synced");
        })();
      } else {
        void deleteUserPhoto(photoId);
      }

      setUserPhotos((prev) => prev.filter((p) => p.id !== photoId));
      setUserState((prev) => {
        const nextCovers = { ...prev.customCovers };
        const affectedDolls: string[] = [];
        for (const [dId, cId] of Object.entries(nextCovers)) {
          if (cId === photoId) {
            delete nextCovers[dId];
            affectedDolls.push(dId);
          }
        }
        const next = { ...prev, customCovers: nextCovers };
        for (const dId of affectedDolls) syncSingleDoll(dId, next);
        return next;
      });
      showToast("Foto eliminada");
    },
    [user, userPhotos, showToast, syncSingleDoll],
  );

  const handleUpdateUserPhotoCaption = useCallback(
    (photoId: string, caption: string) => {
      setUserPhotos((prev) =>
        prev.map((p) => {
          if (p.id !== photoId) return p;
          const updated = { ...p, caption };
          if (!user) {
            void saveUserPhoto(updated);
          } else {
            const supabase = getSupabaseBrowserClient();
            if (supabase) {
              const prevTimer = captionTimersRef.current.get(photoId);
              if (prevTimer) window.clearTimeout(prevTimer);
              const timer = window.setTimeout(() => {
                setSyncState("syncing");
                void (async () => {
                  if (prismaConfigured) {
                    const res = await updatePhotoCaptionAction(
                      photoId,
                      caption,
                    );
                    if (res.ok) {
                      setSyncState("synced");
                      return;
                    }
                  }
                  await updateUserPhotoCaptionInCloud(
                    supabase,
                    user.id,
                    photoId,
                    caption,
                  );
                  setSyncState("synced");
                })();
              }, 600);
              captionTimersRef.current.set(photoId, timer);
            }
          }
          return updated;
        }),
      );
    },
    [user],
  );

  const handleSetCustomCover = useCallback(
    (dollId: string, photoId: string | null) => {
      setUserState((prev) => {
        const nextCovers = { ...prev.customCovers };
        if (photoId) nextCovers[dollId] = photoId;
        else delete nextCovers[dollId];
        const next = { ...prev, customCovers: nextCovers };
        syncSingleDoll(dollId, next);
        return next;
      });
      showToast(
        photoId
          ? "Tu foto ahora es la portada en la galería ✓"
          : "Portada oficial restaurada",
      );
    },
    [showToast, syncSingleDoll],
  );

  const handleDeleteCustomDoll = useCallback(
    (dollId: string) => {
      const photosToRemove = userPhotos.filter((p) => p.dollId === dollId);
      const supabase = user ? getSupabaseBrowserClient() : null;
      if (user && supabase) {
        setSyncState("syncing");
        void (async () => {
          for (const p of photosToRemove) {
            if (prismaConfigured) {
              const r = await deleteUserPhotoAction(p.id, p.storagePath);
              if (r.ok) continue;
            }
            await deleteUserPhotoFromCloud(
              supabase,
              user.id,
              p.id,
              p.storagePath,
            );
          }
          const deletedViaPrisma = prismaConfigured
            ? (await deleteCustomDollAction(dollId)).ok
            : false;
          if (!deletedViaPrisma) {
            await deleteCustomDollFromCloud(supabase, user.id, dollId);
          }
          setSyncState("synced");
        })();
      } else {
        for (const p of photosToRemove) {
          void deleteUserPhoto(p.id);
        }
      }

      setUserPhotos((prev) => prev.filter((p) => p.dollId !== dollId));
      setUserState((prev) => {
        const nextOwned = { ...prev.owned };
        const nextWish = { ...prev.wish };
        const nextFav = { ...prev.fav };
        const nextNotes = { ...prev.notes };
        const nextCovers = { ...prev.customCovers };
        delete nextOwned[dollId];
        delete nextWish[dollId];
        delete nextFav[dollId];
        delete nextNotes[dollId];
        delete nextCovers[dollId];
        return {
          ...prev,
          owned: nextOwned,
          wish: nextWish,
          fav: nextFav,
          notes: nextNotes,
          customCovers: nextCovers,
          customDolls: prev.customDolls.filter((d) => d.id !== dollId),
        };
      });
      setCompareIds((prev) => prev.filter((id) => id !== dollId));
      showToast("Muñeca propia eliminada");
    },
    [user, userPhotos, showToast],
  );

  const handleOpenDoll = useCallback((id: string, photoIdx = 0) => {
    setActiveDoll({ id, photoIdx });
  }, []);

  const handleOpenDollByUserPhoto = useCallback(
    (dollId: string, photoId: string) => {
      const item = itemById.get(dollId);
      if (!item) return;
      const idx = item.images.findIndex((img) => img.userPhotoId === photoId);
      setActiveDoll({ id: dollId, photoIdx: idx >= 0 ? idx : 0 });
    },
    [itemById],
  );

  const handleStepDoll = useCallback(
    (delta: number) => {
      if (!activeDoll || !filteredItems.length) return;
      const idx = filteredItems.findIndex((i) => i.id === activeDoll.id);
      const nextIdx =
        idx === -1
          ? 0
          : (idx + delta + filteredItems.length) % filteredItems.length;
      setActiveDoll({ id: filteredItems[nextIdx].id, photoIdx: 0 });
    },
    [activeDoll, filteredItems],
  );

  const handleUpdateGoal = useCallback(
    (updated: CollectionGoal) => {
      setUserState((prev) => {
        const goals = prev.goals.map((g) =>
          g.id === updated.id ? updated : g,
        );
        syncGoals(goals, prev.activeGoalId);
        return { ...prev, goals };
      });
    },
    [syncGoals],
  );

  const handleCreateGoal = useCallback(
    (created: CollectionGoal) => {
      setUserState((prev) => {
        const goals = [...prev.goals, created];
        syncGoals(goals, created.id);
        return { ...prev, goals, activeGoalId: created.id };
      });
      showToast(`Objetivo "${created.name}" creado ✓`);
    },
    [showToast, syncGoals],
  );

  const handleDeleteGoal = useCallback(
    (goalId: string) => {
      setUserState((prev) => {
        if (prev.goals.length <= 1) return prev;
        const remaining = prev.goals.filter((g) => g.id !== goalId);
        const nextActive =
          prev.activeGoalId === goalId ? remaining[0].id : prev.activeGoalId;
        syncGoals(remaining, nextActive);
        return { ...prev, goals: remaining, activeGoalId: nextActive };
      });
      showToast("Objetivo eliminado");
    },
    [showToast, syncGoals],
  );

  const handleSelectGoal = useCallback(
    (goalId: string) => {
      setUserState((prev) => {
        syncGoals(prev.goals, goalId);
        return { ...prev, activeGoalId: goalId };
      });
    },
    [syncGoals],
  );

  const handleSavePreferences = useCallback(
    async (nextPrefs: UserPreferences) => {
      setSavingPrefs(true);
      try {
        applyPreferencesToView(nextPrefs);
        saveLocalPreferences(nextPrefs);
        if (user) {
          setSyncState("syncing");
          let ok = false;
          if (prismaConfigured) {
            const res = await savePreferencesAction(nextPrefs);
            ok = res.ok;
          }
          if (!ok) {
            const supabase = getSupabaseBrowserClient();
            if (supabase) {
              ok = await saveUserProfile(supabase, user.id, nextPrefs);
            }
          }
          setSyncState("synced");
          showToast(
            ok
              ? "Preferencias guardadas en PostgreSQL (Prisma 8) ☁️"
              : "Preferencias guardadas localmente",
          );
          return;
        }
        showToast("Preferencias guardadas ✓");
      } finally {
        setSavingPrefs(false);
      }
    },
    [user, prismaConfigured, applyPreferencesToView, showToast],
  );

  const handleForceSyncToCloud = useCallback(async () => {
    if (!user) return;
    setSyncState("syncing");
    try {
      const ok = prismaConfigured
        ? (await pushFullStateAction(userStateRef.current)).ok
        : false;
      if (!ok) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          await pushFullStateToCloud(supabase, user.id, userStateRef.current);
        }
      }
      setSyncState("synced");
      showToast("Colección sincronizada con PostgreSQL ☁️");
    } catch {
      setSyncState("local");
      showToast("Error al sincronizar con Supabase");
    }
  }, [user, prismaConfigured, showToast]);

  const handleSignOut = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    setSyncState("local");
    showToast("Sesión cerrada");
  }, [showToast]);

  const handleExport = () => {
    const bundle = {
      ...userState,
      preferences,
      userPhotos: userPhotos.filter((p) => p.dataUrl.startsWith("data:")),
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mi_coleccion_munecas_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    showToast("Respaldo exportado en JSON ✓");
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = JSON.parse(String(reader.result)) as Record<
          string,
          unknown
        >;
        const parsed = parseUserState(
          raw,
          catalog.coreCharacters,
          catalog.brands,
        );
        setUserState(parsed);

        if (user) {
          setSyncState("syncing");
          const ok = prismaConfigured
            ? (await pushFullStateAction(parsed)).ok
            : false;
          if (!ok) {
            const supabase = getSupabaseBrowserClient();
            if (supabase) {
              await pushFullStateToCloud(supabase, user.id, parsed);
            }
          }
          setSyncState("synced");
        }

        if (Array.isArray(raw.userPhotos) && !user) {
          const importedPhotos = sanitizeImportedPhotos(raw.userPhotos);
          await replaceAllUserPhotos(importedPhotos);
          setUserPhotos(importedPhotos);
          showToast(
            `Respaldo importado con ${importedPhotos.length} fotos propias ✓`,
          );
        } else {
          showToast(
            user
              ? "Respaldo importado y guardado en PostgreSQL ☁️"
              : "Respaldo importado correctamente ✓",
          );
        }
      } catch {
        showToast("Archivo JSON no válido");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  };

  const isAdmin = Boolean(user?.isAdmin) || !supabaseConfigured;

  const handleOpenAdminForDoll = useCallback((dollId: string | null) => {
    setAdminTargetDollId(dollId);
    setAdminModalOpen(true);
  }, []);

  const handleSaveOverride = useCallback(
    async (record: CatalogOverrideRecord): Promise<boolean> => {
      if (!supabaseConfigured) {
        setOverrides((prev) => {
          const next = {
            ...prev,
            [record.dollId]: {
              ...record,
              updatedAt: new Date().toISOString(),
            },
          };
          saveLocalOverrides(next);
          return next;
        });
        showToast("Cambios guardados localmente (Modo Admin) ✓");
        return true;
      }

      const res = await saveCatalogOverrideAction(record);
      if (!res.ok) {
        showToast(
          res.reason === "forbidden"
            ? "Solo administradores pueden editar el catálogo"
            : `Error al guardar: ${res.message || res.reason}`,
        );
        return false;
      }

      setOverrides((prev) => ({
        ...prev,
        [res.data.dollId]: res.data,
      }));
      showToast("Cambios del catálogo guardados en PostgreSQL ☁️");
      return true;
    },
    [supabaseConfigured, showToast],
  );

  const handleDeleteOverride = useCallback(
    async (dollId: string): Promise<boolean> => {
      if (!supabaseConfigured) {
        setOverrides((prev) => {
          const next = { ...prev };
          delete next[dollId];
          saveLocalOverrides(next);
          return next;
        });
        showToast("Ficha restaurada a su estado original ✓");
        return true;
      }

      const res = await deleteCatalogOverrideAction(dollId);
      if (!res.ok) {
        showToast(
          res.reason === "forbidden"
            ? "Solo administradores pueden editar el catálogo"
            : `Error al restaurar: ${res.message || res.reason}`,
        );
        return false;
      }

      setOverrides((prev) => {
        const next = { ...prev };
        delete next[dollId];
        return next;
      });
      showToast("Ficha restaurada en PostgreSQL ✓");
      return true;
    },
    [supabaseConfigured, showToast],
  );

  const handleMergeDolls = useCallback(
    async (
      targetDollId: string,
      entries: {
        childDollId: string;
        mode: "images" | "variant";
        variantLabel?: string;
      }[],
    ): Promise<boolean> => {
      if (!entries.length) return false;
      if (!supabaseConfigured) {
        setOverrides((prev) => {
          const next = { ...prev };
          const now = new Date().toISOString();
          for (const e of entries) {
            const cur = next[e.childDollId];
            next[e.childDollId] = {
              dollId: e.childDollId,
              title: cur?.title ?? null,
              brand: cur?.brand ?? null,
              character: cur?.character ?? null,
              line: cur?.line ?? null,
              type: cur?.type ?? null,
              year: cur?.year ?? null,
              generation: cur?.generation ?? null,
              source: cur?.source ?? null,
              badges: cur?.badges ?? null,
              hidden: false,
              mergedIntoId: targetDollId,
              mergeMode: e.mode,
              variantLabel: e.variantLabel?.trim() || cur?.variantLabel || null,
              coverOverride: cur?.coverOverride ?? null,
              extraImages: cur?.extraImages || [],
              hiddenImageSrcs: cur?.hiddenImageSrcs || [],
              customVariants: cur?.customVariants || [],
              adminNotes: cur?.adminNotes || "",
              updatedAt: now,
            };
          }
          saveLocalOverrides(next);
          return next;
        });
        showToast(
          `${entries.length} ${entries.length === 1 ? "ficha agrupada" : "fichas agrupadas"} ✓`,
        );
        return true;
      }

      const res = await mergeDollsAction({ targetDollId, entries });
      if (!res.ok) {
        showToast(
          res.reason === "forbidden"
            ? "Solo administradores pueden agrupar fichas"
            : `Error al agrupar: ${res.message || res.reason}`,
        );
        return false;
      }

      const fresh = await loadCatalogOverridesAction();
      setOverrides(fresh);
      showToast(
        `${entries.length} ${entries.length === 1 ? "ficha agrupada" : "fichas agrupadas"} en PostgreSQL ☁️`,
      );
      return true;
    },
    [supabaseConfigured, showToast],
  );

  const resetFilters = () => {
    setFilters((prev) => ({
      ...prev,
      query: "",
      brand: "all",
      provider: "all",
      generation: "all",
      year: "all",
      character: "all",
      line: "all",
      status: "all",
    }));
  };

  const hasActiveFilters = Boolean(
    filters.query.trim() ||
      filters.brand !== "all" ||
      filters.provider !== "all" ||
      filters.generation !== "all" ||
      filters.year !== "all" ||
      filters.character !== "all" ||
      filters.line !== "all" ||
      filters.status !== "all",
  );

  const activeDrawerFilterCount = [
    filters.character !== "all",
    filters.line !== "all",
    filters.provider !== "all",
    filters.status !== "all",
    filters.generation !== "all",
    filters.year !== "all",
  ].filter(Boolean).length;

  const totalFilteredPhotos = useMemo(
    () => filteredItems.reduce((acc, i) => acc + i.count, 0),
    [filteredItems],
  );

  const showGoalBadgesOnCards = activeGoal.type !== "all";
  const isCustomGoal = activeGoal.type === "custom";
  const activeDollItem = activeDoll
    ? itemById.get(activeDoll.id) || null
    : null;
  const compareItems = useMemo(
    () =>
      compareIds
        .map((id) => itemById.get(id))
        .filter((x): x is DollItem => Boolean(x)),
    [compareIds, itemById],
  );

  const greetingName =
    preferences.displayName.trim() || (user ? user.email.split("@")[0] : "");

  return (
    <div
      className="app-shell"
      data-theme={preferences.themeAccent}
      style={{ "--card-min": `${cardMin}px` } as React.CSSProperties}
    >
      {/* HERO */}
      <header className="hero">
        <div className="hero-top">
          <div className="brand-wrap">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="eyebrow">
                {catalog.eyebrow ||
                  "✦ REGISTRO DE COLECCIONES · NEXT.JS + SUPABASE"}
              </span>
              <span className={`sync-pill sync-${syncState}`}>
                {syncState === "synced" ? (
                  <>
                    <Cloud size={12} /> Sincronizado
                  </>
                ) : syncState === "syncing" ? (
                  <>
                    <Cloud size={12} /> Guardando...
                  </>
                ) : (
                  <>
                    <CloudOff size={12} /> Modo local
                  </>
                )}
              </span>
            </div>
            <h1>{catalog.title}</h1>
            <p className="hero-sub">
              {greetingName ? `Hola, ${greetingName} · ` : ""}
              {catalogLoading
                ? "Cargando catálogo de Bratz y Monster High..."
                : `${items.length} productos y ${totalImagesAll} URLs de imágenes originales${
                    catalog.generatedAt ? ` · Actualizado ${catalog.generatedAt}` : ""
                  }`}
            </p>
          </div>

          <div className="hero-actions">
            {isAdmin && (
              <button
                type="button"
                className="btn btn-admin"
                title="Panel Admin: editar, agrupar, variantes y proveedores"
                onClick={() => handleOpenAdminForDoll(null)}
              >
                <Shield size={15} /> Admin
                {Object.keys(overrides).length > 0
                  ? ` (${Object.keys(overrides).length})`
                  : ""}
              </button>
            )}
            {user ? (
              <button
                type="button"
                className="btn btn-account"
                onClick={() => setPrefsModalOpen(true)}
                title={`Cuenta: ${user.email}`}
              >
                <User size={15} />
                <span>{greetingName || "Mi cuenta"}</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-account"
                onClick={() => setAuthModalOpen(true)}
              >
                <LogIn size={15} /> Iniciar sesión
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              title="Preferencias de usuario y tema"
              onClick={() => setPrefsModalOpen(true)}
            >
              <Settings size={15} /> Preferencias
            </button>
            <button
              type="button"
              className="btn btn-pink"
              onClick={() => setUploadModalOpen(true)}
            >
              <Camera size={15} /> Subir mis fotos
              {userPhotos.length > 0 ? ` (${userPhotos.length})` : ""}
            </button>
            <button
              type="button"
              className="btn btn-cyan"
              onClick={() => setGoalModalOpen(true)}
            >
              <Target size={15} /> Objetivo
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              title="Abrir una muñeca al azar"
              onClick={() => {
                const pool = filteredItems.length ? filteredItems : items;
                if (!pool.length) return;
                const pick = pool[Math.floor(Math.random() * pool.length)];
                handleOpenDoll(pick.id, 0);
              }}
            >
              <Shuffle size={15} /> Sorpréndeme
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              title="Exportar tu checklist, notas y objetivos en JSON"
              onClick={handleExport}
            >
              <Download size={15} /> Exportar
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              title="Importar respaldo JSON"
              onClick={() => importRef.current?.click()}
            >
              <Upload size={15} /> Importar
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json"
              hidden
              onChange={handleImportFile}
            />
          </div>
        </div>

        {/* STATS + ACTIVE GOAL TRACKER */}
        <div className="stats-grid">
          <div className="stat-card">
            <span className="stat-val">{items.length}</span>
            <span className="stat-label">Muñecas / Productos</span>
          </div>
          <div className="stat-card">
            <span className="stat-val">
              {totalImagesAll}
              {userPhotos.length > 0 && (
                <span className="stat-sub"> +{userPhotos.length} 📷</span>
              )}
            </span>
            <span className="stat-label">Fotos en galería</span>
          </div>
          <div className="stat-card">
            <span className="stat-val">
              {globalOwnedCount}
              <span className="stat-sub"> / {globalWishCount} ♡</span>
            </span>
            <span className="stat-label">Conseguidas / Wishlist</span>
          </div>

          <div className="stat-card goal-hero-card">
            <div className="goal-hero-top">
              <div className="goal-hero-title">
                <Target size={15} className="goal-hero-icon" />
                <select
                  className="goal-inline-select"
                  aria-label="Cambiar objetivo activo"
                  value={activeGoal.id}
                  onChange={(e) => handleSelectGoal(e.target.value)}
                >
                  {userState.goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      Objetivo: {g.name}
                    </option>
                  ))}
                </select>
                <span className="goal-type-pill">
                  {getGoalTypeLabel(activeGoal.type)}
                </span>
              </div>
              <div className="goal-hero-right">
                <strong className="goal-pct-badge">
                  {goalProgress.percent}%
                </strong>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => setGoalModalOpen(true)}
                >
                  <SlidersHorizontal size={12} /> Configurar
                </button>
              </div>
            </div>

            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${goalProgress.percent}%` }}
              />
            </div>

            <div className="goal-hero-foot">
              <span>
                <strong>
                  {goalProgress.ownedCount} / {goalProgress.total}
                </strong>{" "}
                conseguidas ·{" "}
                {goalProgress.missingCount > 0
                  ? `faltan ${goalProgress.missingCount}`
                  : goalProgress.total > 0
                    ? "¡Completado! ✦"
                    : "sin muñecas seleccionadas"}
              </span>
              <div className="goal-hero-quick">
                <button
                  type="button"
                  className={`mini-btn ${
                    filters.status === "goal-all" ? "active" : ""
                  }`}
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      status: prev.status === "goal-all" ? "all" : "goal-all",
                    }))
                  }
                >
                  Solo objetivo
                </button>
                <button
                  type="button"
                  className={`mini-btn ${
                    filters.status === "goal-missing" ? "active" : ""
                  }`}
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      status:
                        prev.status === "goal-missing" ? "all" : "goal-missing",
                    }))
                  }
                >
                  Solo faltantes ({goalProgress.missingCount})
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* TOOLBAR */}
      <section className="toolbar" aria-label="Filtros y controles">
        {hasMultiBrand && (
          <div className="brand-switcher" role="tablist" aria-label="Franquicia">
            <button
              type="button"
              className={`brand-tab ${filters.brand === "all" ? "active" : ""}`}
              style={{ "--brand-color": "#ff4db8" } as React.CSSProperties}
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  brand: "all",
                  provider: "all",
                  generation: "all",
                  year: "all",
                  character: "all",
                  line: "all",
                }))
              }
            >
              ✦ Todas las colecciones{" "}
              <span className="chip-count">{items.length}</span>
            </button>
            {availableBrands.map((b) => (
              <button
                key={b}
                type="button"
                className={`brand-tab ${filters.brand === b ? "active" : ""}`}
                style={
                  { "--brand-color": getBrandColor(b) } as React.CSSProperties
                }
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    brand: prev.brand === b ? "all" : b,
                    provider: "all",
                    generation: "all",
                    year: "all",
                    character: "all",
                    line: "all",
                  }))
                }
              >
                <span className="chip-dot" />
                {b}{" "}
                <span className="chip-count">{brandCounts.get(b) || 0}</span>
              </button>
            ))}
          </div>
        )}

        <div className="toolbar-row">
          <div className="mobile-search-bar">
            <div className="search-box">
              <Search size={15} className="search-icon" />
              <input
                ref={searchRef}
                type="search"
                value={filters.query}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, query: e.target.value }))
                }
                placeholder="Buscar muñeca, personaje, línea, año..."
                autoComplete="off"
              />
              {filters.query && (
                <button
                  type="button"
                  className="search-clear visible"
                  aria-label="Limpiar búsqueda"
                  onClick={() => {
                    setFilters((prev) => ({ ...prev, query: "" }));
                    searchRef.current?.focus();
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <button
              type="button"
              className={`mobile-filter-toggle ${
                mobileFiltersOpen || activeDrawerFilterCount > 0 ? "active" : ""
              }`}
              aria-expanded={mobileFiltersOpen}
              onClick={() => setMobileFiltersOpen((v) => !v)}
            >
              <Filter size={15} />
              <span>Filtros</span>
              {activeDrawerFilterCount > 0 && (
                <span className="mobile-filter-badge">
                  {activeDrawerFilterCount}
                </span>
              )}
            </button>
          </div>

          <div
            className={`toolbar-filters-panel ${
              mobileFiltersOpen ? "open" : ""
            }`}
          >
            <select
              className="ctrl"
              aria-label="Filtrar por personaje"
              value={filters.character}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, character: e.target.value }))
              }
            >
              <option value="all">
                Todos los personajes ({charCounts.size})
              </option>
              {sortedChars.map((c) => (
                <option key={c} value={c}>
                  {c} ({charCounts.get(c)})
                </option>
              ))}
            </select>

            <select
              className="ctrl"
              aria-label="Filtrar por línea"
              value={filters.line}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, line: e.target.value }))
              }
            >
              <option value="all">Todas las líneas ({lineCounts.size})</option>
              {sortedLines.map((l) => (
                <option key={l} value={l}>
                  {l} ({lineCounts.get(l)})
                </option>
              ))}
            </select>

            {sortedProviders.length > 0 && (
              <select
                className="ctrl"
                aria-label="Filtrar por proveedor de imágenes"
                value={filters.provider}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, provider: e.target.value }))
                }
              >
                <option value="all">
                  Todos los proveedores ({providerCounts.size})
                </option>
                {sortedProviders.map((p) => (
                  <option key={p} value={p}>
                    {p} ({providerCounts.get(p)})
                  </option>
                ))}
              </select>
            )}

            <select
              className="ctrl"
              aria-label="Filtrar por estado"
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: e.target.value as StatusFilter,
                }))
              }
            >
              <option value="all">Estado: Todas</option>
              <option value="goal-all">
                ◎ En mi objetivo ({goalProgress.total})
              </option>
              <option value="goal-missing">
                ◎ Faltan del objetivo ({goalProgress.missingCount})
              </option>
              <option value="goal-owned">
                ✓ Conseguidas del objetivo ({goalProgress.ownedCount})
              </option>
              <option value="with-photos">
                📷 Con mis fotos ({dollsWithUserPhotosCount})
              </option>
              <option value="owned">
                ✓ En mi colección ({globalOwnedCount})
              </option>
              <option value="wish">♡ En mi Wishlist ({globalWishCount})</option>
              <option value="fav">★ Favoritas</option>
              <option value="missing">○ Me faltan (global)</option>
              <option value="collector">
                ✦ Solo Collector ({collectorCount})
              </option>
            </select>

            {sortedGens.length > 0 && (
              <select
                className="ctrl"
                aria-label="Filtrar por generación o era"
                value={filters.generation}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, generation: e.target.value }))
                }
              >
                <option value="all">Todas las eras ({genCounts.size})</option>
                {sortedGens.map((g) => (
                  <option key={g} value={g}>
                    {g} ({genCounts.get(g)})
                  </option>
                ))}
              </select>
            )}

            {sortedYears.length > 0 && (
              <select
                className="ctrl"
                aria-label="Filtrar por año"
                value={filters.year}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, year: e.target.value }))
                }
              >
                <option value="all">Todos los años ({yearCounts.size})</option>
                {sortedYears.map((y) => (
                  <option key={y} value={y}>
                    {y} ({yearCounts.get(y)})
                  </option>
                ))}
              </select>
            )}

            <select
              className="ctrl"
              aria-label="Ordenar por"
              value={filters.sort}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  sort: e.target.value as SortMode,
                }))
              }
            >
              <option value="title-asc">Orden: A → Z</option>
              <option value="title-desc">Orden: Z → A</option>
              {sortedYears.length > 0 && (
                <option value="year-desc">Año: Más recientes</option>
              )}
              {sortedYears.length > 0 && (
                <option value="year-asc">Año: Más antiguos</option>
              )}
              <option value="photos-desc">Más fotos primero</option>
              <option value="character">Por Personaje</option>
              <option value="line">Por Línea</option>
            </select>

            <div className="segmented" role="tablist" aria-label="Modo de vista">
              {(
                [
                  ["grid", "Cuadrícula"],
                  ["character", "Personaje"],
                  ["line", "Línea"],
                  ...(sortedYears.length > 0
                    ? ([["year", "Año"]] as [ViewMode, string][])
                    : []),
                ] as [ViewMode, string][]
              ).map(([view, label]) => (
                <button
                  key={view}
                  type="button"
                  className={filters.view === view ? "active" : ""}
                  onClick={() => setFilters((prev) => ({ ...prev, view }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* QUICK CHIPS */}
        <div className="chips-row">
          <button
            type="button"
            className={`chip ${
              filters.character === "all" && filters.status === "all"
                ? "active"
                : ""
            }`}
            style={{ "--chip-accent": "#ff2593" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                character: "all",
                status: "all",
              }))
            }
          >
            <span className="chip-dot" />
            Todas <span className="chip-count">{brandScopedItems.length}</span>
          </button>

          {catalog.coreCharacters
            .filter((c) => charCounts.has(c))
            .map((c) => (
              <button
                key={c}
                type="button"
                className={`chip ${filters.character === c ? "active" : ""}`}
                style={
                  { "--chip-accent": getCharColor(c) } as React.CSSProperties
                }
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    character: prev.character === c ? "all" : c,
                  }))
                }
              >
                <span className="chip-dot" />
                {c} <span className="chip-count">{charCounts.get(c)}</span>
              </button>
            ))}

          <button
            type="button"
            className={`chip ${filters.status === "goal-all" ? "active" : ""}`}
            style={{ "--chip-accent": "#48d1ff" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                status: prev.status === "goal-all" ? "all" : "goal-all",
              }))
            }
          >
            <span className="chip-dot" />◎ Mi objetivo{" "}
            <span className="chip-count">
              {goalProgress.ownedCount}/{goalProgress.total}
            </span>
          </button>

          <button
            type="button"
            className={`chip ${filters.status === "owned" ? "active" : ""}`}
            style={{ "--chip-accent": "#38e8a8" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                status: prev.status === "owned" ? "all" : "owned",
              }))
            }
          >
            <span className="chip-dot" />✓ La tengo{" "}
            <span className="chip-count">{globalOwnedCount}</span>
          </button>

          <button
            type="button"
            className={`chip ${filters.status === "wish" ? "active" : ""}`}
            style={{ "--chip-accent": "#ff69c2" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                status: prev.status === "wish" ? "all" : "wish",
              }))
            }
          >
            <span className="chip-dot" />♡ Wishlist{" "}
            <span className="chip-count">{globalWishCount}</span>
          </button>

          <button
            type="button"
            className={`chip ${filters.status === "collector" ? "active" : ""}`}
            style={{ "--chip-accent": "#a855f7" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                status: prev.status === "collector" ? "all" : "collector",
              }))
            }
          >
            <span className="chip-dot" />✦ Collector{" "}
            <span className="chip-count">{collectorCount}</span>
          </button>
        </div>
      </section>

      {/* RESULTS META */}
      <div className="results-meta">
        <div>
          Mostrando <strong>{filteredItems.length}</strong> de {items.length}{" "}
          productos · <strong>{totalFilteredPhotos}</strong> fotos
          {isCustomGoal && (
            <span className="kbd-hint" style={{ marginLeft: 10 }}>
              · Pulsa ◎ en cualquier tarjeta para añadir o quitar de &quot;
              {activeGoal.name}&quot;
            </span>
          )}
        </div>
        <div className="density-wrap">
          {hasActiveFilters && (
            <button type="button" className="mini-btn" onClick={resetFilters}>
              Limpiar filtros
            </button>
          )}
          <span className="kbd-hint">Tamaño:</span>
          <div className="segmented">
            {[
              [185, "S"],
              [235, "M"],
              [310, "L"],
            ].map(([size, label]) => (
              <button
                key={String(size)}
                type="button"
                className={cardMin === size ? "active" : ""}
                onClick={() => setCardMin(Number(size))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* MAIN GALLERY */}
      <main>
        {catalogLoading ? (
          <div className="empty-state">
            <Sparkles size={34} color="#ff69c2" />
            <h3>Cargando registro de colecciones...</h3>
            <p>Preparando Bratz y Monster High con sus URLs originales.</p>
          </div>
        ) : catalogError ? (
          <div className="empty-state">
            <Sparkles size={34} color="#ff4f79" />
            <h3>No se pudo cargar el catálogo</h3>
            <p>{catalogError}</p>
          </div>
        ) : !filteredItems.length ? (
          <div className="empty-state">
            <Sparkles size={36} color="#ff69c2" />
            <h3>No hay muñecas que coincidan</h3>
            <p>
              Prueba quitando algún filtro, ajustando tu objetivo de colección o
              subiendo tus propias fotos.
            </p>
            <div
              style={{
                display: "flex",
                gap: 10,
                justifyContent: "center",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="btn btn-pink"
                onClick={resetFilters}
              >
                Mostrar toda la colección
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setUploadModalOpen(true)}
              >
                <Camera size={15} /> Subir mis fotos
              </button>
            </div>
          </div>
        ) : filters.view === "grid" ? (
          <div className="cards-grid">
            {visibleItems.map((item) => (
              <DollCard
                key={item.id}
                item={item}
                showBrand={hasMultiBrand}
                isAdmin={isAdmin}
                owned={Boolean(userState.owned[item.id])}
                wish={Boolean(userState.wish[item.id])}
                fav={Boolean(userState.fav[item.id])}
                comparing={compareIds.includes(item.id)}
                inActiveGoal={goalProgress.targetIds.has(item.id)}
                isCustomGoal={isCustomGoal}
                showGoalBadge={showGoalBadgesOnCards}
                userPhotoCount={photosByDollId.get(item.id)?.length || 0}
                note={(userState.notes[item.id] || "").trim()}
                onOpen={handleOpenDoll}
                onAdminEdit={handleOpenAdminForDoll}
                onToggleOwned={toggleOwned}
                onToggleWish={toggleWish}
                onToggleFav={toggleFav}
                onToggleCompare={toggleCompare}
                onToggleCustomGoal={toggleCustomGoalDoll}
              />
            ))}
          </div>
        ) : (
          groupedSections?.map(({ key, items: groupList, totalInGroup }) => {
            const ownedInGroup = groupList.filter(
              (i) => userState.owned[i.id],
            ).length;
            return (
              <section key={key} className="group-section">
                <div className="group-header">
                  <h2 className="group-title">
                    {filters.view === "character" ? (
                      <span
                        className="chip-dot"
                        style={
                          {
                            "--chip-accent": getCharColor(key),
                            width: 11,
                            height: 11,
                          } as React.CSSProperties
                        }
                      />
                    ) : (
                      "✦"
                    )}{" "}
                    {key} <span className="group-badge">{totalInGroup}</span>
                  </h2>
                  <span className="kbd-hint">
                    {ownedInGroup}/{totalInGroup} en colección
                  </span>
                </div>
                <div className="cards-grid">
                  {groupList.map((item) => (
                    <DollCard
                      key={item.id}
                      item={item}
                      showBrand={hasMultiBrand}
                      isAdmin={isAdmin}
                      owned={Boolean(userState.owned[item.id])}
                      wish={Boolean(userState.wish[item.id])}
                      fav={Boolean(userState.fav[item.id])}
                      comparing={compareIds.includes(item.id)}
                      inActiveGoal={goalProgress.targetIds.has(item.id)}
                      isCustomGoal={isCustomGoal}
                      showGoalBadge={showGoalBadgesOnCards}
                      userPhotoCount={photosByDollId.get(item.id)?.length || 0}
                      note={(userState.notes[item.id] || "").trim()}
                      onOpen={handleOpenDoll}
                      onAdminEdit={handleOpenAdminForDoll}
                      onToggleOwned={toggleOwned}
                      onToggleWish={toggleWish}
                      onToggleFav={toggleFav}
                      onToggleCompare={toggleCompare}
                      onToggleCustomGoal={toggleCustomGoalDoll}
                    />
                  ))}
                </div>
              </section>
            );
          })
        )}

        {hasMoreToRender && (
          <div ref={loadMoreRef} className="load-more-bar">
            <button
              type="button"
              className="btn btn-pink"
              onClick={() =>
                setVisibleCount((prev) =>
                  Math.min(filteredItems.length, prev + PAGE_SIZE * 2),
                )
              }
            >
              Cargar más ({filteredItems.length - visibleCount} restantes)
            </button>
          </div>
        )}
      </main>

      {/* COMPARE DOCK */}
      <div
        className={`compare-dock ${compareIds.length > 0 ? "visible" : ""}`}
        aria-live="polite"
      >
        <div className="compare-thumbs">
          {compareItems.map((item) => (
            <div
              key={item.id}
              className="compare-chip-img"
              title={`Quitar ${item.title}`}
              onClick={() => toggleCompare(item.id)}
            >
              <img src={item.cover} alt="" referrerPolicy="no-referrer" />
            </div>
          ))}
        </div>
        <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>
          {compareIds.length} {compareIds.length === 1 ? "muñeca" : "muñecas"}
        </span>
        <button
          type="button"
          className="btn btn-pink"
          onClick={() => {
            if (compareIds.length < 2) {
              showToast(
                "Selecciona al menos 2 muñecas (botón ⇄) para comparar",
              );
              return;
            }
            setCompareOpen(true);
          }}
        >
          <ArrowLeftRight size={14} /> Comparar
        </button>
        <button
          type="button"
          className="mini-btn"
          onClick={() => {
            setCompareIds([]);
            setCompareOpen(false);
          }}
        >
          Vaciar
        </button>
      </div>

      {/* MODALS */}
      <DetailModal
        item={activeDollItem}
        initialPhotoIndex={activeDoll?.photoIdx || 0}
        isAdmin={isAdmin}
        owned={Boolean(activeDollItem && userState.owned[activeDollItem.id])}
        wish={Boolean(activeDollItem && userState.wish[activeDollItem.id])}
        fav={Boolean(activeDollItem && userState.fav[activeDollItem.id])}
        comparing={Boolean(
          activeDollItem && compareIds.includes(activeDollItem.id),
        )}
        inActiveGoal={Boolean(
          activeDollItem && goalProgress.targetIds.has(activeDollItem.id),
        )}
        activeGoal={activeGoal}
        customCoverPhotoId={
          (activeDollItem && userState.customCovers[activeDollItem.id]) || null
        }
        defaultBackdrop={preferences.defaultBackdrop}
        note={(activeDollItem && userState.notes[activeDollItem.id]) || ""}
        onClose={() => setActiveDoll(null)}
        onAdminEdit={handleOpenAdminForDoll}
        onStepDoll={handleStepDoll}
        onToggleOwned={toggleOwned}
        onToggleWish={toggleWish}
        onToggleFav={toggleFav}
        onToggleCompare={toggleCompare}
        onToggleCustomGoal={toggleCustomGoalDoll}
        onChangeNote={changeNote}
        onUploadPhotos={handleUploadPhotosToDoll}
        onDeleteUserPhoto={handleDeleteUserPhoto}
        onUpdateUserPhotoCaption={handleUpdateUserPhotoCaption}
        onSetCustomCover={handleSetCustomCover}
        onDeleteCustomDoll={handleDeleteCustomDoll}
        onJumpCharacter={(character) => {
          setFilters((prev) => ({ ...prev, character, line: "all" }));
          setActiveDoll(null);
        }}
        onJumpLine={(line) => {
          setFilters((prev) => ({ ...prev, line, character: "all" }));
          setActiveDoll(null);
        }}
        onOpenGoalModal={() => setGoalModalOpen(true)}
        onCopyFolder={async (folder) => {
          try {
            await navigator.clipboard.writeText(folder);
            showToast("Ruta copiada al portapapeles ✓");
          } catch {
            showToast(folder);
          }
        }}
      />

      <UploadPhotosModal
        open={uploadModalOpen}
        items={items}
        userPhotos={userPhotos}
        allCharacters={allSortedChars}
        allLines={allSortedLines}
        onClose={() => setUploadModalOpen(false)}
        onUploadToDoll={handleUploadPhotosToDoll}
        onCreateCustomDoll={handleCreateCustomDoll}
        onDeletePhoto={handleDeleteUserPhoto}
        onOpenDollPhoto={handleOpenDollByUserPhoto}
      />

      <GoalModal
        open={goalModalOpen}
        items={items}
        goals={userState.goals}
        activeGoalId={activeGoal.id}
        owned={userState.owned}
        wish={userState.wish}
        allCharacters={allSortedChars}
        allLines={allSortedLines}
        coreCharacters={catalog.coreCharacters}
        brands={availableBrands}
        onClose={() => setGoalModalOpen(false)}
        onSelectGoal={handleSelectGoal}
        onUpdateGoal={handleUpdateGoal}
        onCreateGoal={handleCreateGoal}
        onDeleteGoal={handleDeleteGoal}
        onFilterByGoal={(mode) =>
          setFilters((prev) => ({ ...prev, status: mode }))
        }
        onOpenDoll={(dollId) => handleOpenDoll(dollId, 0)}
      />

      <CompareModal
        open={compareOpen}
        items={compareItems}
        photoIndices={comparePhotoIndex}
        onClose={() => setCompareOpen(false)}
        onRemove={toggleCompare}
        onStepPhoto={(id, delta) => {
          const item = itemById.get(id);
          if (!item) return;
          setComparePhotoIndex((prev) => ({
            ...prev,
            [id]:
              ((prev[id] || 0) + delta + item.images.length) %
              item.images.length,
          }));
        }}
        onOpenDoll={handleOpenDoll}
      />

      <AuthModal
        open={authModalOpen}
        supabaseConfigured={supabaseConfigured}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={showToast}
      />

      <PreferencesModal
        open={prefsModalOpen}
        user={user}
        preferences={preferences}
        availableBrands={availableBrands}
        saving={savingPrefs}
        onClose={() => setPrefsModalOpen(false)}
        onSave={handleSavePreferences}
        onSyncLocalToCloud={handleForceSyncToCloud}
        onSignOut={handleSignOut}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      {isAdmin && (
        <AdminModal
          open={adminModalOpen}
          initialDollId={adminTargetDollId}
          baseItems={catalog.items}
          overrides={overrides}
          isLocalOnly={!supabaseConfigured}
          onClose={() => setAdminModalOpen(false)}
          onSaveOverride={handleSaveOverride}
          onDeleteOverride={handleDeleteOverride}
          onMergeDolls={handleMergeDolls}
        />
      )}

      <div className={`toast ${toastVisible ? "show" : ""}`}>{toastMsg}</div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="mobile-bottom-nav" aria-label="Navegación rápida móvil">
        <button
          type="button"
          className="mob-nav-btn"
          onClick={() => {
            setMobileFiltersOpen(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <Compass size={19} />
          <span>Explorar</span>
        </button>

        <button
          type="button"
          className={`mob-nav-btn ${
            mobileFiltersOpen || activeDrawerFilterCount > 0 ? "active" : ""
          }`}
          onClick={() => {
            setMobileFiltersOpen((v) => !v);
            window.scrollTo({ top: 140, behavior: "smooth" });
          }}
        >
          <span className="mob-nav-icon-wrap">
            <Filter size={19} />
            {activeDrawerFilterCount > 0 && (
              <span className="mob-nav-dot">{activeDrawerFilterCount}</span>
            )}
          </span>
          <span>Filtros</span>
        </button>

        <button
          type="button"
          className="mob-nav-btn mob-nav-primary"
          onClick={() => setUploadModalOpen(true)}
        >
          <Camera size={20} />
          <span>Subir</span>
        </button>

        <button
          type="button"
          className={`mob-nav-btn ${goalModalOpen ? "active" : ""}`}
          onClick={() => setGoalModalOpen(true)}
        >
          <span className="mob-nav-icon-wrap">
            <Target size={19} />
            {goalProgress.percent > 0 && (
              <span className="mob-nav-pct">{goalProgress.percent}%</span>
            )}
          </span>
          <span>Objetivo</span>
        </button>

        <button
          type="button"
          className={`mob-nav-btn ${
            authModalOpen || prefsModalOpen ? "active" : ""
          }`}
          onClick={() =>
            user ? setPrefsModalOpen(true) : setAuthModalOpen(true)
          }
        >
          {user ? <User size={19} /> : <LogIn size={19} />}
          <span>{user ? "Perfil" : "Entrar"}</span>
        </button>
      </nav>
    </div>
  );
};

export default ArchiveApp;
