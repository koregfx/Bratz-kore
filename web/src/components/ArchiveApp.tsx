"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Compass,
  Filter,
  Heart,
  HelpCircle,
  Menu,
  Package,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Store,
  Target,
  User,
  X,
} from "lucide-react";
import type {
  AppSection,
  AuthUserSummary,
  CatalogData,
  CatalogImage,
  CatalogOverrideRecord,
  CollectionDefinition,
  CollectionGoal,
  CollectionPack,
  CustomDollRecord,
  DisplayStatus,
  DollItem,
  FiltersState,
  MergeMode,
  MonthlyPurchaseRecord,
  OwnShopState,
  RfidPaymentMethod,
  ShopPurchaseItem,
  ShopTransaction,
  SortMode,
  StatusFilter,
  StoredCollectionPack,
  ThemeAccent,
  UserCollectionState,
  UserPhotoRecord,
  UserPreferences,
  VariantDisplayMode,
  ViewMode,
  WishlistItemMeta,
} from "@/types";
import {
  computeGoalProgress,
  createDefaultGoals,
  DEFAULT_PREFERENCES,
  compareReleaseYear,
  getBrandColor,
  getCharColor,
  getGoalTypeLabel,
  hasLocalProgress,
  hasPersistedUserState,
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
  mergeCatalogSources,
  sortGenerationsGeneric,
} from "@/utils/collections";
import {
  deleteImportedCollection,
  loadDisabledCollectionIds,
  loadImportedCollections,
  loadStaticCatalogSources,
  saveDisabledCollectionIds,
  saveImportedCollection,
  setImportedCollectionEnabled,
  updateImportedCollectionMeta,
} from "@/utils/collectionStore";
import {
  blobToDataUrl,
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
  deletePurchaseFromCloud,
  deleteUserPhotoFromCloud,
  loadCloudWorkspace,
  pushFullStateToCloud,
  saveMonthlyBudgetInCloud,
  saveUserProfile,
  syncGoalsToCloud,
  updateUserPhotoCaptionInCloud,
  uploadUserPhotoToCloud,
  upsertCustomDollInCloud,
  upsertDollStateInCloud,
  upsertDollStatesBatchInCloud,
  upsertPurchaseInCloud,
  upsertShopStateInCloud,
  type CloudResult,
} from "@/lib/supabase/cloudStore";
import {
  applyDailyPointsClaim,
  clearPendingRfidCheckout,
  computeDailyClaimInfo,
  executeShopPurchase,
  executeShopReturn,
  formatPoints,
  generateCardToken,
  getDollDisplayStatus,
  getEffectiveDollPrice,
  getLocalDateKey,
  loadPendingRfidCheckout,
  MAX_SHOP_TRANSACTIONS,
  normalizeRfidUid,
  resolveEffectiveDollRotation,
} from "@/utils/shop";
import {
  formatCurrency,
  getMonthKeyFromDate,
  sortPurchasesNewestFirst,
} from "@/utils/purchases";
import { AddPurchaseModal } from "@/components/AddPurchaseModal";
import { CollectionManagerView } from "@/components/CollectionManagerView";
import { MonthlyPurchasesView } from "@/components/MonthlyPurchasesView";
import { RfidCheckoutModal } from "@/components/RfidCheckoutModal";
import { ShopSettingsModal } from "@/components/ShopSettingsModal";
import { ShopView } from "@/components/ShopView";
import { WeightedRandomPickerModal } from "@/components/WeightedRandomPickerModal";
import { WishlistView } from "@/components/WishlistView";
import { DollCard } from "@/components/DollCard";
import { DetailModal } from "@/components/DetailModal";
import { GoalModal } from "@/components/GoalModal";
import { OnboardingBanner, QuickHelpModal } from "@/components/OnboardingGuide";
import { StorageRotationView } from "@/components/StorageRotationView";
import { UploadPhotosModal } from "@/components/UploadPhotosModal";
import {
  applyCatalogOverrides,
  buildGalleryRemovalOverride,
  collectAvailableProviders,
  inferImageProvider,
  loadLocalOverrides,
  saveLocalOverrides,
  toSmartThumbUrl,
} from "@/utils/overrides";
import {
  ImageFinderModal,
  type ImageFinderCatalogImageInput,
} from "@/components/ImageFinderModal";
import {
  checkMyAdminStatusAction,
  deleteCatalogOverrideAction,
  loadCatalogOverridesAction,
  mergeDollsAction,
  saveCatalogOverrideAction,
} from "@/app/actions/admin";
import { GalleryAdminMenu, type GalleryAdminSelection } from "@/components/GalleryAdminMenu";
import { AdminModal, type AdminTab } from "@/components/AdminModal";
import { AuthModal } from "@/components/AuthModal";
import {
  CollectionsModal,
  type CollectionsTab,
} from "@/components/CollectionsModal";
import { FiltersSheet } from "@/components/FiltersSheet";
import { PreferencesModal } from "@/components/PreferencesModal";
import { PwaOverlays, PwaStatusBars } from "@/components/PwaManager";
import { ToolsSheet } from "@/components/ToolsSheet";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { triggerLightHaptic } from "@/utils/haptics";
import { getThemeDefinition } from "@/utils/themes";

const PAGE_SIZE = 72;

const EMPTY_CATALOG: CatalogData = {
  title: "COLLECTOR ARCHIVE",
  eyebrow: "✦ ARCHIVO DE COLECCIONES · NEXT.JS + SUPABASE",
  mode: "remote",
  storageKey: STORAGE_KEY,
  generatedAt: "",
  brands: [],
  coreCharacters: [],
  totalDolls: 0,
  totalImages: 0,
  items: [],
};

interface ArchiveAppProps {
  initialUser: AuthUserSummary | null;
  supabaseConfigured: boolean;
  initialOverrides: Record<string, CatalogOverrideRecord>;
}

export const ArchiveApp: React.FC<ArchiveAppProps> = ({
  initialUser,
  supabaseConfigured,
  initialOverrides,
}) => {
  const [catalog, setCatalog] = useState<CatalogData>(EMPTY_CATALOG);
  const [extraStaticPacks, setExtraStaticPacks] = useState<CollectionPack[]>([]);
  const [importedPacks, setImportedPacks] = useState<StoredCollectionPack[]>([]);
  const [disabledCollectionIds, setDisabledCollectionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [overrides, setOverrides] =
    useState<Record<string, CatalogOverrideRecord>>(initialOverrides);

  const [user, setUser] = useState<AuthUserSummary | null>(initialUser);
  const [syncState, setSyncState] = useState<
    "local" | "syncing" | "synced" | "error"
  >(initialUser ? "syncing" : "local");
  const [preferences, setPreferences] = useState<UserPreferences>(
    DEFAULT_PREFERENCES,
  );
  const [previewTheme, setPreviewTheme] = useState<ThemeAccent | null>(null);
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
    sort: "year-asc",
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
  const [authFailure, setAuthFailure] = useState("");
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [prefsModalOpen, setPrefsModalOpen] = useState(false);
  const [collectionsModalOpen, setCollectionsModalOpen] = useState(false);
  const [collectionsInitialTab, setCollectionsInitialTab] =
    useState<CollectionsTab>("library");
  const [filtersSheetOpen, setFiltersSheetOpen] = useState(false);
  const [toolsSheetOpen, setToolsSheetOpen] = useState(false);
  const [statsAccordionOpen, setStatsAccordionOpen] = useState(false);
  const [galleryAdminSelection, setGalleryAdminSelection] = useState<GalleryAdminSelection | null>(null);
  const handleGalleryAdminMenu = useCallback((item: DollItem, x: number, y: number) => setGalleryAdminSelection({ item, x, y }), []);
  const closeGalleryAdminMenu = useCallback(() => setGalleryAdminSelection(null), []);
  const [section, setSection] = useState<AppSection>("catalog");
  const [shopSettingsOpen, setShopSettingsOpen] = useState(false);
  const [randomPickerOpen, setRandomPickerOpen] = useState(false);
  const [checkoutItems, setCheckoutItems] = useState<ShopPurchaseItem[] | null>(
    null,
  );
  const [autoReceiptTx, setAutoReceiptTx] = useState<ShopTransaction | null>(
    null,
  );
  const [cartIds, setCartIds] = useState<string[]>([]);
  const [purchaseModalState, setPurchaseModalState] = useState<{
    open: boolean;
    editing?: MonthlyPurchaseRecord | null;
    prefillDoll?: DollItem | null;
    prefillPrice?: number | null;
    defaultDate?: string;
  }>({ open: false });
  const [adminTargetDollId, setAdminTargetDollId] = useState<string | null>(
    null,
  );
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>("merge");
  const [imageFinderState, setImageFinderState] = useState<{
    open: boolean;
    dollId: string | null;
    defaultSaveTarget?: "user" | "catalog";
  }>({ open: false, dollId: null });
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastVisible, setToastVisible] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const pwa = usePwaInstall();

  const toastTimerRef = useRef<number | null>(null);
  const noteTimersRef = useRef<Map<string, number>>(new Map());
  const captionTimersRef = useRef<Map<string, number>>(new Map());
  const searchRef = useRef<HTMLInputElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const modalHistoryPushedRef = useRef(false);
  const ignoringPopRef = useRef(false);
  const userStateRef = useRef(userState);
  userStateRef.current = userState;
  const userPhotosRef = useRef(userPhotos);
  userPhotosRef.current = userPhotos;
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  const pendingSyncsRef = useRef(0);
  const hydratedUserIdRef = useRef<string | null>(null);
  const initialUserRef = useRef<AuthUserSummary | null>(initialUser);
  const hasPersistedGuestStateRef = useRef(false);
  const userMutatedGoalsRef = useRef(false);
  const handledTapParamRef = useRef(false);

  const storageKey = STORAGE_KEY;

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
      sort: prefs.defaultSort,
    }));
  }, []);

  // 1. Load static catalog sources (/catalogo_colecciones.json + /collections/index.json) and browser-imported collections
  useEffect(() => {
    let active = true;
    Promise.all([loadStaticCatalogSources(), loadImportedCollections()])
      .then(([{ baseCatalog, extraStaticPacks: staticPacks }, storedPacks]) => {
        if (!active) return;
        setCatalog({
          ...EMPTY_CATALOG,
          ...baseCatalog,
          eyebrow: "✦ ARCHIVO DE COLECCIONES · NEXT.JS + SUPABASE",
        });
        setExtraStaticPacks(staticPacks);
        setImportedPacks(storedPacks);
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

  // 2. Hydrate local guest state & preferences on client mount, and surface auth errors cleanly
  useEffect(() => {
    const localPrefs = loadLocalPreferences();
    applyPreferencesToView(localPrefs);

    setDisabledCollectionIds(new Set(loadDisabledCollectionIds()));
    hasPersistedGuestStateRef.current = hasPersistedUserState(STORAGE_KEY);

    if (!supabaseConfigured) {
      const localOv = loadLocalOverrides();
      if (Object.keys(localOv).length > 0) {
        setOverrides(localOv);
      }
    }

    if (!initialUserRef.current) {
      const localState = loadUserState(
        EMPTY_CATALOG.coreCharacters,
        STORAGE_KEY,
        EMPTY_CATALOG.brands,
      );
      userStateRef.current = localState;
      setUserState(localState);
      void loadAllUserPhotos().then((photos) => {
        userPhotosRef.current = photos;
        setUserPhotos(photos);
      });
    }

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      let mutatedUrl = false;
      const failure = url.searchParams.get("auth_error");
      if (failure || url.searchParams.has("auth_return")) {
        if (failure || !initialUserRef.current) {
          setAuthFailure(failure === "cancelled"
            ? "Se canceló el acceso. Puedes volver a intentarlo."
            : failure === "provider" || failure === "missing"
              ? "El proveedor no completó la autorización. Vuelve a iniciar sesión."
              : "No se pudo guardar la sesión. Permite las cookies y repite el acceso en el mismo navegador.");
          setAuthModalOpen(true);
        }
        url.searchParams.delete("auth_error");
        url.searchParams.delete("auth_return");
        mutatedUrl = true;
      }

      const shortcutSection = url.searchParams.get("section");
      if (
        shortcutSection === "catalog" ||
        shortcutSection === "collection" ||
        shortcutSection === "wishlist" ||
        shortcutSection === "purchases" ||
        shortcutSection === "shop" ||
        shortcutSection === "storage"
      ) {
        setSection(shortcutSection);
        url.searchParams.delete("section");
        mutatedUrl = true;
      }

      const shortcutAction = url.searchParams.get("action");
      if (shortcutAction === "upload") {
        setUploadModalOpen(true);
        url.searchParams.delete("action");
        mutatedUrl = true;
      } else if (shortcutAction === "purchase") {
        setSection("purchases");
        setPurchaseModalState({ open: true });
        url.searchParams.delete("action");
        mutatedUrl = true;
      }

      if (url.searchParams.has("source")) {
        url.searchParams.delete("source");
        mutatedUrl = true;
      }

      if (mutatedUrl) {
        window.history.replaceState(
          window.history.state,
          "",
          `${url.pathname}${url.search}${url.hash}`,
        );
      }
    }

    try {
      setOnboardingDismissed(
        window.localStorage.getItem("bratz_onboarding_dismissed_v1") === "1",
      );
    } catch {
      // Ignore storage access errors
    }

    setHydratedLocal(true);
  }, [supabaseConfigured, applyPreferencesToView, showToast]);

  const runCloudSync = useCallback(
    async <T,>(
      task: () => Promise<CloudResult<T>>,
      errorPrefix: string,
    ): Promise<CloudResult<T>> => {
      pendingSyncsRef.current += 1;
      setSyncState("syncing");
      try {
        const res = await task();
        pendingSyncsRef.current = Math.max(0, pendingSyncsRef.current - 1);
        if (!res.ok) {
          setSyncState("error");
          showToast(`${errorPrefix}: ${res.error}`);
          return res;
        }
        if (pendingSyncsRef.current === 0) {
          setSyncState("synced");
        }
        return res;
      } catch (err) {
        pendingSyncsRef.current = Math.max(0, pendingSyncsRef.current - 1);
        setSyncState("error");
        const msg = String(err);
        showToast(`${errorPrefix}: ${msg}`);
        return { ok: false, error: msg };
      }
    },
    [showToast],
  );

  // 3. Hydrate cloud data whenever a user is authenticated (pure Supabase)
  const hydrateFromCloud = useCallback(
    async (authUser: AuthUserSummary) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      hydratedUserIdRef.current = authUser.id;
      setSyncState("syncing");
      try {
        const res = await loadCloudWorkspace(
          supabase,
          authUser.id,
          EMPTY_CATALOG.coreCharacters,
          EMPTY_CATALOG.brands,
        );

        if (!res.ok) {
          hydratedUserIdRef.current = null;
          setSyncState("error");
          const fallbackState = loadUserState(
            EMPTY_CATALOG.coreCharacters,
            STORAGE_KEY,
            EMPTY_CATALOG.brands,
          );
          userStateRef.current = fallbackState;
          setUserState(fallbackState);
          showToast(`No se pudo cargar la nube (${res.error}); usando modo local`);
          return;
        }

        const localState = loadUserState(
          EMPTY_CATALOG.coreCharacters,
          STORAGE_KEY,
          EMPTY_CATALOG.brands,
        );

        // If brand-new cloud account and user already had local items, migrate automatically
        if (!res.data.hasCloudData && hasLocalProgress(localState)) {
          const pushed = await pushFullStateToCloud(
            supabase,
            authUser.id,
            localState,
          );
          if (pushed.ok) {
            userStateRef.current = localState;
            setUserState(localState);
            showToast("Tu colección local se ha migrado a Supabase ☁️");
          } else {
            userStateRef.current = res.data.collection;
            setUserState(res.data.collection);
            setSyncState("error");
            showToast(`No se pudo migrar tu colección local: ${pushed.error}`);
          }
        } else {
          userStateRef.current = res.data.collection;
          setUserState(res.data.collection);
        }

        userPhotosRef.current = res.data.photos;
        setUserPhotos(res.data.photos);
        const localPrefs = loadLocalPreferences();
        applyPreferencesToView({
          ...res.data.preferences,
          variantDisplayMode: localPrefs.variantDisplayMode,
        });
        if (pendingSyncsRef.current === 0) {
          setSyncState((prev) => (prev === "error" ? "error" : "synced"));
        }
      } catch (err) {
        hydratedUserIdRef.current = null;
        setSyncState("error");
        showToast(`Error conectando con Supabase (${String(err)})`);
      }
    },
    [applyPreferencesToView, showToast],
  );

  // 4. Listen to Supabase Auth state changes (single initial hydration)
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;

    const resolveUserAndHydrate = async (
      authUser: { id: string; email?: string },
      forceHydrate = false,
    ) => {
      let isAdmin = false;
      if (initialUserRef.current?.id === authUser.id) {
        isAdmin = Boolean(initialUserRef.current.isAdmin);
      }
      if (!isAdmin) {
        try {
          const res = await checkMyAdminStatusAction();
          isAdmin = res.isAdmin;
        } catch {
          isAdmin = false;
        }
      }
      if (!isAdmin) {
        try {
          const { data: profileAdminRow } = await supabase
            .from("profiles")
            .select("is_admin")
            .eq("id", authUser.id)
            .maybeSingle();
          isAdmin = Boolean(profileAdminRow?.is_admin);
        } catch {
          isAdmin = false;
        }
      }
      if (!active) return;
      const summary: AuthUserSummary = {
        id: authUser.id,
        email: authUser.email || "",
        isAdmin,
      };
      setUser(summary);
      if (forceHydrate || hydratedUserIdRef.current !== summary.id) {
        void hydrateFromCloud(summary);
      }
    };

    void supabase.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      if (data.user) {
        await resolveUserAndHydrate(data.user, false);
      } else {
        hydratedUserIdRef.current = null;
        setUser(null);
        setSyncState("local");
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") {
        return;
      }
      if (event === "SIGNED_OUT" || !session?.user) {
        hydratedUserIdRef.current = null;
        pendingSyncsRef.current = 0;
        initialUserRef.current = null;
        for (const t of noteTimersRef.current.values()) window.clearTimeout(t);
        noteTimersRef.current.clear();
        for (const t of captionTimersRef.current.values()) window.clearTimeout(t);
        captionTimersRef.current.clear();
        setUser(null);
        setSyncState("local");
        const localState = loadUserState(
          EMPTY_CATALOG.coreCharacters,
          STORAGE_KEY,
          EMPTY_CATALOG.brands,
        );
        userStateRef.current = localState;
        setUserState(localState);
        void loadAllUserPhotos().then((photos) => {
          userPhotosRef.current = photos;
          setUserPhotos(photos);
        });
        return;
      }
      if (
        event === "SIGNED_IN" &&
        hydratedUserIdRef.current === session.user.id
      ) {
        return;
      }
      void resolveUserAndHydrate(session.user, event === "USER_UPDATED");
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [hydrateFromCloud]);

  // Persist local backup in localStorage when guest
  useEffect(() => {
    if (!hydratedLocal || user) return;
    if (catalogLoading && !hasPersistedGuestStateRef.current) return;
    saveUserState(userState, storageKey);
  }, [userState, storageKey, hydratedLocal, user, catalogLoading]);

  const anyOverlayOpen = Boolean(
    galleryAdminSelection ||
    activeDoll ||
      imageFinderState.open ||
      goalModalOpen ||
      helpModalOpen ||
      uploadModalOpen ||
      authModalOpen ||
      prefsModalOpen ||
      collectionsModalOpen ||
      filtersSheetOpen ||
      toolsSheetOpen ||
      shopSettingsOpen ||
      randomPickerOpen ||
      checkoutItems ||
      purchaseModalState.open ||
      pwa.iosGuideOpen,
  );

  const closeTopmostOverlay = useCallback((): boolean => {
    if (galleryAdminSelection) { setGalleryAdminSelection(null); return true; }
    if (imageFinderState.open) {
      setImageFinderState((prev) => ({ ...prev, open: false }));
      return true;
    }
    if (checkoutItems) {
      setCheckoutItems(null);
      setAutoReceiptTx(null);
      return true;
    }
    if (randomPickerOpen) {
      setRandomPickerOpen(false);
      return true;
    }
    if (purchaseModalState.open) {
      setPurchaseModalState({ open: false });
      return true;
    }
    if (shopSettingsOpen) {
      setShopSettingsOpen(false);
      return true;
    }
    if (filtersSheetOpen) {
      setFiltersSheetOpen(false);
      return true;
    }
    if (toolsSheetOpen) {
      setToolsSheetOpen(false);
      return true;
    }
    if (collectionsModalOpen) {
      setCollectionsModalOpen(false);
      return true;
    }
    if (prefsModalOpen) {
      setPrefsModalOpen(false);
      setPreviewTheme(null);
      return true;
    }
    if (authModalOpen) {
      setAuthModalOpen(false);
      return true;
    }
    if (helpModalOpen) {
      setHelpModalOpen(false);
      return true;
    }
    if (uploadModalOpen) {
      setUploadModalOpen(false);
      return true;
    }
    if (goalModalOpen) {
      setGoalModalOpen(false);
      return true;
    }
    if (activeDoll) {
      setActiveDoll(null);
      return true;
    }
    if (pwa.iosGuideOpen) {
      pwa.setIosGuideOpen(false);
      return true;
    }
    return false;
  }, [
    galleryAdminSelection,
    imageFinderState.open,
    checkoutItems,
    randomPickerOpen,
    purchaseModalState.open,
    shopSettingsOpen,
    filtersSheetOpen,
    toolsSheetOpen,
    collectionsModalOpen,
    prefsModalOpen,
    authModalOpen,
    helpModalOpen,
    uploadModalOpen,
    goalModalOpen,
    activeDoll,
    pwa.iosGuideOpen,
    pwa.setIosGuideOpen,
  ]);

  const anyOverlayOpenRef = useRef(anyOverlayOpen);
  anyOverlayOpenRef.current = anyOverlayOpen;
  const closeTopmostOverlayRef = useRef(closeTopmostOverlay);
  closeTopmostOverlayRef.current = closeTopmostOverlay;

  // Body & root scroll lock when any modal or sheet is open
  useEffect(() => {
    document.documentElement.style.overflow = anyOverlayOpen ? "hidden" : "";
    document.body.style.overflow = anyOverlayOpen ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    };
  }, [anyOverlayOpen]);

  // Mobile hardware/gesture Back button integration for open modals & sheets
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (anyOverlayOpen && !modalHistoryPushedRef.current) {
      window.history.pushState(
        { ...(window.history.state || {}), collectorModal: true },
        "",
        window.location.href,
      );
      modalHistoryPushedRef.current = true;
    } else if (!anyOverlayOpen && modalHistoryPushedRef.current) {
      modalHistoryPushedRef.current = false;
      const st = window.history.state as { collectorModal?: boolean } | null;
      if (st?.collectorModal) {
        ignoringPopRef.current = true;
        window.history.back();
      }
    }
  }, [anyOverlayOpen]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      if (ignoringPopRef.current) {
        ignoringPopRef.current = false;
        return;
      }
      modalHistoryPushedRef.current = false;
      if (anyOverlayOpenRef.current) {
        closeTopmostOverlayRef.current();
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Show floating scroll-to-top FAB after deep scrolling
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onScroll = () => setShowScrollTop(window.scrollY > 650);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Global keyboard shortcuts (Escape & /)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if (e.key === "Escape") {
        if (closeTopmostOverlay()) return;
        return;
      }

      if (
        !inField &&
        section === "catalog" &&
        e.key === "/" &&
        !anyOverlayOpen
      ) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [section, anyOverlayOpen, closeTopmostOverlay]);

  // Cloud sync helper for single doll state
  const syncSingleDoll = useCallback(
    (dollId: string, nextState: UserCollectionState) => {
      if (!user) return;
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      void runCloudSync(
        () => upsertDollStateInCloud(supabase, user.id, dollId, nextState),
        "Error guardando estado",
      );
    },
    [user, runCloudSync],
  );

  // Cloud sync helper for bulk doll states
  const syncDollStatesBatch = useCallback(
    (dollIds: string[], nextState: UserCollectionState) => {
      if (!user || !dollIds.length) return;
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      void runCloudSync(
        () => upsertDollStatesBatchInCloud(supabase, user.id, dollIds, nextState),
        "Error guardando lote",
      );
    },
    [user, runCloudSync],
  );

  // Cloud sync helper for personal shop state
  const syncShopState = useCallback(
    (nextShop: OwnShopState) => {
      if (!user) return;
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      void runCloudSync(
        () => upsertShopStateInCloud(supabase, user.id, nextShop),
        "Error guardando tienda",
      );
    },
    [user, runCloudSync],
  );

  // Cloud sync helper for goals
  const syncGoals = useCallback(
    (goals: CollectionGoal[], activeGoalId: string) => {
      if (!user) return;
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      void runCloudSync(
        () => syncGoalsToCloud(supabase, user.id, goals, activeGoalId),
        "Error guardando objetivos",
      );
    },
    [user, runCloudSync],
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

  // Merge base catalog + extra static packs + browser-imported packs
  const mergedCatalog = useMemo(
    () =>
      mergeCatalogSources({
        baseCatalog: catalog,
        extraStaticPacks,
        importedPacks,
        disabledCollectionIds,
      }),
    [catalog, extraStaticPacks, importedPacks, disabledCollectionIds],
  );

  const {
    allCollections,
    activeCollections,
    collectionsByName,
    allItemsByCollectionId,
    items: baseCatalogItems,
    coreCharacters: mergedCoreCharacters,
    brands: mergedBrands,
    itemCountsByCollectionId,
    imageCountsByCollectionId,
  } = mergedCatalog;

  // Upgrade initial default goals once collections finish loading (if untouched)
  useEffect(() => {
    if (catalogLoading || userMutatedGoalsRef.current) return;
    if (activeCollections.length === 0) return;
    const prev = userStateRef.current;
    const isBareEmptyDefaults =
      prev.goals.length <= 3 &&
      prev.goals.every(
        (g) =>
          g.id === "goal-all" ||
          g.id === "goal-collector" ||
          g.id === "goal-custom",
      );
    if (!isBareEmptyDefaults) return;
    if (hasPersistedGuestStateRef.current && !user) return;
    const upgradedGoals = createDefaultGoals(
      mergedCoreCharacters,
      mergedBrands,
      baseCatalogItems,
      activeCollections,
    );
    const nextActiveId = upgradedGoals.some((g) => g.id === prev.activeGoalId)
      ? prev.activeGoalId
      : upgradedGoals[0].id;
    const next = { ...prev, goals: upgradedGoals, activeGoalId: nextActiveId };
    userStateRef.current = next;
    setUserState(next);
  }, [
    catalogLoading,
    user,
    activeCollections,
    mergedCoreCharacters,
    mergedBrands,
    baseCatalogItems,
  ]);

  // Apply admin catalog overrides (edits, merges, variants, extra images, providers)
  const curatedCatalogItems = useMemo(
    () =>
      applyCatalogOverrides(baseCatalogItems, overrides, {
        variantDisplayMode: preferences.variantDisplayMode,
      }),
    [baseCatalogItems, overrides, preferences.variantDisplayMode],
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
          : item.cover || extraImages[0].thumb || extraImages[0].src,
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
    const ordered = mergedBrands.filter((b) => bMap.has(b));
    for (const b of bMap.keys()) {
      if (!ordered.includes(b)) ordered.push(b);
    }
    return { brandCounts: bMap, availableBrands: ordered };
  }, [items, mergedBrands]);

  const availableProviders = useMemo(
    () => collectAvailableProviders(items),
    [items],
  );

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
    const core = mergedCoreCharacters;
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
    const sGens = sortGenerationsGeneric([...gMap.keys()], activeCollections);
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
  }, [brandScopedItems, mergedCoreCharacters, activeCollections]);

  const quickCoreCharacters = useMemo(() => {
    if (filters.brand !== "all") {
      const colCore = collectionsByName.get(filters.brand)?.coreCharacters || [];
      const matching = colCore.filter((c) => charCounts.has(c));
      if (matching.length > 0) return matching;
      return sortedChars.slice(0, 8);
    }
    const matching = mergedCoreCharacters.filter((c) => charCounts.has(c));
    return (matching.length > 0 ? matching : sortedChars).slice(0, 14);
  }, [
    filters.brand,
    collectionsByName,
    charCounts,
    sortedChars,
    mergedCoreCharacters,
  ]);

  const { allSortedChars, allSortedLines } = useMemo(() => {
    const cSet = new Set<string>();
    const lSet = new Set<string>();
    for (const item of items) {
      cSet.add(item.character);
      lSet.add(item.line);
    }
    const core = mergedCoreCharacters;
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
  }, [items, mergedCoreCharacters]);

  const activeGoal = useMemo(
    () =>
      userState.goals.find((g) => g.id === userState.activeGoalId) ||
      userState.goals[0],
    [userState.goals, userState.activeGoalId],
  );

  const goalProgress = useMemo(
    () =>
      computeGoalProgress(
        activeGoal,
        items,
        userState.owned,
        collectionsByName,
      ),
    [activeGoal, items, userState.owned, collectionsByName],
  );

  const globalOwnedCount = useMemo(
    () => Object.keys(userState.owned).filter((id) => itemById.has(id)).length,
    [userState.owned, itemById],
  );
  const { displayedOwnedCount, storedOwnedCount } = useMemo(() => {
    let displayed = 0;
    let stored = 0;
    for (const id of Object.keys(userState.owned)) {
      if (!userState.owned[id] || !itemById.has(id)) continue;
      if (getDollDisplayStatus(id, userState.displayStatus) === "stored") {
        stored += 1;
      } else {
        displayed += 1;
      }
    }
    return { displayedOwnedCount: displayed, storedOwnedCount: stored };
  }, [userState.owned, userState.displayStatus, itemById]);
  const dailyClaimInfo = useMemo(
    () => computeDailyClaimInfo(userState.shop),
    [userState.shop],
  );
  const globalWishCount = useMemo(
    () => Object.keys(userState.wish).filter((id) => itemById.has(id)).length,
    [userState.wish, itemById],
  );
  const currentMonthPurchasesSummary = useMemo(() => {
    const monthKey = getLocalDateKey().slice(0, 7);
    let count = 0;
    let total = 0;
    for (const p of userState.purchases) {
      if (getMonthKeyFromDate(p.purchaseDate) === monthKey) {
        count += 1;
        total += p.price;
      }
    }
    return { count, total: Math.round(total * 100) / 100 };
  }, [userState.purchases]);
  const collectorCount = useMemo(
    () => items.filter((item) => isCollectorItem(item, collectionsByName)).length,
    [items, collectionsByName],
  );
  const dollsWithUserPhotosCount = useMemo(
    () => items.filter((i) => (photosByDollId.get(i.id)?.length || 0) > 0).length,
    [items, photosByDollId],
  );
  const dollsWithoutPhotosCount = useMemo(
    () => items.filter((i) => i.count === 0 || !i.cover).length,
    [items],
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
        case "displayed":
          if (
            !userState.owned[item.id] ||
            getDollDisplayStatus(item.id, userState.displayStatus) !== "displayed"
          ) {
            return false;
          }
          break;
        case "stored":
          if (
            !userState.owned[item.id] ||
            getDollDisplayStatus(item.id, userState.displayStatus) !== "stored"
          ) {
            return false;
          }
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
        case "without-photos":
          if (item.count > 0 && Boolean(item.cover)) return false;
          break;
        case "missing":
          if (userState.owned[item.id]) return false;
          break;
        case "collector":
          if (!isCollectorItem(item, collectionsByName)) return false;
          break;
      }

      if (q) {
        const captions = (photosByDollId.get(item.id) || [])
          .map((p) => p.caption)
          .join(" ");
        const attrVals = Object.values(item.attributes || {}).join(" ");
        const hay = norm(
          `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${item.variantLabel || ""} ${(item.providers || []).join(" ")} ${item.generation || ""} ${item.year || ""} ${item.type} ${item.badges.join(" ")} ${attrVals} ${userState.notes[item.id] || ""} ${captions}`,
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
          return compareReleaseYear(a, b);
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
  }, [
    items,
    filters,
    userState,
    goalProgress.targetIds,
    photosByDollId,
    collectionsByName,
  ]);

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
    const core = mergedCoreCharacters;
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
  }, [filteredItems, filters.view, mergedCoreCharacters, visibleCount]);

  // Actions
  const toggleOwned = useCallback(
    (id: string) => {
      triggerLightHaptic(8);
      const prev = userStateRef.current;
      const nextOwned = { ...prev.owned };
      const nextWish = { ...prev.wish };
      const nextDisplayStatus = { ...prev.displayStatus };
      if (nextOwned[id]) {
        delete nextOwned[id];
        delete nextDisplayStatus[id];
      } else {
        nextOwned[id] = true;
        delete nextWish[id];
      }
      const next = {
        ...prev,
        owned: nextOwned,
        wish: nextWish,
        displayStatus: nextDisplayStatus,
      };
      userStateRef.current = next;
      setUserState(next);
      syncSingleDoll(id, next);
    },
    [syncSingleDoll],
  );

  const toggleWish = useCallback(
    (id: string) => {
      triggerLightHaptic(8);
      const prev = userStateRef.current;
      const nextWish = { ...prev.wish };
      const nextWishlistMeta = { ...prev.wishlistMeta };
      if (nextWish[id]) {
        delete nextWish[id];
      } else {
        nextWish[id] = true;
        if (!nextWishlistMeta[id]?.addedAt) {
          nextWishlistMeta[id] = {
            priority: nextWishlistMeta[id]?.priority || "medium",
            targetPrice: nextWishlistMeta[id]?.targetPrice ?? null,
            link: nextWishlistMeta[id]?.link,
            addedAt: new Date().toISOString(),
          };
        }
      }
      const next = { ...prev, wish: nextWish, wishlistMeta: nextWishlistMeta };
      userStateRef.current = next;
      setUserState(next);
      syncSingleDoll(id, next);
    },
    [syncSingleDoll],
  );

  const toggleFav = useCallback(
    (id: string) => {
      const prev = userStateRef.current;
      const nextFav = { ...prev.fav };
      if (nextFav[id]) delete nextFav[id];
      else nextFav[id] = true;
      const next = { ...prev, fav: nextFav };
      userStateRef.current = next;
      setUserState(next);
      syncSingleDoll(id, next);
    },
    [syncSingleDoll],
  );

  const toggleCustomGoalDoll = useCallback(
    (dollId: string) => {
      userMutatedGoalsRef.current = true;
      const prev = userStateRef.current;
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
      const next = { ...prev, goals };
      userStateRef.current = next;
      setUserState(next);
      syncGoals(goals, prev.activeGoalId);
    },
    [syncGoals],
  );

  const changeNote = useCallback(
    (id: string, value: string) => {
      const prev = userStateRef.current;
      const nextNotes = { ...prev.notes };
      if (value.trim()) nextNotes[id] = value;
      else delete nextNotes[id];
      const next = { ...prev, notes: nextNotes };
      userStateRef.current = next;
      setUserState(next);

      if (user) {
        const prevTimer = noteTimersRef.current.get(id);
        if (prevTimer) window.clearTimeout(prevTimer);
        const timer = window.setTimeout(() => {
          syncSingleDoll(id, userStateRef.current);
        }, 600);
        noteTimersRef.current.set(id, timer);
      }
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

      let savedRecords: UserPhotoRecord[] = processed;
      let failedCount = 0;
      const supabase = user ? getSupabaseBrowserClient() : null;
      if (user && supabase) {
        pendingSyncsRef.current += 1;
        setSyncState("syncing");
        const uploaded: UserPhotoRecord[] = [];
        for (const rec of processed) {
          const cloudRes = await uploadUserPhotoToCloud(supabase, user.id, rec);
          if (cloudRes.ok) {
            uploaded.push(cloudRes.data);
          } else {
            failedCount += 1;
          }
        }
        pendingSyncsRef.current = Math.max(0, pendingSyncsRef.current - 1);
        if (failedCount > 0) {
          setSyncState("error");
        } else if (pendingSyncsRef.current === 0) {
          setSyncState("synced");
        }
        savedRecords = uploaded;
      } else {
        await saveUserPhotosBulk(processed);
      }

      if (savedRecords.length > 0) {
        const nextPhotos = [...userPhotosRef.current, ...savedRecords];
        userPhotosRef.current = nextPhotos;
        setUserPhotos(nextPhotos);

        if (options?.markOwned || options?.setAsCover) {
          const prev = userStateRef.current;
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
          userStateRef.current = next;
          setUserState(next);
          syncSingleDoll(dollId, next);
        }
      }

      if (failedCount > 0 && savedRecords.length === 0) {
        showToast("No se pudieron subir las fotos a Supabase Storage");
      } else if (failedCount > 0) {
        showToast(
          `${savedRecords.length} subidas · ${failedCount} fallaron al subir a Supabase`,
        );
      } else {
        showToast(
          `${savedRecords.length} ${
            savedRecords.length === 1 ? "foto guardada" : "fotos guardadas"
          }${user ? " en Supabase ☁️" : " ✓"}`,
        );
      }
      return savedRecords.length;
    },
    [user, showToast, syncSingleDoll],
  );

  const handleCreateCustomDoll = useCallback(
    async (payload: {
      title: string;
      brand?: string;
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
        brand: payload.brand,
        character: payload.character,
        line: payload.line,
        type: "Pieza Propia",
        createdAt: new Date().toISOString(),
      };

      let savedPhotos = processed;
      const supabase = user ? getSupabaseBrowserClient() : null;
      if (user && supabase) {
        const dollRes = await runCloudSync(
          () => upsertCustomDollInCloud(supabase, user.id, record),
          "Error creando muñeca",
        );
        if (!dollRes.ok) {
          return null;
        }

        pendingSyncsRef.current += 1;
        setSyncState("syncing");
        const uploaded: UserPhotoRecord[] = [];
        let failedCount = 0;
        for (const rec of processed) {
          const cloudRes = await uploadUserPhotoToCloud(supabase, user.id, rec);
          if (cloudRes.ok) {
            uploaded.push(cloudRes.data);
          } else {
            failedCount += 1;
          }
        }
        pendingSyncsRef.current = Math.max(0, pendingSyncsRef.current - 1);
        if (failedCount > 0) {
          setSyncState("error");
          if (uploaded.length === 0) {
            void deleteCustomDollFromCloud(supabase, user.id, dollId);
            showToast("No se pudieron subir las fotos a Supabase Storage");
            return null;
          }
        } else if (pendingSyncsRef.current === 0) {
          setSyncState("synced");
        }
        savedPhotos = uploaded;
      } else {
        await saveUserPhotosBulk(processed);
      }

      const nextPhotos = [...userPhotosRef.current, ...savedPhotos];
      userPhotosRef.current = nextPhotos;
      setUserPhotos(nextPhotos);

      const prev = userStateRef.current;
      const nextNotes = { ...prev.notes };
      if (payload.note) nextNotes[dollId] = payload.note;
      const next = {
        ...prev,
        owned: { ...prev.owned, [dollId]: true },
        notes: nextNotes,
        customDolls: [...prev.customDolls, record],
      };
      userStateRef.current = next;
      setUserState(next);
      syncSingleDoll(dollId, next);

      showToast(`"${payload.title}" añadida a tu galería ✓`);
      return dollId;
    },
    [user, showToast, runCloudSync, syncSingleDoll],
  );

  const handleDeleteUserPhoto = useCallback(
    (photoId: string) => {
      const currentPhotos = userPhotosRef.current;
      const target = currentPhotos.find((p) => p.id === photoId);
      const supabase = user ? getSupabaseBrowserClient() : null;
      if (user && supabase) {
        void runCloudSync(
          () =>
            deleteUserPhotoFromCloud(
              supabase,
              user.id,
              photoId,
              target?.storagePath,
            ),
          "Error eliminando foto",
        );
      } else {
        void deleteUserPhoto(photoId);
      }

      const nextPhotos = currentPhotos.filter((p) => p.id !== photoId);
      userPhotosRef.current = nextPhotos;
      setUserPhotos(nextPhotos);

      const prev = userStateRef.current;
      const nextCovers = { ...prev.customCovers };
      const affectedDolls: string[] = [];
      for (const [dId, cId] of Object.entries(nextCovers)) {
        if (cId === photoId) {
          delete nextCovers[dId];
          affectedDolls.push(dId);
        }
      }
      if (affectedDolls.length > 0) {
        const next = { ...prev, customCovers: nextCovers };
        userStateRef.current = next;
        setUserState(next);
        for (const dId of affectedDolls) syncSingleDoll(dId, next);
      }
      showToast("Foto eliminada");
    },
    [user, showToast, runCloudSync, syncSingleDoll],
  );

  const handleUpdateUserPhotoCaption = useCallback(
    (photoId: string, caption: string) => {
      const nextPhotos = userPhotosRef.current.map((p) =>
        p.id === photoId ? { ...p, caption } : p,
      );
      const updated = nextPhotos.find((p) => p.id === photoId);
      if (!updated) return;

      userPhotosRef.current = nextPhotos;
      setUserPhotos(nextPhotos);

      if (!user) {
        void saveUserPhoto(updated);
        return;
      }

      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        const prevTimer = captionTimersRef.current.get(photoId);
        if (prevTimer) window.clearTimeout(prevTimer);
        const timer = window.setTimeout(() => {
          void runCloudSync(
            () =>
              updateUserPhotoCaptionInCloud(
                supabase,
                user.id,
                photoId,
                caption,
              ),
            "Error guardando pie de foto",
          );
        }, 600);
        captionTimersRef.current.set(photoId, timer);
      }
    },
    [user, runCloudSync],
  );

  const handleSetCustomCover = useCallback(
    (dollId: string, photoId: string | null) => {
      const prev = userStateRef.current;
      const nextCovers = { ...prev.customCovers };
      if (photoId) nextCovers[dollId] = photoId;
      else delete nextCovers[dollId];
      const next = { ...prev, customCovers: nextCovers };
      userStateRef.current = next;
      setUserState(next);
      syncSingleDoll(dollId, next);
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
      const currentPhotos = userPhotosRef.current;
      const photosToRemove = currentPhotos.filter((p) => p.dollId === dollId);
      const supabase = user ? getSupabaseBrowserClient() : null;
      if (user && supabase) {
        void runCloudSync(async () => {
          for (const p of photosToRemove) {
            const photoRes = await deleteUserPhotoFromCloud(
              supabase,
              user.id,
              p.id,
              p.storagePath,
            );
            if (!photoRes.ok) return photoRes;
          }
          return deleteCustomDollFromCloud(supabase, user.id, dollId);
        }, "Error eliminando muñeca");
      } else {
        for (const p of photosToRemove) {
          void deleteUserPhoto(p.id);
        }
      }

      const nextPhotos = currentPhotos.filter((p) => p.dollId !== dollId);
      userPhotosRef.current = nextPhotos;
      setUserPhotos(nextPhotos);

      const prev = userStateRef.current;
      const nextOwned = { ...prev.owned };
      const nextWish = { ...prev.wish };
      const nextFav = { ...prev.fav };
      const nextNotes = { ...prev.notes };
      const nextCovers = { ...prev.customCovers };
      const nextDisplayStatus = { ...prev.displayStatus };
      const nextShopPrices = { ...prev.shopPrices };
      const nextDollRotation = { ...prev.dollRotation };
      delete nextOwned[dollId];
      delete nextWish[dollId];
      delete nextFav[dollId];
      delete nextNotes[dollId];
      delete nextCovers[dollId];
      delete nextDisplayStatus[dollId];
      delete nextShopPrices[dollId];
      delete nextDollRotation[dollId];
      const next = {
        ...prev,
        owned: nextOwned,
        wish: nextWish,
        fav: nextFav,
        notes: nextNotes,
        customCovers: nextCovers,
        displayStatus: nextDisplayStatus,
        shopPrices: nextShopPrices,
        dollRotation: nextDollRotation,
        customDolls: prev.customDolls.filter((d) => d.id !== dollId),
      };
      userStateRef.current = next;
      setUserState(next);
      showToast("Muñeca propia eliminada");
    },
    [user, showToast, runCloudSync],
  );

  const handleOpenDoll = useCallback((id: string, photoIdx = 0) => {
    setActiveDoll({ id, photoIdx });
  }, []);

  // Personal collection & shop actions
  const handleSetDisplayStatus = useCallback(
    (dollId: string, status: DisplayStatus) => {
      const prev = userStateRef.current;
      if (!prev.owned[dollId]) return;
      const nextDisplayStatus = { ...prev.displayStatus };
      if (status === "stored") nextDisplayStatus[dollId] = "stored";
      else delete nextDisplayStatus[dollId];
      const next = { ...prev, displayStatus: nextDisplayStatus };
      userStateRef.current = next;
      setUserState(next);
      syncSingleDoll(dollId, next);
    },
    [syncSingleDoll],
  );

  const handleBulkSetDisplayStatus = useCallback(
    (dollIds: string[], status: DisplayStatus) => {
      const prev = userStateRef.current;
      const affected: string[] = [];
      const nextDisplayStatus = { ...prev.displayStatus };
      for (const id of dollIds) {
        if (!prev.owned[id]) continue;
        const cur = getDollDisplayStatus(id, prev.displayStatus);
        if (cur === status) continue;
        if (status === "stored") nextDisplayStatus[id] = "stored";
        else delete nextDisplayStatus[id];
        affected.push(id);
      }
      if (!affected.length) return;
      const next = { ...prev, displayStatus: nextDisplayStatus };
      userStateRef.current = next;
      setUserState(next);
      syncDollStatesBatch(affected, next);
      showToast(
        status === "stored"
          ? `${affected.length} muñecas marcadas como guardadas ✓`
          : `${affected.length} muñecas marcadas como expuestas ✓`,
      );
    },
    [syncDollStatesBatch, showToast],
  );

  const handleSetShopPrice = useCallback(
    (dollId: string, price: number | null) => {
      const prev = userStateRef.current;
      const nextPrices = { ...prev.shopPrices };
      if (price === null || !Number.isFinite(price)) {
        delete nextPrices[dollId];
      } else {
        nextPrices[dollId] = Math.max(0, Math.min(1_000_000, Math.round(price)));
      }
      const next = { ...prev, shopPrices: nextPrices };
      userStateRef.current = next;
      setUserState(next);
      if (user) {
        const prevTimer = noteTimersRef.current.get(`price:${dollId}`);
        if (prevTimer) window.clearTimeout(prevTimer);
        const timer = window.setTimeout(() => {
          syncSingleDoll(dollId, userStateRef.current);
        }, 500);
        noteTimersRef.current.set(`price:${dollId}`, timer);
      }
    },
    [user, syncSingleDoll],
  );

  const handleBulkSetShopPrices = useCallback(
    (priceMap: Record<string, number>) => {
      const prev = userStateRef.current;
      const nextPrices = { ...prev.shopPrices };
      const affected: string[] = [];
      for (const [id, rawVal] of Object.entries(priceMap)) {
        const clean = Math.max(0, Math.min(1_000_000, Math.round(rawVal)));
        nextPrices[id] = clean;
        affected.push(id);
      }
      if (!affected.length) return;
      const next = { ...prev, shopPrices: nextPrices };
      userStateRef.current = next;
      setUserState(next);
      syncDollStatesBatch(affected, next);
      showToast(`Precios aplicados a ${affected.length} muñecas ✓`);
    },
    [syncDollStatesBatch, showToast],
  );

  const handleSaveShopConfig = useCallback(
    (patch: Partial<OwnShopState>) => {
      const prev = userStateRef.current;
      const nextShop: OwnShopState = {
        ...prev.shop,
        ...patch,
      };
      const next = { ...prev, shop: nextShop };
      userStateRef.current = next;
      setUserState(next);
      syncShopState(nextShop);
      if (patch.enabled === false) {
        setSection((prevSec) =>
          prevSec === "storage" ? "collection" : prevSec,
        );
      }
      showToast("Configuración de tienda guardada ✓");
    },
    [syncShopState, showToast],
  );

  const handleToggleShopEnabled = useCallback(
    (enabled: boolean) => {
      const prev = userStateRef.current;
      const nextShop: OwnShopState = { ...prev.shop, enabled };
      const next = { ...prev, shop: nextShop };
      userStateRef.current = next;
      setUserState(next);
      syncShopState(nextShop);
      if (!enabled) {
        setSection((prevSec) =>
          prevSec === "storage" ? "collection" : prevSec,
        );
      }
      showToast(
        enabled
          ? "Modo Tienda Propia activado ✓"
          : "Modo Tienda Propia desactivado",
      );
    },
    [syncShopState, showToast],
  );

  const handleClaimDailyPoints = useCallback(() => {
    const prev = userStateRef.current;
    const { shop: nextShop, earnedPoints, daysClaimed } = applyDailyPointsClaim(
      prev.shop,
    );
    if (earnedPoints <= 0) {
      showToast("Ya cobraste los puntos diarios de hoy");
      return;
    }
    const next = { ...prev, shop: nextShop };
    userStateRef.current = next;
    setUserState(next);
    syncShopState(nextShop);
    showToast(
      daysClaimed > 1
        ? `¡+${formatPoints(earnedPoints)} cobrados (${daysClaimed} días)! ✦`
        : `¡+${formatPoints(earnedPoints)} diarios cobrados! ✦`,
    );
  }, [syncShopState, showToast]);

  const handleAdjustPoints = useCallback(
    (delta: number, note: string) => {
      const prev = userStateRef.current;
      const nextBalance = Math.max(0, prev.shop.pointsBalance + Math.round(delta));
      const actualDelta = nextBalance - prev.shop.pointsBalance;
      const tx: ShopTransaction = {
        id: `adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: "adjustment",
        amount: actualDelta,
        balanceAfter: nextBalance,
        createdAt: new Date().toISOString(),
        note,
      };
      const nextShop: OwnShopState = {
        ...prev.shop,
        pointsBalance: nextBalance,
        transactions: [tx, ...prev.shop.transactions].slice(0, MAX_SHOP_TRANSACTIONS),
      };
      const next = { ...prev, shop: nextShop };
      userStateRef.current = next;
      setUserState(next);
      syncShopState(nextShop);
      showToast(
        `${actualDelta >= 0 ? "+" : ""}${formatPoints(actualDelta)} aplicados ✓`,
      );
    },
    [syncShopState, showToast],
  );

  const handleApprovePurchase = useCallback(
    (
      purchaseItems: ShopPurchaseItem[],
      payment: {
        method: RfidPaymentMethod;
        cardUid?: string;
        cardLabel?: string;
      },
    ): ShopTransaction | null => {
      const prev = userStateRef.current;
      const res = executeShopPurchase(prev, purchaseItems, payment);
      if (!res.ok) {
        showToast(res.error);
        return null;
      }
      userStateRef.current = res.state;
      setUserState(res.state);
      syncShopState(res.state.shop);
      const boughtIds = (res.transaction.items || []).map((it) => it.dollId);
      syncDollStatesBatch(boughtIds, res.state);
      setCartIds((cPrev) => cPrev.filter((id) => !boughtIds.includes(id)));
      showToast(
        `¡Compra aprobada! ${boughtIds.length} ${boughtIds.length === 1 ? "muñeca lista para exponer" : "muñecas listas para exponer"} ✨`,
      );
      return res.transaction;
    },
    [syncShopState, syncDollStatesBatch, showToast],
  );

  const handleQuickLinkCard = useCallback(
    (uid: string) => {
      const cleanUid = normalizeRfidUid(uid);
      if (!cleanUid) return;
      const prev = userStateRef.current;
      const nextShop: OwnShopState = {
        ...prev.shop,
        linkedCard: {
          uid: cleanUid,
          label: prev.shop.linkedCard?.label || "Tarjeta Collector",
          style: prev.shop.linkedCard?.style || "obsidian",
          linkedAt: new Date().toISOString(),
          iosToken: prev.shop.linkedCard?.iosToken || generateCardToken(),
        },
      };
      const next = { ...prev, shop: nextShop };
      userStateRef.current = next;
      setUserState(next);
      syncShopState(nextShop);
      showToast("Tarjeta RFID vinculada como oficial ✓");
    },
    [syncShopState, showToast],
  );

  const handleOpenSingleShopCheckout = useCallback(
    (dollId: string) => {
      const item = itemById.get(dollId);
      if (!item) return;
      const cur = userStateRef.current;
      if (!cur.owned[dollId]) {
        showToast("Esta muñeca no está en tu colección");
        return;
      }
      if (getDollDisplayStatus(dollId, cur.displayStatus) !== "stored") {
        showToast("Esta muñeca ya está expuesta");
        return;
      }
      const price = getEffectiveDollPrice(
        dollId,
        cur.shopPrices,
        cur.shop.defaultDollPrice,
      );
      setAutoReceiptTx(null);
      setCheckoutItems([
        {
          dollId: item.id,
          title: item.title,
          price,
          cover: item.cover,
        },
      ]);
    },
    [itemById, showToast],
  );

  const handleReturnDollsToStorage = useCallback(
    (dollIds: string[], note?: string) => {
      const prev = userStateRef.current;
      const returnItems: ShopPurchaseItem[] = [];
      for (const id of dollIds) {
        const item = itemById.get(id);
        if (!item) continue;
        returnItems.push({
          dollId: item.id,
          title: item.title,
          price: getEffectiveDollPrice(
            item.id,
            prev.shopPrices,
            prev.shop.defaultDollPrice,
          ),
          cover: item.cover,
        });
      }
      const res = executeShopReturn(prev, returnItems, note);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      userStateRef.current = res.state;
      setUserState(res.state);
      syncShopState(res.state.shop);
      syncDollStatesBatch(res.returnedIds, res.state);
      showToast(
        res.returnedIds.length === 1
          ? "Muñeca devuelta al almacén (fecha registrada) 📦"
          : `${res.returnedIds.length} muñecas devueltas al almacén (fecha registrada) 📦`,
      );
    },
    [itemById, syncShopState, syncDollStatesBatch, showToast],
  );

  // Visual Wishlist & Monthly Purchases actions
  const handleUpdateWishlistMeta = useCallback(
    (dollId: string, patch: Partial<WishlistItemMeta>) => {
      const prev = userStateRef.current;
      const curMeta = prev.wishlistMeta[dollId] || { priority: "medium" };
      const nextEntry: WishlistItemMeta = {
        ...curMeta,
        ...patch,
        addedAt: curMeta.addedAt || new Date().toISOString(),
      };
      const next = {
        ...prev,
        wishlistMeta: {
          ...prev.wishlistMeta,
          [dollId]: nextEntry,
        },
      };
      userStateRef.current = next;
      setUserState(next);

      if (user) {
        const isImmediate = patch.priority !== undefined;
        const timerKey = `wish:${dollId}`;
        const prevTimer = noteTimersRef.current.get(timerKey);
        if (prevTimer) window.clearTimeout(prevTimer);
        if (isImmediate) {
          syncSingleDoll(dollId, next);
        } else {
          const timer = window.setTimeout(() => {
            syncSingleDoll(dollId, userStateRef.current);
          }, 500);
          noteTimersRef.current.set(timerKey, timer);
        }
      }
    },
    [user, syncSingleDoll],
  );

  const handleSavePurchase = useCallback(
    (record: MonthlyPurchaseRecord, options: { markOwned?: boolean }) => {
      const prev = userStateRef.current;
      const filtered = prev.purchases.filter((p) => p.id !== record.id);
      const nextPurchases = sortPurchasesNewestFirst([record, ...filtered]);
      const nextOwned = { ...prev.owned };
      const nextWish = { ...prev.wish };
      let markedDollId: string | null = null;

      if (options.markOwned && record.dollId) {
        nextOwned[record.dollId] = true;
        delete nextWish[record.dollId];
        markedDollId = record.dollId;
      }

      const next: UserCollectionState = {
        ...prev,
        purchases: nextPurchases,
        owned: nextOwned,
        wish: nextWish,
      };
      userStateRef.current = next;
      setUserState(next);

      if (user) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          void runCloudSync(
            () => upsertPurchaseInCloud(supabase, user.id, record),
            "Error guardando compra",
          );
          if (markedDollId) {
            syncSingleDoll(markedDollId, next);
          }
        }
      }

      showToast(
        markedDollId
          ? `Compra de "${record.title}" registrada y añadida a tu colección ✓`
          : `Compra de "${record.title}" guardada ✓`,
      );
    },
    [user, runCloudSync, syncSingleDoll, showToast],
  );

  const handleDeletePurchase = useCallback(
    (purchaseId: string) => {
      const prev = userStateRef.current;
      const next = {
        ...prev,
        purchases: prev.purchases.filter((p) => p.id !== purchaseId),
      };
      userStateRef.current = next;
      setUserState(next);
      if (user) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          void runCloudSync(
            () => deletePurchaseFromCloud(supabase, user.id, purchaseId),
            "Error eliminando compra",
          );
        }
      }
      showToast("Compra eliminada");
    },
    [user, runCloudSync, showToast],
  );

  const handleChangeMonthlyBudget = useCallback(
    (budget: number | null) => {
      const prev = userStateRef.current;
      const next = { ...prev, monthlyBudget: budget };
      userStateRef.current = next;
      setUserState(next);
      if (user) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          void runCloudSync(
            () => saveMonthlyBudgetInCloud(supabase, user.id, budget),
            "Error guardando presupuesto",
          );
        }
      }
      showToast(
        budget !== null
          ? `Presupuesto mensual fijado en ${formatCurrency(budget)} ✓`
          : "Presupuesto mensual eliminado",
      );
    },
    [user, runCloudSync, showToast],
  );

  const handleOpenPurchaseForDoll = useCallback((doll: DollItem) => {
    const meta = userStateRef.current.wishlistMeta[doll.id];
    setPurchaseModalState({
      open: true,
      prefillDoll: doll,
      prefillPrice: meta?.targetPrice ?? null,
    });
  }, []);

  // Prune cart if dolls are unmarked or already exposed
  useEffect(() => {
    setCartIds((prev) =>
      prev.filter(
        (id) =>
          userState.owned[id] &&
          getDollDisplayStatus(id, userState.displayStatus) === "stored",
      ),
    );
  }, [userState.owned, userState.displayStatus]);

  // Handle iPhone background NFC URL tag (?rfid_tap=<token>) when pending checkout exists
  useEffect(() => {
    if (
      handledTapParamRef.current ||
      catalogLoading ||
      !hydratedLocal ||
      typeof window === "undefined"
    ) {
      return;
    }
    const url = new URL(window.location.href);
    const tapToken = url.searchParams.get("rfid_tap");
    if (!tapToken) return;
    handledTapParamRef.current = true;
    url.searchParams.delete("rfid_tap");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);

    const pending = loadPendingRfidCheckout();
    if (!pending) {
      setSection("shop");
      showToast("Tarjeta NFC detectada · Selecciona una muñeca en Mi Tienda");
      return;
    }

    const cur = userStateRef.current;
    if (
      cur.shop.requireLinkedCard &&
      cur.shop.linkedCard &&
      tapToken !== cur.shop.linkedCard.iosToken
    ) {
      clearPendingRfidCheckout();
      showToast("La etiqueta NFC no coincide con tu tarjeta vinculada");
      return;
    }

    const pendingItems: ShopPurchaseItem[] = pending.dollIds
      .map((id) => itemById.get(id))
      .filter((x): x is DollItem => Boolean(x))
      .map((it) => ({
        dollId: it.id,
        title: it.title,
        price: getEffectiveDollPrice(
          it.id,
          cur.shopPrices,
          cur.shop.defaultDollPrice,
        ),
        cover: it.cover,
      }));

    if (!pendingItems.length) {
      clearPendingRfidCheckout();
      return;
    }

    const tx = handleApprovePurchase(pendingItems, {
      method: "ios_tag",
      cardUid: cur.shop.linkedCard?.uid,
      cardLabel: cur.shop.linkedCard?.label || "Etiqueta NFC",
    });
    clearPendingRfidCheckout();
    if (tx) {
      setSection("shop");
      setAutoReceiptTx(tx);
      setCheckoutItems(pendingItems);
    }
  }, [catalogLoading, hydratedLocal, itemById, handleApprovePurchase, showToast]);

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
      userMutatedGoalsRef.current = true;
      const prev = userStateRef.current;
      const goals = prev.goals.map((g) => (g.id === updated.id ? updated : g));
      const next = { ...prev, goals };
      userStateRef.current = next;
      setUserState(next);
      syncGoals(goals, prev.activeGoalId);
    },
    [syncGoals],
  );

  const handleCreateGoal = useCallback(
    (created: CollectionGoal) => {
      userMutatedGoalsRef.current = true;
      const prev = userStateRef.current;
      const goals = [...prev.goals, created];
      const next = { ...prev, goals, activeGoalId: created.id };
      userStateRef.current = next;
      setUserState(next);
      syncGoals(goals, created.id);
      showToast(`Objetivo "${created.name}" creado ✓`);
    },
    [showToast, syncGoals],
  );

  const handleDeleteGoal = useCallback(
    (goalId: string) => {
      userMutatedGoalsRef.current = true;
      const prev = userStateRef.current;
      if (prev.goals.length <= 1) return;
      const remaining = prev.goals.filter((g) => g.id !== goalId);
      const nextActive =
        prev.activeGoalId === goalId ? remaining[0].id : prev.activeGoalId;
      const next = { ...prev, goals: remaining, activeGoalId: nextActive };
      userStateRef.current = next;
      setUserState(next);
      syncGoals(remaining, nextActive);
      showToast("Objetivo eliminado");
    },
    [showToast, syncGoals],
  );

  const handleSelectGoal = useCallback(
    (goalId: string) => {
      userMutatedGoalsRef.current = true;
      const prev = userStateRef.current;
      const next = { ...prev, activeGoalId: goalId };
      userStateRef.current = next;
      setUserState(next);
      syncGoals(prev.goals, goalId);
    },
    [syncGoals],
  );

  const handleChangeVariantDisplayMode = useCallback(
    (mode: VariantDisplayMode) => {
      const next = { ...preferencesRef.current, variantDisplayMode: mode };
      preferencesRef.current = next;
      setPreferences(next);
      saveLocalPreferences(next);
      showToast(
        mode === "separated"
          ? "Mostrando variantes como tarjetas separadas"
          : "Mostrando variantes agrupadas en cada ficha",
      );
    },
    [showToast],
  );

  const handleQuickThemeChange = useCallback(
    (accent: ThemeAccent) => {
      const next = { ...preferencesRef.current, themeAccent: accent };
      preferencesRef.current = next;
      setPreferences(next);
      saveLocalPreferences(next);
      if (user) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          void runCloudSync(
            () => saveUserProfile(supabase, user.id, next),
            "Error guardando tema",
          );
        }
      }
    },
    [user, runCloudSync],
  );

  const openCollectionsModal = useCallback(
    (tab: CollectionsTab = "library") => {
      setCollectionsInitialTab(tab);
      setCollectionsModalOpen(true);
    },
    [],
  );

  const handleImportCollectionPacks = useCallback(
    async (packs: CollectionPack[], conflictMode: "replace" | "merge") => {
      const importedIds: string[] = [];
      for (const pack of packs) {
        const saved = await saveImportedCollection(pack, conflictMode);
        importedIds.push(saved.id);
      }
      const nextStored = await loadImportedCollections();
      setImportedPacks(nextStored);
      setDisabledCollectionIds((prev) => {
        const next = new Set(prev);
        for (const id of importedIds) next.delete(id);
        saveDisabledCollectionIds([...next]);
        return next;
      });
      showToast(
        packs.length === 1
          ? `Colección "${packs[0].collection.name}" importada (${packs[0].items.length} artículos) ✓`
          : `${packs.length} colecciones importadas y activadas ✓`,
      );
    },
    [showToast],
  );

  const handleToggleCollectionEnabled = useCallback(
    async (collectionId: string, enabled: boolean) => {
      const targetCol = allCollections.find((c) => c.id === collectionId);
      setDisabledCollectionIds((prev) => {
        const next = new Set(prev);
        if (enabled) next.delete(collectionId);
        else next.add(collectionId);
        saveDisabledCollectionIds([...next]);
        return next;
      });
      if (importedPacks.some((p) => p.id === collectionId)) {
        await setImportedCollectionEnabled(collectionId, enabled);
        setImportedPacks((prev) =>
          prev.map((p) =>
            p.id === collectionId ? { ...p, enabled } : p,
          ),
        );
      }
      if (!enabled && targetCol && filters.brand === targetCol.name) {
        setFilters((prev) => ({
          ...prev,
          brand: "all",
          character: "all",
          line: "all",
          generation: "all",
          year: "all",
          provider: "all",
        }));
      }
      showToast(
        enabled
          ? `Colección "${targetCol?.name || collectionId}" activada ✓`
          : `Colección "${targetCol?.name || collectionId}" ocultada`,
      );
    },
    [allCollections, importedPacks, filters.brand, showToast],
  );

  const handleUpdateImportedCollectionMeta = useCallback(
    async (collectionId: string, patch: Partial<CollectionDefinition>) => {
      const prevCol = allCollections.find((c) => c.id === collectionId);
      const updated = await updateImportedCollectionMeta(collectionId, patch);
      if (!updated) return;
      setImportedPacks((prev) =>
        prev.map((p) => (p.id === collectionId ? updated : p)),
      );
      if (
        prevCol &&
        patch.name &&
        filters.brand === prevCol.name &&
        patch.name !== prevCol.name
      ) {
        setFilters((prev) => ({ ...prev, brand: patch.name! }));
      }
      showToast(`Colección "${updated.pack.collection.name}" actualizada ✓`);
    },
    [allCollections, filters.brand, showToast],
  );

  const handleDeleteImportedCollection = useCallback(
    async (collectionId: string) => {
      const targetCol = allCollections.find((c) => c.id === collectionId);
      await deleteImportedCollection(collectionId);
      setImportedPacks((prev) => prev.filter((p) => p.id !== collectionId));
      setDisabledCollectionIds((prev) => {
        if (!prev.has(collectionId)) return prev;
        const next = new Set(prev);
        next.delete(collectionId);
        saveDisabledCollectionIds([...next]);
        return next;
      });
      if (targetCol && filters.brand === targetCol.name) {
        setFilters((prev) => ({
          ...prev,
          brand: "all",
          character: "all",
          line: "all",
          generation: "all",
          year: "all",
          provider: "all",
        }));
      }
      showToast("Colección eliminada");
    },
    [allCollections, filters.brand, showToast],
  );

  const handleRename = async (displayName: string) => {
    const supabase = getSupabaseBrowserClient();
    if (!user || !supabase || !displayName || displayName.length > 60) return false;
    const result = await runCloudSync(async () => {
      const { error } = await supabase.from("profiles").upsert(
        { id: user.id, display_name: displayName }, { onConflict: "id" },
      );
      return error ? { ok: false, error: error.message } : { ok: true, data: undefined };
    }, "Error al guardar el nombre");
    if (!result.ok || hydratedUserIdRef.current !== user.id) return false;
    const next = { ...preferencesRef.current, displayName };
    preferencesRef.current = next;
    setPreferences(next);
    saveLocalPreferences(next);
    showToast("Nombre actualizado");
    return true;
  };

  const handleSavePreferences = useCallback(
    async (nextPrefs: UserPreferences) => {
      setSavingPrefs(true);
      try {
        setPreviewTheme(null);
        applyPreferencesToView(nextPrefs);
        saveLocalPreferences(nextPrefs);
        if (user) {
          const supabase = getSupabaseBrowserClient();
          if (supabase) {
            const res = await runCloudSync(
              () => saveUserProfile(supabase, user.id, nextPrefs),
              "Error guardando preferencias",
            );
            if (res.ok) {
              showToast("Preferencias guardadas en Supabase ☁️");
            }
            return;
          }
        }
        showToast("Preferencias guardadas ✓");
      } finally {
        setSavingPrefs(false);
      }
    },
    [user, applyPreferencesToView, runCloudSync, showToast],
  );

  const handleForceSyncToCloud = useCallback(async () => {
    if (!user) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const res = await runCloudSync(
      () => pushFullStateToCloud(supabase, user.id, userStateRef.current),
      "Error al sincronizar con Supabase",
    );
    if (res.ok) {
      showToast("Colección sincronizada con Supabase ☁️");
    }
  }, [user, runCloudSync, showToast]);

  const handleSignOut = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    hydratedUserIdRef.current = null;
    pendingSyncsRef.current = 0;
    setUser(null);
    setSyncState("local");
    showToast("Sesión cerrada");
  }, [showToast]);

  const handleExport = async () => {
    const currentPhotos = userPhotosRef.current;
    const exportedPhotos: UserPhotoRecord[] = [];
    let failedPhotos = 0;

    for (const photo of currentPhotos) {
      if (photo.dataUrl.startsWith("data:")) {
        exportedPhotos.push({ ...photo, storagePath: undefined });
        continue;
      }
      if (photo.dataUrl.startsWith("http")) {
        try {
          const res = await fetch(photo.dataUrl);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          const dataUrl = await blobToDataUrl(blob);
          exportedPhotos.push({
            ...photo,
            dataUrl,
            thumbUrl: dataUrl,
            storagePath: undefined,
          });
        } catch {
          failedPhotos += 1;
        }
      }
    }

    const bundle = {
      ...userStateRef.current,
      preferences,
      userPhotos: exportedPhotos,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mi_coleccion_munecas_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    showToast(
      failedPhotos > 0
        ? `Respaldo exportado (${failedPhotos} fotos no se pudieron descargar) ✓`
        : "Respaldo exportado en JSON ✓",
    );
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
          mergedCoreCharacters,
          mergedBrands,
          activeCollections,
        );
        userStateRef.current = parsed;
        setUserState(parsed);

        const supabase = user ? getSupabaseBrowserClient() : null;
        if (user && supabase) {
          const pushRes = await runCloudSync(
            () => pushFullStateToCloud(supabase, user.id, parsed),
            "Error importando colección a Supabase",
          );
          if (!pushRes.ok) {
            e.target.value = "";
            return;
          }
        }

        if (Array.isArray(raw.userPhotos)) {
          const importedPhotos = sanitizeImportedPhotos(raw.userPhotos);
          if (user && supabase) {
            const dataPhotos = importedPhotos.filter((p) =>
              p.dataUrl.startsWith("data:image/"),
            );
            const uploaded: UserPhotoRecord[] = [];
            let failedPhotos = 0;
            if (dataPhotos.length > 0) {
              pendingSyncsRef.current += 1;
              setSyncState("syncing");
              for (const photo of dataPhotos) {
                const upRes = await uploadUserPhotoToCloud(
                  supabase,
                  user.id,
                  photo,
                );
                if (upRes.ok) uploaded.push(upRes.data);
                else failedPhotos += 1;
              }
              pendingSyncsRef.current = Math.max(0, pendingSyncsRef.current - 1);
              if (failedPhotos > 0) setSyncState("error");
              else if (pendingSyncsRef.current === 0) setSyncState("synced");
            }
            if (uploaded.length > 0) {
              const byId = new Map(userPhotosRef.current.map((p) => [p.id, p]));
              for (const u of uploaded) byId.set(u.id, u);
              const merged = [...byId.values()];
              userPhotosRef.current = merged;
              setUserPhotos(merged);
            }
            showToast(
              failedPhotos > 0
                ? `Respaldo importado (${uploaded.length} fotos en Supabase, ${failedPhotos} fallaron)`
                : `Respaldo importado en Supabase${uploaded.length ? ` con ${uploaded.length} fotos` : ""} ☁️`,
            );
          } else {
            await replaceAllUserPhotos(importedPhotos);
            userPhotosRef.current = importedPhotos;
            setUserPhotos(importedPhotos);
            showToast(
              `Respaldo importado con ${importedPhotos.length} fotos propias ✓`,
            );
          }
        } else {
          showToast(
            user
              ? "Respaldo importado y guardado en Supabase ☁️"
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

  useEffect(() => {
    if (!isAdmin) {
      setGalleryAdminSelection(null);
      if (section === "admin") setSection("catalog");
    }
  }, [isAdmin, section]);

  const handleOpenAdminForDoll = useCallback(
    (dollId: string | null, preferredTab: AdminTab = "merge") => {
      setAdminTargetDollId(dollId);
      setAdminInitialTab(preferredTab);
      setActiveDoll(null);
      setToolsSheetOpen(false);
      setSection("admin");
    },
    [],
  );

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
      showToast("Cambios del catálogo guardados en Supabase ☁️");
      return true;
    },
    [supabaseConfigured, showToast],
  );

  const handleOpenImageFinder = useCallback(
    (doll: DollItem | null, defaultSaveTarget?: "user" | "catalog") => {
      setImageFinderState({
        open: true,
        dollId: doll ? doll.id : null,
        defaultSaveTarget,
      });
    },
    [],
  );

  const handleSaveFinderUrlsToCatalog = useCallback(
    async (
      dollId: string,
      newImages: ImageFinderCatalogImageInput[],
      options: { setAsCover: boolean },
    ): Promise<boolean> => {
      const currentItem = itemById.get(dollId);
      const targetId = currentItem?.variantGroupId || dollId;
      const baseItem = baseCatalogItems.find((b) => b.id === targetId);
      if (!baseItem) {
        showToast("Solo se pueden añadir URLs globales a piezas del catálogo");
        return false;
      }

      const existingOv = overrides[targetId];
      const existingExtra = existingOv?.extraImages || [];
      const seenSrcs = new Set([
        ...baseItem.images.map((img) => img.src),
        ...existingExtra.map((img) => img.src),
      ]);

      const appended = newImages
        .filter((img) => Boolean(img.src) && !seenSrcs.has(img.src))
        .map((img) => ({
          src: img.src,
          thumb: img.thumb || toSmartThumbUrl(img.src),
          name: img.name,
          provider: img.provider || inferImageProvider(img.src),
        }));

      const mergedExtras = [...existingExtra, ...appended];
      const firstChosen = newImages[0];
      const shouldSetCover =
        options.setAsCover || (!existingOv?.coverOverride && !baseItem.cover);
      const nextCoverOverride =
        shouldSetCover && firstChosen
          ? firstChosen.thumb || firstChosen.src
          : existingOv?.coverOverride ?? null;

      const nextRecord: CatalogOverrideRecord = {
        dollId: targetId,
        title: existingOv?.title ?? null,
        brand: existingOv?.brand ?? null,
        character: existingOv?.character ?? null,
        line: existingOv?.line ?? null,
        type: existingOv?.type ?? null,
        year: existingOv?.year ?? null,
        generation: existingOv?.generation ?? null,
        source: existingOv?.source ?? null,
        badges: existingOv?.badges ?? null,
        hidden: existingOv?.hidden ?? false,
        mergedIntoId: existingOv?.mergedIntoId ?? null,
        mergeMode: existingOv?.mergeMode ?? null,
        variantLabel: existingOv?.variantLabel ?? null,
        coverOverride: nextCoverOverride,
        extraImages: mergedExtras,
        hiddenImageSrcs: existingOv?.hiddenImageSrcs ?? [],
        customVariants: existingOv?.customVariants ?? [],
        adminNotes: existingOv?.adminNotes ?? "",
      };

      return handleSaveOverride(nextRecord);
    },
    [itemById, baseCatalogItems, overrides, handleSaveOverride, showToast],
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
      showToast("Ficha restaurada en Supabase ✓");
      return true;
    },
    [supabaseConfigured, showToast],
  );

  const handleMergeDolls = useCallback(
    async (
      targetDollId: string,
      entries: {
        childDollId: string;
        mode: MergeMode;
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
        `${entries.length} ${entries.length === 1 ? "ficha agrupada" : "fichas agrupadas"} en Supabase ☁️`,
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

  const activeFilterPills = useMemo(() => {
    const pills: { key: string; label: string; onClear: () => void }[] = [];
    if (filters.brand !== "all") {
      pills.push({
        key: "brand",
        label: `Colección: ${filters.brand}`,
        onClear: () =>
          setFilters((prev) => ({
            ...prev,
            brand: "all",
            provider: "all",
            generation: "all",
            year: "all",
            character: "all",
            line: "all",
          })),
      });
    }
    if (filters.character !== "all") {
      pills.push({
        key: "character",
        label: `Personaje: ${filters.character}`,
        onClear: () => setFilters((prev) => ({ ...prev, character: "all" })),
      });
    }
    if (filters.line !== "all") {
      pills.push({
        key: "line",
        label: `Línea: ${filters.line}`,
        onClear: () => setFilters((prev) => ({ ...prev, line: "all" })),
      });
    }
    if (filters.generation !== "all") {
      pills.push({
        key: "generation",
        label: `Era: ${filters.generation}`,
        onClear: () => setFilters((prev) => ({ ...prev, generation: "all" })),
      });
    }
    if (filters.year !== "all") {
      pills.push({
        key: "year",
        label: `Año: ${filters.year}`,
        onClear: () => setFilters((prev) => ({ ...prev, year: "all" })),
      });
    }
    if (filters.provider !== "all") {
      pills.push({
        key: "provider",
        label: `Proveedor: ${filters.provider}`,
        onClear: () => setFilters((prev) => ({ ...prev, provider: "all" })),
      });
    }
    if (filters.status !== "all") {
      const statusLabels: Record<StatusFilter, string> = {
        all: "Todas",
        "goal-all": "En mi objetivo",
        "goal-missing": "Faltan del objetivo",
        "goal-owned": "Conseguidas del objetivo",
        "with-photos": "Con mis fotos",
        "without-photos": "Sin fotos",
        owned: "La tengo",
        displayed: "Expuestas",
        stored: "Guardadas",
        wish: "Wishlist",
        fav: "Favoritas",
        missing: "Me faltan",
        collector: "Solo Collector",
      };
      pills.push({
        key: "status",
        label: `Estado: ${statusLabels[filters.status]}`,
        onClear: () => setFilters((prev) => ({ ...prev, status: "all" })),
      });
    }
    if (filters.query.trim()) {
      pills.push({
        key: "query",
        label: `Busca: "${filters.query.trim()}"`,
        onClear: () => setFilters((prev) => ({ ...prev, query: "" })),
      });
    }
    return pills;
  }, [filters]);

  const totalFilteredPhotos = useMemo(
    () => filteredItems.reduce((acc, i) => acc + i.count, 0),
    [filteredItems],
  );

  const showGoalBadgesOnCards = activeGoal.type !== "all";
  const isCustomGoal = activeGoal.type === "custom";
  const activeDollItem = activeDoll
    ? itemById.get(activeDoll.id) || null
    : null;
  const imageFinderTargetDoll = imageFinderState.dollId
    ? itemById.get(imageFinderState.dollId) || null
    : null;

  const handleDismissOnboarding = useCallback(() => {
    setOnboardingDismissed(true);
    try {
      window.localStorage.setItem("bratz_onboarding_dismissed_v1", "1");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const effectiveDollRotation = useMemo(
    () => resolveEffectiveDollRotation(userState.dollRotation, userState.shop),
    [userState.dollRotation, userState.shop],
  );

  const storedOwnedItems = useMemo(
    () =>
      items.filter(
        (item) =>
          Boolean(userState.owned[item.id]) &&
          getDollDisplayStatus(item.id, userState.displayStatus) === "stored",
      ),
    [items, userState.owned, userState.displayStatus],
  );

  const greetingName =
    preferences.displayName.trim() || (user ? user.email.split("@")[0] : "");

  const handleRandomPick = useCallback(() => {
    const pool = filteredItems.length ? filteredItems : items;
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    handleOpenDoll(pick.id, 0);
  }, [filteredItems, items, handleOpenDoll]);

  const activeTheme = previewTheme || preferences.themeAccent;

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.theme = activeTheme;
    const def = getThemeDefinition(activeTheme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", def.bgPage);
    }
  }, [activeTheme]);

  const mobileDensity: "s" | "m" | "l" =
    cardMin <= 195 ? "s" : cardMin >= 290 ? "l" : "m";

  return (
    <div
      className="app-shell"
      data-theme={activeTheme}
      data-density={mobileDensity}
      style={{ "--card-min": `${cardMin}px` } as React.CSSProperties}
    >
      <input
        ref={importRef}
        type="file"
        accept="application/json"
        hidden
        onChange={handleImportFile}
      />

      {/* COMPACT EDITORIAL TOPBAR */}
      <header className="top-bar">
        <div className="top-bar-left">
          <img className="archive-logo" src="/icons/icon-192.png" width={44} height={44} alt="" />
          <h1 className="top-bar-title">
            {filters.brand !== "all"
              ? filters.brand
              : activeCollections.length === 1
                ? activeCollections[0].name
                : "Collector Archive"}
          </h1>
          <div className="top-bar-meta">
            <span className="top-bar-count">
              {catalogLoading ? "Cargando..." : `${items.length} piezas`}
            </span>
            <span className={`sync-pill sync-${syncState}`}>
              {syncState === "synced" ? (
                <>
                  <Cloud size={11} /> Sincronizado
                </>
              ) : syncState === "syncing" ? (
                <>
                  <Cloud size={11} /> Guardando...
                </>
              ) : syncState === "error" ? (
                <>
                  <CloudOff size={11} /> Error
                </>
              ) : (
                <>
                  <CloudOff size={11} /> Local
                </>
              )}
            </span>
          </div>
        </div>

        <div className="top-bar-actions">
          <div className="mobile-top-actions">
            <button
              type="button"
              className={`mob-top-pill ${statsAccordionOpen && section === "catalog" ? "active" : ""}`}
              aria-label="Objetivo y resumen"
              title="Objetivo y progreso"
              onClick={() => {
                triggerLightHaptic(6);
                if (section === "catalog") {
                  setStatsAccordionOpen((v) => !v);
                } else {
                  setGoalModalOpen(true);
                }
              }}
            >
              <Target size={14} />
              <span>{goalProgress.percent}%</span>
            </button>

            <button
              type="button"
              className={`mob-top-icon-btn ${helpModalOpen ? "active" : ""}`}
              aria-label="Cómo funciona la app"
              title="Guía rápida"
              onClick={() => {
                triggerLightHaptic(6);
                setHelpModalOpen(true);
              }}
            >
              <HelpCircle size={16} />
            </button>

            {isAdmin && (
              <button
                type="button"
                className="mob-top-icon-btn"
                aria-label="Panel Admin"
                title="Panel Admin"
                onClick={() => handleOpenAdminForDoll(null)}
              >
                <Shield size={16} />
              </button>
            )}
          </div>

          <button
            type="button"
            className={`goal-pill-trigger desktop-only-action ${statsAccordionOpen ? "active" : ""}`}
            aria-expanded={statsAccordionOpen}
            title="Ver estadísticas y progreso del objetivo"
            onClick={() => setStatsAccordionOpen((v) => !v)}
          >
            <Target size={13} />
            <span>Objetivo · {goalProgress.percent}%</span>
            <span className="goal-pill-bar" aria-hidden="true">
              <span style={{ width: `${goalProgress.percent}%` }} />
            </span>
            {statsAccordionOpen ? (
              <ChevronUp size={13} />
            ) : (
              <ChevronDown size={13} />
            )}
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm desktop-only-action"
            title="Guía rápida de cómo funciona la app"
            onClick={() => setHelpModalOpen(true)}
          >
            <HelpCircle size={14} /> Ayuda
          </button>

          {isAdmin && (
            <button
              type="button"
              className="btn btn-admin btn-sm desktop-only-action"
              title="Administrar el catálogo y crear muñecas"
              onClick={() => handleOpenAdminForDoll(null)}
            >
              <Shield size={14} /> Administrar
              {Object.keys(overrides).length > 0
                ? ` (${Object.keys(overrides).length})`
                : ""}
            </button>
          )}

          <button
            type="button"
            className="btn btn-account btn-sm desktop-only-action"
            aria-label="Abrir menú y ajustes"
            onClick={() => setToolsSheetOpen(true)}
          >
            <SlidersHorizontal size={14} />
            <span>{greetingName || "Menú"}</span>
          </button>
        </div>
      </header>

      <PwaStatusBars
        isOnline={pwa.isOnline}
        shouldShowBanner={pwa.shouldShowBanner}
        canPromptInstall={pwa.canPromptInstall}
        onPromptInstall={() => void pwa.promptInstall()}
        onDismissBanner={pwa.dismissBanner}
      />

      {/* SECTION SWITCHER */}
      <nav className="app-mode-tabs" aria-label="Secciones principales">
        <button
          type="button"
          className={`app-mode-tab ${section === "catalog" ? "active" : ""}`}
          onClick={() => setSection("catalog")}
        >
          <Compass size={14} /> Explorar
        </button>
        <button
          type="button"
          className={`app-mode-tab ${section === "collection" ? "active" : ""}`}
          onClick={() => setSection("collection")}
        >
          <CheckCircle2 size={14} /> Mi Colección{" "}
          <span className="mode-tab-count">{globalOwnedCount}</span>
        </button>
        <button
          type="button"
          className={`app-mode-tab ${section === "wishlist" ? "active" : ""}`}
          onClick={() => setSection("wishlist")}
        >
          <Heart size={14} /> Wishlist{" "}
          <span className="mode-tab-count">{globalWishCount}</span>
        </button>
        <button
          type="button"
          className={`app-mode-tab ${section === "purchases" ? "active" : ""}`}
          onClick={() => setSection("purchases")}
        >
          <CalendarDays size={14} /> Compras
          {currentMonthPurchasesSummary.count > 0 && (
            <span className="mode-tab-count">
              {formatCurrency(currentMonthPurchasesSummary.total)}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`app-mode-tab ${userState.shop.enabled ? "app-mode-shop" : ""} ${
            section === "shop" ? "active" : ""
          }`}
          onClick={() => setSection("shop")}
        >
          <Store size={14} />{" "}
          {userState.shop.enabled ? userState.shop.shopName : "Mi Tienda"}
          {userState.shop.enabled && (
            <span className="mode-tab-count">
              {formatPoints(userState.shop.pointsBalance)}
            </span>
          )}
          {userState.shop.enabled && dailyClaimInfo.canClaim && (
            <span
              className="mode-tab-dot"
              title={`+${formatPoints(dailyClaimInfo.pointsAvailable)} disponibles hoy`}
            />
          )}
        </button>
        {userState.shop.enabled && (
          <button
            type="button"
            className={`app-mode-tab ${section === "storage" ? "active" : ""}`}
            onClick={() => setSection("storage")}
          >
            <Package size={14} /> Almacén{" "}
            <span className="mode-tab-count">{storedOwnedCount}</span>
          </button>
        )}
        {isAdmin && (
          <button type="button" className={`app-mode-tab ${section === "admin" ? "active" : ""}`}
            aria-current={section === "admin" ? "page" : undefined}
            onClick={() => handleOpenAdminForDoll(null)}>
            <Shield size={14} /> Administrar
          </button>
        )}
      </nav>

      {/* COLLAPSIBLE STATS & GOAL ACCORDION (COLLAPSED BY DEFAULT) */}
      {section === "catalog" && statsAccordionOpen && (
        <section
          className="stats-accordion-panel"
          aria-label="Resumen de colección y objetivo activo"
        >
          <div className="stats-grid stats-grid-inline">
            <div className="stat-card">
              <span className="stat-val">{items.length}</span>
              <span className="stat-label">Artículos / Piezas</span>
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
                      : "sin piezas seleccionadas"}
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
                        status:
                          prev.status === "goal-all" ? "all" : "goal-all",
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
                          prev.status === "goal-missing"
                            ? "all"
                            : "goal-missing",
                      }))
                    }
                  >
                    Solo faltantes ({goalProgress.missingCount})
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {section === "catalog" &&
        hydratedLocal &&
        !catalogLoading &&
        !onboardingDismissed &&
        globalOwnedCount === 0 &&
        globalWishCount === 0 && (
          <OnboardingBanner
            ownedCount={globalOwnedCount}
            wishCount={globalWishCount}
            hasAccount={Boolean(user)}
            shopEnabled={userState.shop.enabled}
            onDismiss={handleDismissOnboarding}
            onOpenHelp={() => setHelpModalOpen(true)}
            onOpenAuth={() => setAuthModalOpen(true)}
            onSelectSection={setSection}
          />
        )}

      {/* STICKY GALLERY COMMAND BAR */}
      {section === "catalog" && (
      <section className="toolbar toolbar-compact" aria-label="Búsqueda y filtros">
        <p className="catalog-intro-hint">
          Explora el archivo · Pulsa <strong>✓</strong> para Mi Colección,{" "}
          <strong>♡</strong> para Wishlist, o toca la foto para abrir la ficha.
        </p>
        {hasMultiBrand && (
          <div
            className="brand-switcher brand-switcher-compact"
            role="tablist"
            aria-label="Colección"
          >
            <button
              type="button"
              className={`brand-tab ${filters.brand === "all" ? "active" : ""}`}
              style={{ "--brand-color": "#e11d74" } as React.CSSProperties}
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
              ✦ Todas <span className="chip-count">{items.length}</span>
            </button>
            {availableBrands.map((b) => (
              <button
                key={b}
                type="button"
                className={`brand-tab ${filters.brand === b ? "active" : ""}`}
                style={
                  {
                    "--brand-color": getBrandColor(b, collectionsByName),
                  } as React.CSSProperties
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

        <div className="command-bar-row">
          <div className="search-box">
            <Search size={15} className="search-icon" />
            <input
              ref={searchRef}
              type="search"
              value={filters.query}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, query: e.target.value }))
              }
              aria-label="Buscar una pieza en el catálogo"
              placeholder="Buscar en el catálogo"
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
            className={`filter-sheet-trigger ${
              filtersSheetOpen || activeDrawerFilterCount > 0 ? "active" : ""
            }`}
            aria-haspopup="dialog"
            aria-expanded={filtersSheetOpen}
            onClick={() => setFiltersSheetOpen(true)}
          >
            <Filter size={14} />
            <span>Filtros</span>
            {activeDrawerFilterCount > 0 && (
              <span className="filter-count-badge">
                {activeDrawerFilterCount}
              </span>
            )}
          </button>

          <span className="command-count-pill" title={`${totalFilteredPhotos} fotos en resultados`}>
            <strong>{filteredItems.length}</strong>
            {filteredItems.length !== items.length ? ` / ${items.length}` : ""}{" "}
            piezas
          </span>
        </div>

        {activeFilterPills.length > 0 && (
          <div className="active-filters-strip">
            {activeFilterPills.map((pill) => (
              <button
                key={pill.key}
                type="button"
                className="active-filter-pill"
                onClick={pill.onClear}
                title="Quitar este filtro"
              >
                <span>{pill.label}</span>
                <X size={12} />
              </button>
            ))}
            <button
              type="button"
              className="mini-btn"
              onClick={resetFilters}
            >
              Limpiar todo
            </button>
          </div>
        )}

        {isCustomGoal && (
          <div className="kbd-hint" style={{ fontSize: "0.76rem" }}>
            Pulsa ◎ en cualquier tarjeta para añadir o quitar de &quot;
            {activeGoal.name}&quot;
          </div>
        )}
      </section>
      )}

      {/* MAIN CONTENT BY SECTION */}
      {section === "admin" ? (
        isAdmin ? (
          <AdminModal
            open
            embedded
            initialDollId={adminTargetDollId}
            initialTab={adminInitialTab}
            adminEmail={user?.email || ""}
            baseItems={baseCatalogItems}
            overrides={overrides}
            availableBrands={mergedBrands}
            availableProviders={availableProviders}
            variantDisplayMode={preferences.variantDisplayMode}
            isLocalOnly={!supabaseConfigured}
            onClose={() => setSection("catalog")}
            onChangeVariantDisplayMode={handleChangeVariantDisplayMode}
            onOpenCollectionsModal={() => openCollectionsModal("library")}
            onSaveOverride={handleSaveOverride}
            onDeleteOverride={handleDeleteOverride}
            onMergeDolls={handleMergeDolls}
          />
        ) : null
      ) : section === "collection" ? (
        <CollectionManagerView
          wish={userState.wish}
          onToggleWish={toggleWish}
          items={items}
          owned={userState.owned}
          fav={userState.fav}
          notes={userState.notes}
          displayStatus={userState.displayStatus}
          shopPrices={userState.shopPrices}
          dollRotation={effectiveDollRotation}
          shop={userState.shop}
          availableBrands={availableBrands}
          onOpenDoll={(id) => handleOpenDoll(id, 0)}
          onToggleOwned={toggleOwned}
          onToggleFav={toggleFav}
          onGoToCatalog={() => setSection("catalog")}
          onOpenUploadPhotos={() => setUploadModalOpen(true)}
          onOpenStorage={() => setSection("storage")}
        />
      ) : section === "wishlist" ? (
        <WishlistView
          owned={userState.owned}
          items={items}
          wish={userState.wish}
          notes={userState.notes}
          wishlistMeta={userState.wishlistMeta}
          availableBrands={availableBrands}
          collectionsByName={collectionsByName}
          onOpenDoll={(id) => handleOpenDoll(id, 0)}
          onToggleWish={toggleWish}
          onMarkOwnedOnly={toggleOwned}
          onMarkAcquiredWithPurchase={handleOpenPurchaseForDoll}
          onUpdateWishlistMeta={handleUpdateWishlistMeta}
          onGoToCatalog={() => setSection("catalog")}
        />
      ) : section === "purchases" ? (
        <MonthlyPurchasesView
          purchases={userState.purchases}
          items={items}
          shop={userState.shop}
          monthlyBudget={userState.monthlyBudget}
          availableBrands={availableBrands}
          onOpenAddPurchase={(defaultDate) =>
            setPurchaseModalState({ open: true, defaultDate })
          }
          onEditPurchase={(record) =>
            setPurchaseModalState({ open: true, editing: record })
          }
          onDeletePurchase={handleDeletePurchase}
          onChangeMonthlyBudget={handleChangeMonthlyBudget}
          onOpenDoll={(id) => handleOpenDoll(id, 0)}
        />
      ) : section === "shop" ? (
        <ShopView
          items={items}
          owned={userState.owned}
          fav={userState.fav}
          displayStatus={userState.displayStatus}
          shopPrices={userState.shopPrices}
          dollRotation={effectiveDollRotation}
          shop={userState.shop}
          availableBrands={availableBrands}
          cartIds={cartIds}
          onClaimDailyPoints={handleClaimDailyPoints}
          onToggleCart={(dollId) =>
            setCartIds((prev) =>
              prev.includes(dollId)
                ? prev.filter((id) => id !== dollId)
                : [...prev, dollId],
            )
          }
          onClearCart={() => setCartIds([])}
          onCheckoutItems={(purchaseItems) => {
            setAutoReceiptTx(null);
            setCheckoutItems(purchaseItems);
          }}
          onOpenDoll={(id) => handleOpenDoll(id, 0)}
          onOpenStorage={() => setSection("storage")}
          onOpenCollection={() => setSection("collection")}
          onOpenShopSettings={() => setShopSettingsOpen(true)}
          onToggleShopEnabled={handleToggleShopEnabled}
          onOpenWeightedRandom={() => setRandomPickerOpen(true)}
        />
      ) : section === "storage" ? (
        <StorageRotationView
          items={items}
          owned={userState.owned}
          displayStatus={userState.displayStatus}
          shopPrices={userState.shopPrices}
          dollRotation={effectiveDollRotation}
          shop={userState.shop}
          availableBrands={availableBrands}
          collectionsByName={collectionsByName}
          onOpenDoll={(id) => handleOpenDoll(id, 0)}
          onSetDisplayStatus={handleSetDisplayStatus}
          onBulkSetDisplayStatus={handleBulkSetDisplayStatus}
          onSetShopPrice={handleSetShopPrice}
          onBulkSetShopPrices={handleBulkSetShopPrices}
          onCheckoutItems={(purchaseItems) => {
            setAutoReceiptTx(null);
            setCheckoutItems(purchaseItems);
          }}
          onReturnDollsToStorage={handleReturnDollsToStorage}
          onOpenWeightedRandom={() => setRandomPickerOpen(true)}
          onOpenShop={() => setSection("shop")}
          onOpenCollection={() => setSection("collection")}
          onToggleShopEnabled={handleToggleShopEnabled}
        />
      ) : (
      <main className="gallery-main">
        {catalogLoading ? (
          <div className="empty-state">
            <Sparkles size={34} color="#ff69c2" />
            <h3>Cargando registro de colecciones...</h3>
            <p>Preparando colecciones, variantes e imágenes originales.</p>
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
            <h3>No hay artículos que coincidan</h3>
            <p>
              Prueba quitando algún filtro, ajustando tu objetivo de colección,
              subiendo una nueva colección o añadiendo tus propias fotos.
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
                collectionsByName={collectionsByName}
                isAdmin={isAdmin}
                owned={Boolean(userState.owned[item.id])}
                wish={Boolean(userState.wish[item.id])}
                fav={Boolean(userState.fav[item.id])}
                inActiveGoal={goalProgress.targetIds.has(item.id)}
                isCustomGoal={isCustomGoal}
                showGoalBadge={showGoalBadgesOnCards}
                userPhotoCount={photosByDollId.get(item.id)?.length || 0}
                note={(userState.notes[item.id] || "").trim()}
                shopEnabled={userState.shop.enabled}
                displayStatus={getDollDisplayStatus(
                  item.id,
                  userState.displayStatus,
                )}
                onOpen={handleOpenDoll}
                onFindImages={handleOpenImageFinder}
                onAdminEdit={handleOpenAdminForDoll}
                onAdminContextMenu={handleGalleryAdminMenu}
                onToggleOwned={toggleOwned}
                onToggleWish={toggleWish}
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
                      collectionsByName={collectionsByName}
                      isAdmin={isAdmin}
                      owned={Boolean(userState.owned[item.id])}
                      wish={Boolean(userState.wish[item.id])}
                      fav={Boolean(userState.fav[item.id])}
                      inActiveGoal={goalProgress.targetIds.has(item.id)}
                      isCustomGoal={isCustomGoal}
                      showGoalBadge={showGoalBadgesOnCards}
                      userPhotoCount={photosByDollId.get(item.id)?.length || 0}
                      note={(userState.notes[item.id] || "").trim()}
                      shopEnabled={userState.shop.enabled}
                      displayStatus={getDollDisplayStatus(
                        item.id,
                        userState.displayStatus,
                      )}
                      onOpen={handleOpenDoll}
                      onFindImages={handleOpenImageFinder}
                      onAdminEdit={handleOpenAdminForDoll}
                      onAdminContextMenu={handleGalleryAdminMenu}
                      onToggleOwned={toggleOwned}
                      onToggleWish={toggleWish}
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
      )}

      {/* MODALS */}
      {isAdmin && galleryAdminSelection && (
        <GalleryAdminMenu
          key={`${galleryAdminSelection.item.id}:${galleryAdminSelection.x}:${galleryAdminSelection.y}`}
          selection={galleryAdminSelection}
          candidates={curatedCatalogItems.filter((item) => !overrides[item.id]?.mergedIntoId)}
          onClose={closeGalleryAdminMenu}
          onEdit={() => {
            const item = galleryAdminSelection.item;
            closeGalleryAdminMenu();
            handleOpenAdminForDoll(item.isVirtualVariant ? item.variantGroupId || item.id : item.id, item.isVirtualVariant ? "variants" : "meta");
          }}
          onMerge={(targetId, mode) => handleMergeDolls(targetId, [{ childDollId: galleryAdminSelection.item.id, mode, variantLabel: mode === "variant" ? galleryAdminSelection.item.variantLabel || galleryAdminSelection.item.title : undefined }])}
          onRemove={() => handleSaveOverride(buildGalleryRemovalOverride(galleryAdminSelection.item, overrides))}
        />
      )}
      <DetailModal
        item={activeDollItem}
        initialPhotoIndex={activeDoll?.photoIdx || 0}
        isAdmin={isAdmin}
        owned={Boolean(activeDollItem && userState.owned[activeDollItem.id])}
        wish={Boolean(activeDollItem && userState.wish[activeDollItem.id])}
        fav={Boolean(activeDollItem && userState.fav[activeDollItem.id])}
        inActiveGoal={Boolean(
          activeDollItem && goalProgress.targetIds.has(activeDollItem.id),
        )}
        activeGoal={activeGoal}
        customCoverPhotoId={
          (activeDollItem && userState.customCovers[activeDollItem.id]) || null
        }
        defaultBackdrop={preferences.defaultBackdrop}
        note={(activeDollItem && userState.notes[activeDollItem.id]) || ""}
        shopEnabled={userState.shop.enabled}
        displayStatus={
          activeDollItem
            ? getDollDisplayStatus(activeDollItem.id, userState.displayStatus)
            : "displayed"
        }
        shopPrice={
          activeDollItem ? userState.shopPrices[activeDollItem.id] : undefined
        }
        defaultDollPrice={userState.shop.defaultDollPrice}
        pointsBalance={userState.shop.pointsBalance}
        rotationStats={
          activeDollItem ? effectiveDollRotation[activeDollItem.id] : undefined
        }
        wishlistMeta={
          activeDollItem ? userState.wishlistMeta[activeDollItem.id] : undefined
        }
        suspended={imageFinderState.open}
        onClose={() => setActiveDoll(null)}
        onOpenDoll={(dollId) => handleOpenDoll(dollId, 0)}
        onAdminEdit={handleOpenAdminForDoll}
        onOpenImageFinder={handleOpenImageFinder}
        onStepDoll={handleStepDoll}
        onToggleOwned={toggleOwned}
        onToggleWish={toggleWish}
        onToggleFav={toggleFav}
        onToggleCustomGoal={toggleCustomGoalDoll}
        onChangeNote={changeNote}
        onChangeDisplayStatus={handleSetDisplayStatus}
        onChangeShopPrice={handleSetShopPrice}
        onBuyInShop={handleOpenSingleShopCheckout}
        onReturnToStorage={(dollId) => handleReturnDollsToStorage([dollId])}
        onUpdateWishlistMeta={handleUpdateWishlistMeta}
        onMarkAcquiredWithPurchase={handleOpenPurchaseForDoll}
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
        availableBrands={mergedBrands}
        onClose={() => setUploadModalOpen(false)}
        onUploadToDoll={handleUploadPhotosToDoll}
        onCreateCustomDoll={handleCreateCustomDoll}
        onDeletePhoto={handleDeleteUserPhoto}
        onOpenDollPhoto={handleOpenDollByUserPhoto}
        onOpenImageFinderForDoll={handleOpenImageFinder}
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
        coreCharacters={mergedCoreCharacters}
        brands={availableBrands}
        collectionsByName={collectionsByName}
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

      <AuthModal
        key={authFailure}
        initialError={authFailure}
        open={authModalOpen}
        supabaseConfigured={supabaseConfigured}
        onClose={() => { setAuthFailure(""); setAuthModalOpen(false); }}
        onAuthSuccess={showToast}
      />

      <QuickHelpModal
        open={helpModalOpen}
        shopEnabled={userState.shop.enabled}
        onClose={() => setHelpModalOpen(false)}
        onSelectSection={setSection}
        onOpenUploadPhotos={() => setUploadModalOpen(true)}
        onOpenGoalModal={() => setGoalModalOpen(true)}
        onOpenCollections={() => openCollectionsModal("library")}
      />

      <PreferencesModal
        open={prefsModalOpen}
        user={user}
        preferences={preferences}
        availableBrands={availableBrands}
        saving={savingPrefs}
        onPreviewTheme={setPreviewTheme}
        onClose={() => {
          setPreviewTheme(null);
          setPrefsModalOpen(false);
        }}
        onSave={handleSavePreferences}
        onSyncLocalToCloud={handleForceSyncToCloud}
        onSignOut={handleSignOut}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      <FiltersSheet
        open={filtersSheetOpen}
        filters={filters}
        totalItems={items.length}
        filteredCount={filteredItems.length}
        hasActiveFilters={hasActiveFilters}
        availableBrands={availableBrands}
        brandCounts={brandCounts}
        collectionsByName={collectionsByName}
        quickCoreCharacters={quickCoreCharacters}
        charCounts={charCounts}
        sortedChars={sortedChars}
        sortedLines={sortedLines}
        lineCounts={lineCounts}
        sortedProviders={sortedProviders}
        providerCounts={providerCounts}
        sortedGens={sortedGens}
        genCounts={genCounts}
        sortedYears={sortedYears}
        yearCounts={yearCounts}
        goalTotal={goalProgress.total}
        goalMissingCount={goalProgress.missingCount}
        goalOwnedCount={goalProgress.ownedCount}
        globalOwnedCount={globalOwnedCount}
        globalWishCount={globalWishCount}
        collectorCount={collectorCount}
        dollsWithUserPhotosCount={dollsWithUserPhotosCount}
        dollsWithoutPhotosCount={dollsWithoutPhotosCount}
        shopEnabled={userState.shop.enabled}
        displayedCount={displayedOwnedCount}
        storedCount={storedOwnedCount}
        cardMin={cardMin}
        variantDisplayMode={preferences.variantDisplayMode}
        onClose={() => setFiltersSheetOpen(false)}
        onChangeFilters={setFilters}
        onResetFilters={resetFilters}
        onChangeCardMin={setCardMin}
        onChangeVariantDisplayMode={handleChangeVariantDisplayMode}
      />

      <ToolsSheet
        open={toolsSheetOpen}
        user={user}
        greetingName={greetingName}
        onRename={handleRename}
        syncState={syncState}
        isAdmin={isAdmin}
        overridesCount={Object.keys(overrides).length}
        activeCollectionsCount={activeCollections.length}
        activeGoalName={activeGoal.name}
        goalPercent={goalProgress.percent}
        preferences={preferences}
        cardMin={cardMin}
        section={section}
        storedCount={storedOwnedCount}
        monthPurchasesCount={currentMonthPurchasesSummary.count}
        monthPurchasesTotal={currentMonthPurchasesSummary.total}
        shop={userState.shop}
        dailyClaimAvailable={dailyClaimInfo.canClaim}
        isPwaStandalone={pwa.isStandalone}
        canShowInstallUi={pwa.canShowInstallUi}
        isIOS={pwa.isIOS}
        isOnline={pwa.isOnline}
        onInstallPwa={() => {
          setToolsSheetOpen(false);
          void pwa.promptInstall();
        }}
        onClose={() => setToolsSheetOpen(false)}
        onSelectSection={setSection}
        onOpenHelp={() => setHelpModalOpen(true)}
        onOpenShopSettings={() => setShopSettingsOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenPreferences={() => setPrefsModalOpen(true)}
        onOpenGoalModal={() => setGoalModalOpen(true)}
        onOpenCollections={(tab) => openCollectionsModal(tab || "library")}
        onOpenAdmin={() => handleOpenAdminForDoll(null)}
        onOpenUploadPhotos={() => setUploadModalOpen(true)}
        onOpenImageFinder={() => handleOpenImageFinder(null)}
        onRandomItem={handleRandomPick}
        onExportBackup={() => void handleExport()}
        onTriggerImportBackup={() => importRef.current?.click()}
        onQuickThemeChange={handleQuickThemeChange}
        onChangeVariantDisplayMode={handleChangeVariantDisplayMode}
        onChangeCardMin={setCardMin}
        onForceSyncToCloud={handleForceSyncToCloud}
        onSignOut={handleSignOut}
      />

      <CollectionsModal
        open={collectionsModalOpen}
        initialTab={collectionsInitialTab}
        allCollections={allCollections}
        importedPacks={importedPacks}
        disabledCollectionIds={disabledCollectionIds}
        itemCountsByCollectionId={itemCountsByCollectionId}
        imageCountsByCollectionId={imageCountsByCollectionId}
        allItemsByCollectionId={allItemsByCollectionId}
        onClose={() => setCollectionsModalOpen(false)}
        onImportPacks={handleImportCollectionPacks}
        onToggleCollectionEnabled={handleToggleCollectionEnabled}
        onUpdateImportedMeta={handleUpdateImportedCollectionMeta}
        onDeleteImportedCollection={handleDeleteImportedCollection}
        onSelectCollectionFilter={(collectionName) =>
          setFilters((prev) => ({
            ...prev,
            brand: collectionName,
            provider: "all",
            generation: "all",
            year: "all",
            character: "all",
            line: "all",
          }))
        }
      />

      <RfidCheckoutModal
        open={Boolean(checkoutItems)}
        items={checkoutItems || []}
        shop={userState.shop}
        holderName={greetingName || "Coleccionista"}
        autoApproveReceipt={autoReceiptTx}
        onClose={() => {
          setCheckoutItems(null);
          setAutoReceiptTx(null);
        }}
        onApprovePurchase={handleApprovePurchase}
        onQuickLinkCard={handleQuickLinkCard}
        onOpenDoll={(dollId) => handleOpenDoll(dollId, 0)}
      />

      <ShopSettingsModal
        open={shopSettingsOpen}
        shop={userState.shop}
        holderName={greetingName || "Coleccionista"}
        onClose={() => setShopSettingsOpen(false)}
        onSaveShopConfig={handleSaveShopConfig}
        onAdjustPoints={handleAdjustPoints}
      />

      <WeightedRandomPickerModal
        open={randomPickerOpen}
        storedItems={storedOwnedItems}
        dollRotation={effectiveDollRotation}
        shop={userState.shop}
        shopPrices={userState.shopPrices}
        cartIds={cartIds}
        availableBrands={availableBrands}
        onClose={() => setRandomPickerOpen(false)}
        onOpenDoll={(dollId) => handleOpenDoll(dollId, 0)}
        onToggleCart={(dollId) =>
          setCartIds((prev) =>
            prev.includes(dollId)
              ? prev.filter((id) => id !== dollId)
              : [...prev, dollId],
          )
        }
        onCheckoutItem={(purchaseItem) => {
          setAutoReceiptTx(null);
          setCheckoutItems([purchaseItem]);
        }}
      />

      <AddPurchaseModal
        open={purchaseModalState.open}
        items={items}
        owned={userState.owned}
        wish={userState.wish}
        wishlistMeta={userState.wishlistMeta}
        purchases={userState.purchases}
        monthlyBudget={userState.monthlyBudget}
        availableBrands={availableBrands}
        editingPurchase={purchaseModalState.editing || null}
        prefillDoll={purchaseModalState.prefillDoll || null}
        prefillPrice={purchaseModalState.prefillPrice ?? null}
        defaultDate={purchaseModalState.defaultDate}
        onClose={() => setPurchaseModalState({ open: false })}
        onSavePurchase={handleSavePurchase}
        onDeletePurchase={handleDeletePurchase}
      />

      <ImageFinderModal
        open={imageFinderState.open}
        targetDoll={imageFinderTargetDoll}
        availableDolls={items}
        isAdmin={isAdmin}
        defaultSaveTarget={imageFinderState.defaultSaveTarget || "user"}
        saveMode="doll"
        onClose={() =>
          setImageFinderState((prev) => ({ ...prev, open: false }))
        }
        onSelectTargetDoll={(doll) =>
          setImageFinderState((prev) => ({ ...prev, dollId: doll.id }))
        }
        onImportFilesToDoll={handleUploadPhotosToDoll}
        onSaveUrlsToCatalog={handleSaveFinderUrlsToCatalog}
      />

      <div className={`toast ${toastVisible ? "show" : ""}`}>{toastMsg}</div>

      <PwaOverlays
        hasUpdate={pwa.hasUpdate}
        iosGuideOpen={pwa.iosGuideOpen}
        onApplyUpdate={pwa.applyUpdate}
        onCloseIosGuide={() => pwa.setIosGuideOpen(false)}
      />

      {showScrollTop && !anyOverlayOpen && (
        <button
          type="button"
          className={`scroll-top-fab ${
            section === "shop" && cartIds.length > 0 ? "with-dock" : ""
          }`}
          aria-label="Volver arriba"
          onClick={() => {
            triggerLightHaptic(5);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <ArrowUp size={18} />
        </button>
      )}

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="mobile-bottom-nav" aria-label="Navegación rápida móvil">
        <button
          type="button"
          className={`mob-nav-btn ${section === "catalog" && !toolsSheetOpen ? "active" : ""}`}
          aria-current={section === "catalog" ? "page" : undefined}
          onClick={() => {
            triggerLightHaptic(6);
            setSection("catalog");
            setFiltersSheetOpen(false);
            setToolsSheetOpen(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <span className="mob-nav-icon-wrap">
            <Compass size={19} />
          </span>
          <span>Explorar</span>
        </button>

        <button
          type="button"
          className={`mob-nav-btn ${section === "collection" && !toolsSheetOpen ? "active" : ""}`}
          aria-current={section === "collection" ? "page" : undefined}
          onClick={() => {
            triggerLightHaptic(6);
            setSection("collection");
            setFiltersSheetOpen(false);
            setToolsSheetOpen(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <span className="mob-nav-icon-wrap">
            <CheckCircle2 size={19} />
            {globalOwnedCount > 0 && (
              <span className="mob-nav-pct">{globalOwnedCount}</span>
            )}
          </span>
          <span>Colección</span>
        </button>

        <button
          type="button"
          className={`mob-nav-btn ${section === "wishlist" && !toolsSheetOpen ? "active" : ""}`}
          aria-current={section === "wishlist" ? "page" : undefined}
          onClick={() => {
            triggerLightHaptic(6);
            setSection("wishlist");
            setFiltersSheetOpen(false);
            setToolsSheetOpen(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <span className="mob-nav-icon-wrap">
            <Heart size={19} />
            {globalWishCount > 0 && (
              <span className="mob-nav-dot">{globalWishCount}</span>
            )}
          </span>
          <span>Wishlist</span>
        </button>

        {userState.shop.enabled ? (
          <button
            type="button"
            className={`mob-nav-btn ${
              (section === "shop" || section === "storage") && !toolsSheetOpen
                ? "active"
                : ""
            }`}
            aria-current={
              section === "shop" || section === "storage" ? "page" : undefined
            }
            onClick={() => {
              triggerLightHaptic(6);
              setSection("shop");
              setFiltersSheetOpen(false);
              setToolsSheetOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <span className="mob-nav-icon-wrap">
              <Store size={19} />
              {dailyClaimInfo.canClaim && <span className="mob-nav-dot">!</span>}
            </span>
            <span>Tienda</span>
          </button>
        ) : (
          <button
            type="button"
            className={`mob-nav-btn ${section === "purchases" && !toolsSheetOpen ? "active" : ""}`}
            aria-current={section === "purchases" ? "page" : undefined}
            onClick={() => {
              triggerLightHaptic(6);
              setSection("purchases");
              setFiltersSheetOpen(false);
              setToolsSheetOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <span className="mob-nav-icon-wrap">
              <CalendarDays size={19} />
              {currentMonthPurchasesSummary.count > 0 && (
                <span className="mob-nav-pct">
                  {currentMonthPurchasesSummary.count}
                </span>
              )}
            </span>
            <span>Compras</span>
          </button>
        )}

        <button
          type="button"
          className={`mob-nav-btn ${
            toolsSheetOpen ||
            helpModalOpen ||
            authModalOpen ||
            prefsModalOpen ||
            shopSettingsOpen ||
            purchaseModalState.open
              ? "active"
              : ""
          }`}
          onClick={() => {
            triggerLightHaptic(6);
            setToolsSheetOpen(true);
          }}
        >
          <span className="mob-nav-icon-wrap">
            {user ? <User size={19} /> : <Menu size={19} />}
            {pwa.canShowInstallUi && !pwa.bannerDismissed && (
              <span className="mob-nav-dot" title="App instalable">
                ↓
              </span>
            )}
          </span>
          <span>Menú</span>
        </button>
      </nav>
    </div>
  );
};

export default ArchiveApp;
