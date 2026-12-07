import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Camera,
  Download,
  Search,
  Shuffle,
  SlidersHorizontal,
  Target,
  Upload,
  X,
} from "lucide-react";
import type {
  CatalogData,
  CatalogImage,
  CollectionGoal,
  CustomDollRecord,
  DollItem,
  FiltersState,
  SortMode,
  StatusFilter,
  UserCollectionState,
  UserPhotoRecord,
  ViewMode,
} from "./types";
import {
  computeGoalProgress,
  fetchCatalog,
  formatReleaseDate,
  getBrandColor,
  getCharColor,
  getGoalTypeLabel,
  getItemYear,
  getReleaseSortKey,
  isCollectorItem,
  loadUserState,
  norm,
  parseUserState,
  saveUserState,
  STORAGE_KEY,
} from "./utils/catalog";
import {
  deleteUserPhoto,
  loadAllUserPhotos,
  processUploadedPhoto,
  replaceAllUserPhotos,
  sanitizeImportedPhotos,
  saveUserPhoto,
  saveUserPhotosBulk,
} from "./utils/photoStore";
import { DollCard } from "./components/DollCard";
import { DetailModal } from "./components/DetailModal";
import { GoalModal } from "./components/GoalModal";
import { CompareModal } from "./components/CompareModal";
import { UploadPhotosModal } from "./components/UploadPhotosModal";

const PAGE_SIZE = 72;

const CatalogViewer: React.FC<{ catalog: CatalogData }> = ({ catalog }) => {
  const storageKey = catalog.storageKey || STORAGE_KEY;

  useEffect(() => {
    document.title = `${catalog.title} · Catálogo`;
  }, [catalog.title]);

  const [userState, setUserState] = useState<UserCollectionState>(() =>
    loadUserState(catalog.coreCharacters, storageKey, catalog.brands),
  );
  const [userPhotos, setUserPhotos] = useState<UserPhotoRecord[]>([]);
  const [filters, setFilters] = useState<FiltersState>({
    query: "",
    brand: "all",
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
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparePhotoIndex, setComparePhotoIndex] = useState<
    Record<string, number>
  >({});
  const [compareOpen, setCompareOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastVisible, setToastVisible] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(
      () => setToastVisible(false),
      2600,
    );
  }, []);

  // Load persisted user photos from IndexedDB on mount
  useEffect(() => {
    let active = true;
    void loadAllUserPhotos().then((photos) => {
      if (active) setUserPhotos(photos);
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist user state to localStorage
  useEffect(() => {
    saveUserState(userState, storageKey);
  }, [userState, storageKey]);

  // Body scroll lock when any modal is open
  useEffect(() => {
    const anyModal = Boolean(
      activeDoll || goalModalOpen || compareOpen || uploadModalOpen,
    );
    document.body.style.overflow = anyModal ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [activeDoll, goalModalOpen, compareOpen, uploadModalOpen]);

  // Global keyboard shortcuts (Escape & /)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if (e.key === "Escape") {
        if (compareOpen) setCompareOpen(false);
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
        !uploadModalOpen
      ) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeDoll, goalModalOpen, compareOpen, uploadModalOpen]);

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

  // Merge catalog items + custom dolls + user uploaded photos & custom covers
  const items = useMemo<DollItem[]>(() => {
    const mergedCatalog: DollItem[] = catalog.items.map((item) => {
      const extraPhotos = photosByDollId.get(item.id) || [];
      const extraImages: CatalogImage[] = extraPhotos.map((p) => ({
        src: p.dataUrl,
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
        cover: coverRecord ? coverRecord.thumbUrl || coverRecord.dataUrl : item.cover,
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
  }, [catalog.items, photosByDollId, userState.customCovers, userState.customDolls]);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  const totalImagesAll = useMemo(
    () => items.reduce((acc, item) => acc + item.count, 0),
    [items],
  );

  // Derived brand, generation, year, character, and line metadata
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
    genCounts,
    yearCounts,
    sortedChars,
    sortedLines,
    sortedGens,
    sortedYears,
  } = useMemo(() => {
    const cMap = new Map<string, number>();
    const lMap = new Map<string, number>();
    const gMap = new Map<string, number>();
    const yMap = new Map<string, number>();
    for (const item of brandScopedItems) {
      cMap.set(item.character, (cMap.get(item.character) || 0) + 1);
      lMap.set(item.line, (lMap.get(item.line) || 0) + 1);
      if (item.generation) {
        gMap.set(item.generation, (gMap.get(item.generation) || 0) + 1);
      }
      const itemYr = getItemYear(item);
      if (itemYr) {
        const yStr = String(itemYr);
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
    const genOrder = ["G1", "G2", "G3", "Collector", "Skullector", "Bratz (2001–2009)", "Bratz (2010–2016)", "Bratz (2021–2026)"];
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
      genCounts: gMap,
      yearCounts: yMap,
      sortedChars: sChars,
      sortedLines: sLines,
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

  // Active collection goal + progress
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
      if (filters.brand !== "all" && item.brand !== filters.brand) {
        return false;
      }
      if (
        filters.generation !== "all" &&
        item.generation !== filters.generation
      ) {
        return false;
      }
      if (filters.year !== "all" && String(getItemYear(item) || "") !== filters.year) {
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
          if (!(photosByDollId.get(item.id)?.length)) return false;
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
        const relLabel = formatReleaseDate(item.releaseDate, item.year);
        const hay = norm(
          `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${item.generation || ""} ${item.year || ""} ${item.releaseDate || ""} ${relLabel} ${item.type} ${item.badges.join(" ")} ${userState.notes[item.id] || ""} ${captions}`,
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
            getReleaseSortKey(b, "desc").localeCompare(
              getReleaseSortKey(a, "desc"),
            ) || a.title.localeCompare(b.title, "es")
          );
        case "year-asc":
          return (
            getReleaseSortKey(a, "asc").localeCompare(
              getReleaseSortKey(b, "asc"),
            ) || a.title.localeCompare(b.title, "es")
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

  // Reset pagination whenever filter result changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filters]);

  // Progressive infinite scroll for large catalogs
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
            ? getItemYear(item)
              ? String(getItemYear(item))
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

    // Slice rendered cards progressively across groups so DOM stays lightweight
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
  const toggleOwned = useCallback((id: string) => {
    setUserState((prev) => {
      const nextOwned = { ...prev.owned };
      const nextWish = { ...prev.wish };
      if (nextOwned[id]) {
        delete nextOwned[id];
      } else {
        nextOwned[id] = true;
        delete nextWish[id];
      }
      return { ...prev, owned: nextOwned, wish: nextWish };
    });
  }, []);

  const toggleWish = useCallback((id: string) => {
    setUserState((prev) => {
      const nextWish = { ...prev.wish };
      if (nextWish[id]) delete nextWish[id];
      else nextWish[id] = true;
      return { ...prev, wish: nextWish };
    });
  }, []);

  const toggleFav = useCallback((id: string) => {
    setUserState((prev) => {
      const nextFav = { ...prev.fav };
      if (nextFav[id]) delete nextFav[id];
      else nextFav[id] = true;
      return { ...prev, fav: nextFav };
    });
  }, []);

  const toggleCustomGoalDoll = useCallback((dollId: string) => {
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
      return { ...prev, goals };
    });
  }, []);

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

  const changeNote = useCallback((id: string, value: string) => {
    setUserState((prev) => {
      const nextNotes = { ...prev.notes };
      if (value.trim()) nextNotes[id] = value;
      else delete nextNotes[id];
      return { ...prev, notes: nextNotes };
    });
  }, []);

  // User photo upload & management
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
          // Skip unreadable files
        }
      }

      if (!processed.length) {
        showToast("No se pudieron procesar las imágenes seleccionadas");
        return 0;
      }

      await saveUserPhotosBulk(processed);
      setUserPhotos((prev) => [...prev, ...processed]);

      if (options?.markOwned || options?.setAsCover) {
        setUserState((prev) => {
          const nextOwned = { ...prev.owned };
          const nextWish = { ...prev.wish };
          const nextCovers = { ...prev.customCovers };
          if (options.markOwned) {
            nextOwned[dollId] = true;
            delete nextWish[dollId];
          }
          if (options.setAsCover && processed[0]) {
            nextCovers[dollId] = processed[0].id;
          }
          return {
            ...prev,
            owned: nextOwned,
            wish: nextWish,
            customCovers: nextCovers,
          };
        });
      }

      showToast(
        `${processed.length} ${
          processed.length === 1 ? "foto guardada" : "fotos guardadas"
        } ✓`,
      );
      return processed.length;
    },
    [showToast],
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

      await saveUserPhotosBulk(processed);
      setUserPhotos((prev) => [...prev, ...processed]);

      const record: CustomDollRecord = {
        id: dollId,
        title: payload.title,
        character: payload.character,
        line: payload.line,
        type: "Mi Muñeca",
        createdAt: new Date().toISOString(),
      };

      setUserState((prev) => {
        const nextNotes = { ...prev.notes };
        if (payload.note) nextNotes[dollId] = payload.note;
        return {
          ...prev,
          owned: { ...prev.owned, [dollId]: true },
          notes: nextNotes,
          customDolls: [...prev.customDolls, record],
        };
      });

      showToast(`"${payload.title}" añadida a tu galería ✓`);
      return dollId;
    },
    [showToast],
  );

  const handleDeleteUserPhoto = useCallback(
    (photoId: string) => {
      void deleteUserPhoto(photoId);
      setUserPhotos((prev) => prev.filter((p) => p.id !== photoId));
      setUserState((prev) => {
        const nextCovers = { ...prev.customCovers };
        for (const [dId, cId] of Object.entries(nextCovers)) {
          if (cId === photoId) delete nextCovers[dId];
        }
        return { ...prev, customCovers: nextCovers };
      });
      showToast("Foto eliminada");
    },
    [showToast],
  );

  const handleUpdateUserPhotoCaption = useCallback(
    (photoId: string, caption: string) => {
      setUserPhotos((prev) =>
        prev.map((p) => {
          if (p.id !== photoId) return p;
          const updated = { ...p, caption };
          void saveUserPhoto(updated);
          return updated;
        }),
      );
    },
    [],
  );

  const handleSetCustomCover = useCallback(
    (dollId: string, photoId: string | null) => {
      setUserState((prev) => {
        const nextCovers = { ...prev.customCovers };
        if (photoId) nextCovers[dollId] = photoId;
        else delete nextCovers[dollId];
        return { ...prev, customCovers: nextCovers };
      });
      showToast(
        photoId
          ? "Tu foto ahora es la portada en la galería ✓"
          : "Portada oficial restaurada",
      );
    },
    [showToast],
  );

  const handleDeleteCustomDoll = useCallback(
    (dollId: string) => {
      const photosToRemove = userPhotos.filter((p) => p.dollId === dollId);
      for (const p of photosToRemove) {
        void deleteUserPhoto(p.id);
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
    [userPhotos, showToast],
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

  const handleUpdateGoal = useCallback((updated: CollectionGoal) => {
    setUserState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === updated.id ? updated : g)),
    }));
  }, []);

  const handleCreateGoal = useCallback(
    (created: CollectionGoal) => {
      setUserState((prev) => ({
        ...prev,
        goals: [...prev.goals, created],
        activeGoalId: created.id,
      }));
      showToast(`Objetivo "${created.name}" creado ✓`);
    },
    [showToast],
  );

  const handleDeleteGoal = useCallback(
    (goalId: string) => {
      setUserState((prev) => {
        if (prev.goals.length <= 1) return prev;
        const remaining = prev.goals.filter((g) => g.id !== goalId);
        const nextActive =
          prev.activeGoalId === goalId ? remaining[0].id : prev.activeGoalId;
        return { ...prev, goals: remaining, activeGoalId: nextActive };
      });
      showToast("Objetivo eliminado");
    },
    [showToast],
  );

  const handleExport = () => {
    const bundle = {
      ...userState,
      userPhotos,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mi_coleccion_bratz_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    showToast(
      userPhotos.length
        ? `Exportado con objetivos y ${userPhotos.length} fotos propias ✓`
        : "Colección y objetivos exportados en JSON ✓",
    );
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = JSON.parse(String(reader.result)) as Record<string, unknown>;
        const parsed = parseUserState(raw, catalog.coreCharacters, catalog.brands);
        setUserState(parsed);
        if (Array.isArray(raw.userPhotos)) {
          const importedPhotos = sanitizeImportedPhotos(raw.userPhotos);
          await replaceAllUserPhotos(importedPhotos);
          setUserPhotos(importedPhotos);
          showToast(
            `Respaldo importado con ${importedPhotos.length} fotos propias ✓`,
          );
        } else {
          showToast("Respaldo importado correctamente ✓");
        }
      } catch {
        showToast("Archivo JSON no válido");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  };

  const resetFilters = () => {
    setFilters((prev) => ({
      ...prev,
      query: "",
      brand: "all",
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
      filters.generation !== "all" ||
      filters.year !== "all" ||
      filters.character !== "all" ||
      filters.line !== "all" ||
      filters.status !== "all",
  );

  const totalFilteredPhotos = useMemo(
    () => filteredItems.reduce((acc, i) => acc + i.count, 0),
    [filteredItems],
  );

  const showGoalBadgesOnCards = activeGoal.type !== "all";
  const isCustomGoal = activeGoal.type === "custom";

  const activeDollItem = activeDoll ? itemById.get(activeDoll.id) || null : null;
  const compareItems = useMemo(
    () =>
      compareIds
        .map((id) => itemById.get(id))
        .filter((x): x is DollItem => Boolean(x)),
    [compareIds, itemById],
  );

  return (
    <div
      className="app-shell"
      style={{ "--card-min": `${cardMin}px` } as React.CSSProperties}
    >
      {/* HERO */}
      <header className="hero">
        <div className="hero-top">
          <div className="brand-wrap">
            <span className="eyebrow">
              {catalog.eyebrow ||
                (catalog.mode === "remote"
                  ? "REGISTRO DE COLECCIONES · CATÁLOGO ONLINE"
                  : "ARCHIVO PERSONAL · CATÁLOGO OFFLINE")}
            </span>
            <h1>{catalog.title}</h1>
            <p className="hero-sub">
              {catalog.subtitle ? (
                catalog.subtitle
              ) : (
                <>
                  Actualizado el {catalog.generatedAt} · {items.length}{" "}
                  productos y {totalImagesAll} fotos
                  {userPhotos.length > 0 ? ` (${userPhotos.length} tuyas)` : ""}{" "}
                  {catalog.mode === "remote"
                    ? "cargadas desde sus URLs originales"
                    : "listas sin conexión"}
                </>
              )}
            </p>
          </div>
          <div className="hero-actions">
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
              title="Exportar tu checklist, notas, objetivos y tus fotos"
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
                <span className="stat-sub">+{userPhotos.length} propias</span>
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

          {/* ACTIVE GOAL CARD */}
          <div className="stat-card goal-hero-card">
            <div className="goal-hero-top">
              <div className="goal-hero-title">
                <Target size={15} className="goal-hero-icon" />
                <select
                  className="goal-inline-select"
                  aria-label="Cambiar objetivo activo"
                  value={activeGoal.id}
                  onChange={(e) =>
                    setUserState((prev) => ({
                      ...prev,
                      activeGoalId: e.target.value,
                    }))
                  }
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
                    ? "Completado"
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
              style={{ "--brand-color": "#181513" } as React.CSSProperties}
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  brand: "all",
                  generation: "all",
                  year: "all",
                  character: "all",
                  line: "all",
                }))
              }
            >
              Todas las colecciones{" "}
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
                    generation: "all",
                    year: "all",
                    character: "all",
                    line: "all",
                  }))
                }
              >
                <span className="chip-dot" />
                {b} <span className="chip-count">{brandCounts.get(b) || 0}</span>
              </button>
            ))}
          </div>
        )}

        <div className="toolbar-row">
          <div className="search-box">
            <Search size={15} className="search-icon" />
            <input
              ref={searchRef}
              type="search"
              value={filters.query}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, query: e.target.value }))
              }
              placeholder="Buscar muñeca, personaje, línea, notas o pie de foto... (atajo /)"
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
              En mi objetivo ({goalProgress.total})
            </option>
            <option value="goal-missing">
              Faltan del objetivo ({goalProgress.missingCount})
            </option>
            <option value="goal-owned">
              Conseguidas del objetivo ({goalProgress.ownedCount})
            </option>
            <option value="with-photos">
              Con mis fotos ({dollsWithUserPhotosCount})
            </option>
            <option value="owned">En mi colección ({globalOwnedCount})</option>
            <option value="wish">En mi Wishlist ({globalWishCount})</option>
            <option value="fav">Favoritas</option>
            <option value="missing">Me faltan (global)</option>
            <option value="collector">Solo Collector ({collectorCount})</option>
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
              <option value="year-desc">Fecha: Más recientes</option>
            )}
            {sortedYears.length > 0 && (
              <option value="year-asc">Fecha: Más antiguos</option>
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

        {/* QUICK CHIPS */}
        <div className="chips-row">
          <button
            type="button"
            className={`chip ${
              filters.character === "all" && filters.status === "all"
                ? "active"
                : ""
            }`}
            style={{ "--chip-accent": "#181513" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                character: "all",
                status: "all",
              }))
            }
          >
            Todas <span className="chip-count">{items.length}</span>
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
            style={{ "--chip-accent": "#24537a" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                status: prev.status === "goal-all" ? "all" : "goal-all",
              }))
            }
          >
            <span className="chip-dot" />
            Mi objetivo{" "}
            <span className="chip-count">
              {goalProgress.ownedCount}/{goalProgress.total}
            </span>
          </button>

          <button
            type="button"
            className={`chip ${
              filters.status === "with-photos" ? "active" : ""
            }`}
            style={{ "--chip-accent": "#b81d5b" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                status:
                  prev.status === "with-photos" ? "all" : "with-photos",
              }))
            }
          >
            <span className="chip-dot" />
            Mis fotos{" "}
            <span className="chip-count">{dollsWithUserPhotosCount}</span>
          </button>

          <button
            type="button"
            className={`chip ${filters.status === "collector" ? "active" : ""}`}
            style={{ "--chip-accent": "#57504a" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                status: prev.status === "collector" ? "all" : "collector",
              }))
            }
          >
            <span className="chip-dot" />
            Collector{" "}
            <span className="chip-count">{collectorCount}</span>
          </button>

          <button
            type="button"
            className={`chip ${filters.status === "owned" ? "active" : ""}`}
            style={{ "--chip-accent": "#1d6b4c" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                status: prev.status === "owned" ? "all" : "owned",
              }))
            }
          >
            <span className="chip-dot" />
            La tengo{" "}
            <span className="chip-count">{globalOwnedCount}</span>
          </button>

          <button
            type="button"
            className={`chip ${filters.status === "wish" ? "active" : ""}`}
            style={{ "--chip-accent": "#b81d5b" } as React.CSSProperties}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                status: prev.status === "wish" ? "all" : "wish",
              }))
            }
          >
            <span className="chip-dot" />
            Wishlist{" "}
            <span className="chip-count">{globalWishCount}</span>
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
              · Pulsa ◎ en cualquier tarjeta para añadir o quitar de "
              {activeGoal.name}"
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
        {!filteredItems.length ? (
          <div className="empty-state">
            <Search size={28} color="#8a8178" />
            <h3>
              {items.length === 0
                ? "Catálogo sin productos todavía"
                : "No hay muñecas que coincidan"}
            </h3>
            <p>
              {items.length === 0
                ? "Copia tu catálogo JSON en public/catalog.json o añade tus propias muñecas desde el botón de subir fotos."
                : "Prueba quitando algún filtro, ajustando tu objetivo de colección o subiendo tus propias fotos."}
            </p>
            <div
              style={{
                display: "flex",
                gap: 10,
                justifyContent: "center",
                flexWrap: "wrap",
              }}
            >
              {items.length > 0 && (
                <button
                  type="button"
                  className="btn btn-pink"
                  onClick={resetFilters}
                >
                  Mostrar toda la colección
                </button>
              )}
              <button
                type="button"
                className={items.length === 0 ? "btn btn-pink" : "btn btn-ghost"}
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
                    {filters.view === "character" && (
                      <span
                        className="chip-dot"
                        style={
                          {
                            "--chip-accent": getCharColor(key),
                            width: 10,
                            height: 10,
                          } as React.CSSProperties
                        }
                      />
                    )}
                    {key}{" "}
                    <span className="group-badge">{totalInGroup}</span>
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
              showToast("Selecciona al menos 2 muñecas (botón ⇄) para comparar");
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
        note={(activeDollItem && userState.notes[activeDollItem.id]) || ""}
        onClose={() => setActiveDoll(null)}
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
        onSelectGoal={(goalId) =>
          setUserState((prev) => ({ ...prev, activeGoalId: goalId }))
        }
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

      <div className={`toast ${toastVisible ? "show" : ""}`}>{toastMsg}</div>
    </div>
  );
};

export const App: React.FC = () => {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    void fetchCatalog()
      .then((data) => {
        if (active) setCatalog(data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message =
          err instanceof Error
            ? err.message
            : "No se pudo cargar public/catalog.json";
        setError(message);
      });
    return () => {
      active = false;
    };
  }, [reloadToken]);

  if (error) {
    return (
      <div className="app-shell">
        <div className="empty-state" style={{ marginTop: 48 }}>
          <h3>No se pudo cargar el catálogo</h3>
          <p>{error}</p>
          <button
            type="button"
            className="btn btn-pink"
            onClick={() => setReloadToken((n) => n + 1)}
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (!catalog) {
    return (
      <div className="app-shell">
        <div className="empty-state" style={{ marginTop: 48 }}>
          <h3>Cargando catálogo…</h3>
          <p>Leyendo public/catalog.json</p>
        </div>
      </div>
    );
  }

  return (
    <CatalogViewer
      key={catalog.storageKey || STORAGE_KEY}
      catalog={catalog}
    />
  );
};

export default App;
