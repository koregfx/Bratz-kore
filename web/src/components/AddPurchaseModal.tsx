"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Heart,
  Layers,
  MoreHorizontal,
  Package,
  PackagePlus,
  Palette,
  Receipt,
  Search,
  Sparkles,
  Store,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type {
  DollItem,
  MonthlyPurchaseRecord,
  PurchaseCondition,
  WishlistItemMeta,
} from "@/types";
import { dollMatcher, norm } from "@/utils/catalog";
import {
  formatCurrency,
  formatShortPurchaseDate,
  getMergedStoreOptions,
  getMonthIndexFromDate,
  getMonthKeyFromDate,
  getPurchaseConditionLabel,
  getRelativeDateKey,
  getWishlistPriorityMeta,
  getYearFromDate,
  MONTH_NAMES_ES,
  MONTH_SHORT_ES,
  parsePurchasePriceInput,
  STORE_PRESETS,
} from "@/utils/purchases";
import { getLocalDateKey } from "@/utils/shop";

interface AddPurchaseModalProps {
  open: boolean;
  items: DollItem[];
  owned: Record<string, boolean>;
  wish: Record<string, boolean>;
  wishlistMeta?: Record<string, WishlistItemMeta>;
  purchases?: MonthlyPurchaseRecord[];
  monthlyBudget?: number | null;
  availableBrands?: string[];
  editingPurchase?: MonthlyPurchaseRecord | null;
  prefillDoll?: DollItem | null;
  prefillPrice?: number | null;
  defaultDate?: string;
  onClose: () => void;
  onSavePurchase: (
    record: MonthlyPurchaseRecord,
    options: { markOwned?: boolean },
  ) => void;
  onDeletePurchase?: (purchaseId: string) => void;
}

type PickerScope = "all" | "wish" | "missing";

const CONDITIONS: {
  id: PurchaseCondition;
  label: string;
  Icon: React.ComponentType<{ size?: number }>;
}[] = [
  { id: "new_box", label: "En caja (NIB)", Icon: Package },
  { id: "complete", label: "Completa", Icon: Sparkles },
  { id: "loose", label: "Suelta", Icon: Tag },
  { id: "custom", label: "Custom", Icon: Palette },
  { id: "other", label: "Otro", Icon: MoreHorizontal },
];

const CUSTOM_TEMPLATES = [
  "Lote de muñecas",
  "Ropa y accesorios",
  "Playset / Mobiliario",
  "Custom / OOAK",
];

function getCurrencySymbol(currency = "EUR"): string {
  switch (currency.toUpperCase()) {
    case "USD":
      return "$";
    case "GBP":
      return "£";
    default:
      return "€";
  }
}

function isCoarsePointer(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

export const AddPurchaseModal: React.FC<AddPurchaseModalProps> = ({
  open,
  items,
  owned,
  wish,
  wishlistMeta,
  purchases = [],
  monthlyBudget = null,
  availableBrands,
  editingPurchase = null,
  prefillDoll = null,
  prefillPrice = null,
  defaultDate,
  onClose,
  onSavePurchase,
  onDeletePurchase,
}) => {
  const [customMode, setCustomMode] = useState(false);
  const [selectedDollId, setSelectedDollId] = useState<string>("");
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerScope, setPickerScope] = useState<PickerScope>("all");
  const [pickerBrand, setPickerBrand] = useState<string>("all");
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedBatchCount, setSavedBatchCount] = useState(0);

  const [title, setTitle] = useState("");
  const [brand, setBrand] = useState("");
  const [price, setPrice] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(getLocalDateKey());
  const [store, setStore] = useState("");
  const [condition, setCondition] = useState<PurchaseCondition>("complete");
  const [note, setNote] = useState("");
  const [markOwned, setMarkOwned] = useState(true);

  const ownedRef = useRef(owned);
  ownedRef.current = owned;
  const wishlistMetaRef = useRef(wishlistMeta);
  wishlistMetaRef.current = wishlistMeta;

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);
  const pickerListRef = useRef<HTMLDivElement | null>(null);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  const indexedItems = useMemo(
    () =>
      items.map((item) => ({
        item,
        normTitle: norm(item.title),
        hay: norm(
          `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${item.year || ""}`,
        ),
      })),
    [items],
  );

  const brandOptions = useMemo(() => {
    if (availableBrands && availableBrands.length > 0) return availableBrands;
    const set = new Set<string>();
    for (const item of items) {
      if (item.brand) set.add(item.brand);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "es"));
  }, [availableBrands, items]);

  const wishlistCount = useMemo(
    () => items.reduce((acc, item) => acc + (wish[item.id] ? 1 : 0), 0),
    [items, wish],
  );

  const purchasedDollIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of purchases) {
      if (p.dollId) set.add(p.dollId);
    }
    return set;
  }, [purchases]);

  const mergedStoreOptions = useMemo(
    () => getMergedStoreOptions(purchases, STORE_PRESETS, 4),
    [purchases],
  );

  useEffect(() => {
    if (!open) return;

    setPickerQuery("");
    setPickerScope("all");
    setPickerBrand("all");
    setVisibleLimit(50);
    setHighlightedIdx(0);
    setMobilePickerOpen(false);
    setConfirmDelete(false);
    setValidationError(null);
    setSavedBatchCount(0);

    if (editingPurchase) {
      setCustomMode(!editingPurchase.dollId);
      setSelectedDollId(editingPurchase.dollId || "");
      setTitle(editingPurchase.title);
      setBrand(editingPurchase.brand || "");
      setPrice(String(editingPurchase.price));
      setPurchaseDate(editingPurchase.purchaseDate);
      setStore(editingPurchase.store || "");
      setCondition(editingPurchase.condition || "complete");
      setNote(editingPurchase.note || "");
      setMarkOwned(false);
    } else if (prefillDoll) {
      setCustomMode(false);
      setSelectedDollId(prefillDoll.id);
      setTitle(prefillDoll.title);
      setBrand(prefillDoll.brand || "");
      const metaTarget = wishlistMetaRef.current?.[prefillDoll.id]?.targetPrice;
      const initialPrice =
        typeof prefillPrice === "number" && Number.isFinite(prefillPrice)
          ? String(prefillPrice)
          : typeof metaTarget === "number" && Number.isFinite(metaTarget)
            ? String(metaTarget)
            : "";
      setPrice(initialPrice);
      setPurchaseDate(defaultDate || getLocalDateKey());
      setStore("");
      setCondition("complete");
      setNote("");
      setMarkOwned(!ownedRef.current[prefillDoll.id]);
    } else {
      setCustomMode(false);
      setSelectedDollId("");
      setTitle("");
      setBrand("");
      setPrice("");
      setPurchaseDate(defaultDate || getLocalDateKey());
      setStore("");
      setCondition("complete");
      setNote("");
      setMarkOwned(true);
    }

    if (isCoarsePointer()) return;
    const timer = window.setTimeout(() => {
      if (editingPurchase || prefillDoll) {
        priceInputRef.current?.focus();
        priceInputRef.current?.select();
      } else {
        searchInputRef.current?.focus();
      }
    }, 45);
    return () => window.clearTimeout(timer);
  }, [
    open,
    editingPurchase?.id,
    prefillDoll?.id,
    prefillPrice,
    defaultDate,
  ]);

  const pickerMatches = useMemo(() => {
    const qNorm = norm(pickerQuery.trim());
    const matches = dollMatcher(qNorm);
    const wishlistMatches: (typeof indexedItems)[number][] = [];
    const catalogMatches: (typeof indexedItems)[number][] = [];

    for (const entry of indexedItems) {
      const { item } = entry;
      if (pickerScope === "wish" && !wish[item.id]) continue;
      if (pickerScope === "missing" && owned[item.id]) continue;
      if (pickerBrand !== "all" && (item.brand || "") !== pickerBrand) continue;

      if (!matches(entry.hay)) {
        continue;
      }

      if (wish[item.id]) wishlistMatches.push(entry);
      else catalogMatches.push(entry);
    }

    wishlistMatches.sort((a, b) => {
      const rankDiff =
        getWishlistPriorityMeta(wishlistMeta?.[a.item.id]?.priority).rank -
        getWishlistPriorityMeta(wishlistMeta?.[b.item.id]?.priority).rank;
      if (rankDiff !== 0) return rankDiff;
      if (qNorm) {
        const aStarts = a.normTitle.startsWith(qNorm) ? 0 : 1;
        const bStarts = b.normTitle.startsWith(qNorm) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
      }
      return 0;
    });

    if (qNorm) {
      catalogMatches.sort((a, b) => {
        const aScore = a.normTitle.startsWith(qNorm)
          ? 0
          : a.normTitle.includes(qNorm)
            ? 1
            : 2;
        const bScore = b.normTitle.startsWith(qNorm)
          ? 0
          : b.normTitle.includes(qNorm)
            ? 1
            : 2;
        return aScore - bScore;
      });
    }

    return [...wishlistMatches, ...catalogMatches].map((entry) => entry.item);
  }, [indexedItems, wish, owned, wishlistMeta, pickerScope, pickerBrand, pickerQuery]);

  const totalMatches = pickerMatches.length;
  const visibleResults = useMemo(
    () => pickerMatches.slice(0, visibleLimit),
    [pickerMatches, visibleLimit],
  );

  const clampedHighlightIdx =
    visibleResults.length > 0
      ? Math.min(highlightedIdx, visibleResults.length - 1)
      : -1;

  if (!open) return null;

  const selectedDoll = selectedDollId
    ? itemById.get(selectedDollId) || null
    : null;
  const selectedWishMeta = selectedDoll ? wishlistMeta?.[selectedDoll.id] : undefined;
  const hasActivePickerFilters =
    pickerQuery.trim().length > 0 ||
    pickerScope !== "all" ||
    pickerBrand !== "all";

  const parsedPrice = parsePurchasePriceInput(price);
  const currency = editingPurchase?.currency || "EUR";
  const currencySymbol = getCurrencySymbol(currency);

  const effectiveDate = purchaseDate || getLocalDateKey();
  const todayKey = getRelativeDateKey(0);
  const yesterdayKey = getRelativeDateKey(-1);

  const destMonthIdx = getMonthIndexFromDate(effectiveDate);
  const destYear = getYearFromDate(effectiveDate);
  const destMonthKey = getMonthKeyFromDate(effectiveDate);
  const destMonthLabel = `${MONTH_NAMES_ES[destMonthIdx]} ${destYear}`;
  const destMonthShort = `${MONTH_SHORT_ES[destMonthIdx]} ${destYear}`;

  const existingMonthSpend = purchases.reduce((sum, p) => {
    if (p.id === editingPurchase?.id) return sum;
    if (getMonthKeyFromDate(p.purchaseDate) !== destMonthKey) return sum;
    return sum + p.price;
  }, 0);
  const projectedMonthSpend =
    Math.round((existingMonthSpend + (parsedPrice ?? 0)) * 100) / 100;

  let budgetTone: "tone-ok" | "tone-warn" | "tone-over" | null = null;
  if (monthlyBudget !== null && monthlyBudget > 0) {
    const ratio = projectedMonthSpend / monthlyBudget;
    budgetTone = ratio > 1 ? "tone-over" : ratio >= 0.85 ? "tone-warn" : "tone-ok";
  }

  const handleSelectDoll = (doll: DollItem) => {
    setCustomMode(false);
    setSelectedDollId(doll.id);
    setTitle(doll.title);
    setBrand(doll.brand || "");
    setValidationError(null);
    setMobilePickerOpen(false);
    if (!editingPurchase) {
      setMarkOwned(!ownedRef.current[doll.id]);
    }
    const targetPrice = wishlistMeta?.[doll.id]?.targetPrice;
    const willAutoFillPrice =
      price.trim() === "" &&
      typeof targetPrice === "number" &&
      Number.isFinite(targetPrice);
    if (willAutoFillPrice) {
      setPrice(String(targetPrice));
    }
    if (!isCoarsePointer() && (price.trim() === "" || willAutoFillPrice)) {
      window.setTimeout(() => {
        priceInputRef.current?.focus();
        if (willAutoFillPrice) priceInputRef.current?.select();
      }, 30);
    }
  };

  const handleUnlinkDoll = () => {
    setSelectedDollId("");
    setMobilePickerOpen(true);
    if (!isCoarsePointer()) {
      window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 30);
    }
  };

  const handleSwitchToCustomWithQuery = () => {
    const seedTitle = pickerQuery.trim();
    setCustomMode(true);
    setSelectedDollId("");
    if (seedTitle) setTitle(seedTitle);
    if (pickerBrand !== "all") setBrand(pickerBrand);
    setValidationError(null);
    if (!isCoarsePointer()) {
      window.setTimeout(() => {
        if (seedTitle) priceInputRef.current?.focus();
        else titleInputRef.current?.focus();
      }, 30);
    }
  };

  const resetPickerFilters = () => {
    setPickerQuery("");
    setPickerScope("all");
    setPickerBrand("all");
    setVisibleLimit(50);
    setHighlightedIdx(0);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      if (visibleResults.length === 0) return;
      e.preventDefault();
      const nextIdx = Math.min(visibleResults.length - 1, clampedHighlightIdx + 1);
      setHighlightedIdx(nextIdx);
      const row = pickerListRef.current?.querySelectorAll<HTMLElement>(
        "[data-picker-row='true']",
      )[nextIdx];
      row?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "ArrowUp") {
      if (visibleResults.length === 0) return;
      e.preventDefault();
      const nextIdx = Math.max(0, clampedHighlightIdx - 1);
      setHighlightedIdx(nextIdx);
      const row = pickerListRef.current?.querySelectorAll<HTMLElement>(
        "[data-picker-row='true']",
      )[nextIdx];
      row?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (visibleResults.length > 0 && clampedHighlightIdx >= 0) {
        handleSelectDoll(visibleResults[clampedHighlightIdx]);
      }
      return;
    }
    if (e.key === "Escape" && pickerQuery.trim()) {
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopPropagation();
      setPickerQuery("");
      setVisibleLimit(50);
      setHighlightedIdx(0);
    }
  };

  const savePurchase = (keepOpen: boolean) => {
    const cleanTitle = title.trim() || selectedDoll?.title || "";
    if (!cleanTitle) {
      setValidationError(
        "Escribe un nombre para la muñeca o compra antes de guardar.",
      );
      titleInputRef.current?.focus();
      return;
    }

    if (price.trim() === "") {
      setValidationError(
        "Introduce el precio pagado (usa 0 € si fue un regalo o intercambio).",
      );
      priceInputRef.current?.focus();
      return;
    }

    if (parsedPrice === null) {
      setValidationError(
        "Introduce un importe válido (por ejemplo 35 o 35,50).",
      );
      priceInputRef.current?.focus();
      priceInputRef.current?.select();
      return;
    }

    setValidationError(null);
    const linked = !customMode && selectedDoll ? selectedDoll : null;

    const record: MonthlyPurchaseRecord = {
      id:
        editingPurchase?.id ||
        `pur-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dollId: linked?.id || editingPurchase?.dollId,
      title: cleanTitle,
      brand: linked?.brand || brand.trim() || editingPurchase?.brand || undefined,
      character: linked?.character || editingPurchase?.character,
      line: linked?.line || editingPurchase?.line,
      cover: linked?.cover || editingPurchase?.cover,
      price: parsedPrice,
      currency,
      purchaseDate: effectiveDate,
      store: store.trim() || undefined,
      condition,
      note: note.trim() || undefined,
      createdAt: editingPurchase?.createdAt || new Date().toISOString(),
    };

    onSavePurchase(record, {
      markOwned: Boolean(linked && markOwned),
    });

    if (keepOpen) {
      setSelectedDollId("");
      setTitle("");
      setBrand("");
      setPrice("");
      setNote("");
      setMarkOwned(true);
      setValidationError(null);
      setMobilePickerOpen(false);
      setSavedBatchCount((c) => c + 1);
      if (!isCoarsePointer()) {
        window.setTimeout(() => {
          if (customMode) titleInputRef.current?.focus();
          else searchInputRef.current?.focus();
        }, 30);
      }
      return;
    }

    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    savePurchase(false);
  };

  const handleStorePresetClick = (preset: string) => {
    const nextStore = store === preset ? "" : preset;
    setStore(nextStore);
    if (nextStore === "Regalo" && price.trim() === "") {
      setPrice("0");
    }
  };

  const previewCover = selectedDoll?.cover || editingPurchase?.cover || "";
  const previewTitle = title.trim() || selectedDoll?.title || "Nombre de la compra";
  const previewBrand = selectedDoll?.brand || brand.trim() || editingPurchase?.brand;

  return (
    <div
      className="modal-backdrop modal-top open apm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={prefillDoll ? "Datos de compra" : editingPurchase ? "Editar compra" : "Registrar compra"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`apm-modal-shell ${editingPurchase ? "is-editing" : ""}`}>
        {/* HEADER */}
        <div className="apm-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <Receipt size={20} />
            </span>
            <div>
              <h2>{prefillDoll ? "Datos de compra" : editingPurchase ? "Editar compra" : "Registrar compra"}</h2>
              <p>
                {editingPurchase
                  ? "Actualiza el importe, tienda, estado o fecha de este registro"
                  : "Elige una muñeca del catálogo o anota un artículo libre con su importe y mes"}
              </p>
            </div>
          </div>

          <div className="apm-header-right">
            {!editingPurchase && (
              <div
                className="apm-mode-switcher"
                role="tablist"
                aria-label="Origen de la compra"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!customMode}
                  className={!customMode ? "active" : ""}
                  onClick={() => {
                    setCustomMode(false);
                    setValidationError(null);
                  }}
                >
                  <Search size={14} /> Catálogo
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={customMode}
                  className={customMode ? "active" : ""}
                  onClick={() => {
                    setCustomMode(true);
                    setSelectedDollId("");
                    setValidationError(null);
                  }}
                >
                  <PackagePlus size={14} /> Artículo / lote libre
                </button>
              </div>
            )}
            <button
              type="button"
              className="close-modal"
              aria-label="Cerrar"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* FORM + TWO-COLUMN WORKSPACE */}
        <form className="apm-form" onSubmit={handleSubmit} noValidate>
          <div className="apm-workspace">
            {/* LEFT PANE: CATALOG EXPLORER OR PREVIEW */}
            <aside
              className={`apm-left-pane ${
                !customMode && !editingPurchase && selectedDoll && !mobilePickerOpen
                  ? "is-mobile-collapsed"
                  : ""
              }`}
            >
              {!customMode && !editingPurchase ? (
                <>
                  <div className="apm-picker-controls">
                    <div className="apm-search-wrap">
                      <Search size={16} className="apm-search-icon" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={pickerQuery}
                        onChange={(e) => {
                          setPickerQuery(e.target.value);
                          setVisibleLimit(50);
                          setHighlightedIdx(0);
                        }}
                        onKeyDown={handleSearchKeyDown}
                        placeholder="Buscar muñeca, personaje, línea o año..."
                        aria-label="Buscar muñeca en el catálogo"
                      />
                      {pickerQuery && (
                        <button
                          type="button"
                          className="apm-search-clear"
                          aria-label="Limpiar búsqueda"
                          onClick={() => {
                            setPickerQuery("");
                            setVisibleLimit(50);
                            setHighlightedIdx(0);
                            searchInputRef.current?.focus();
                          }}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>

                    <div className="apm-scope-row">
                      <button
                        type="button"
                        className={`apm-pill-btn ${pickerScope === "all" ? "active" : ""}`}
                        onClick={() => {
                          setPickerScope("all");
                          setVisibleLimit(50);
                          setHighlightedIdx(0);
                        }}
                      >
                        Todas
                      </button>
                      <button
                        type="button"
                        className={`apm-pill-btn ${pickerScope === "wish" ? "active" : ""}`}
                        onClick={() => {
                          setPickerScope("wish");
                          setVisibleLimit(50);
                          setHighlightedIdx(0);
                        }}
                      >
                        <Heart size={11} /> Wishlist
                        {wishlistCount > 0 && (
                          <span className="apm-pill-count">{wishlistCount}</span>
                        )}
                      </button>
                      <button
                        type="button"
                        className={`apm-pill-btn ${pickerScope === "missing" ? "active" : ""}`}
                        onClick={() => {
                          setPickerScope("missing");
                          setVisibleLimit(50);
                          setHighlightedIdx(0);
                        }}
                      >
                        Por conseguir
                      </button>
                    </div>

                    {brandOptions.length > 1 && (
                      <div className="apm-brand-row">
                        <button
                          type="button"
                          className={`apm-pill-btn is-compact ${pickerBrand === "all" ? "active" : ""}`}
                          onClick={() => {
                            setPickerBrand("all");
                            setVisibleLimit(50);
                            setHighlightedIdx(0);
                          }}
                        >
                          Todas las marcas
                        </button>
                        {brandOptions.map((b) => (
                          <button
                            key={b}
                            type="button"
                            className={`apm-pill-btn is-compact ${pickerBrand === b ? "active" : ""}`}
                            onClick={() => {
                              setPickerBrand(b);
                              setVisibleLimit(50);
                              setHighlightedIdx(0);
                            }}
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="apm-picker-meta">
                      <span>
                        {totalMatches === 0
                          ? "Sin coincidencias"
                          : totalMatches > visibleResults.length
                            ? `Mostrando ${visibleResults.length} de ${totalMatches} · Wishlist primero`
                            : `${totalMatches} ${totalMatches === 1 ? "resultado" : "resultados"} · Wishlist primero`}
                      </span>
                      {hasActivePickerFilters && (
                        <button
                          type="button"
                          className="apm-link-btn"
                          onClick={resetPickerFilters}
                        >
                          Limpiar
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="apm-picker-list" ref={pickerListRef}>
                    {visibleResults.length > 0 ? (
                      <>
                        {visibleResults.map((doll, idx) => {
                          const isSelected = doll.id === selectedDollId;
                          const isHighlighted = idx === clampedHighlightIdx;
                          const isWish = Boolean(wish[doll.id]);
                          const isOwned = Boolean(owned[doll.id]);
                          const wasBoughtBefore = purchasedDollIds.has(doll.id);
                          const targetPrice = wishlistMeta?.[doll.id]?.targetPrice;
                          const priorityMeta = isWish
                            ? getWishlistPriorityMeta(wishlistMeta?.[doll.id]?.priority)
                            : null;

                          return (
                            <button
                              key={doll.id}
                              type="button"
                              data-picker-row="true"
                              className={`apm-doll-row ${isSelected ? "is-selected" : ""} ${
                                isHighlighted ? "is-highlighted" : ""
                              }`}
                              onClick={() => handleSelectDoll(doll)}
                            >
                              <div className="apm-doll-thumb">
                                <img
                                  src={doll.cover}
                                  alt=""
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                />
                              </div>
                              <div className="apm-doll-info">
                                <strong className="apm-doll-title">{doll.title}</strong>
                                <span className="apm-doll-sub">
                                  {doll.brand ? `${doll.brand} · ` : ""}
                                  {doll.character} · {doll.line}
                                  {doll.year ? ` · ${doll.year}` : ""}
                                </span>
                                {(isWish || isOwned || wasBoughtBefore) && (
                                  <div className="apm-doll-badges">
                                    {isWish && (
                                      <span className="apm-micro-badge is-wish">
                                        <Heart size={9} />
                                        {priorityMeta?.id === "grail"
                                          ? "Grial"
                                          : "Wishlist"}
                                        {typeof targetPrice === "number"
                                          ? ` · Obj. ${formatCurrency(targetPrice)}`
                                          : ""}
                                      </span>
                                    )}
                                    {isOwned && (
                                      <span className="apm-micro-badge is-owned">
                                        En colección
                                      </span>
                                    )}
                                    {wasBoughtBefore && (
                                      <span className="apm-micro-badge is-muted">
                                        Comprada antes
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                              {isSelected && (
                                <span
                                  className="apm-row-check"
                                  aria-label="Seleccionada"
                                >
                                  <Check size={14} />
                                </span>
                              )}
                            </button>
                          );
                        })}

                        {totalMatches > visibleResults.length && (
                          <button
                            type="button"
                            className="apm-load-more-btn"
                            onClick={() => setVisibleLimit((n) => n + 50)}
                          >
                            Mostrar más (+
                            {Math.min(50, totalMatches - visibleResults.length)})
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="apm-empty-state">
                        <Search size={24} />
                        <strong>No encontramos ninguna muñeca</strong>
                        <p>
                          {pickerQuery.trim()
                            ? `No hay resultados para «${pickerQuery.trim()}» con los filtros actuales.`
                            : "Prueba cambiando de pestaña o limpia los filtros."}
                        </p>
                        <div className="apm-empty-actions">
                          <button
                            type="button"
                            className="btn btn-pink btn-sm"
                            onClick={handleSwitchToCustomWithQuery}
                          >
                            <PackagePlus size={14} />
                            {pickerQuery.trim()
                              ? `Registrar «${pickerQuery.trim().slice(0, 26)}» como artículo libre`
                              : "Registrar como artículo libre"}
                          </button>
                          {hasActivePickerFilters && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={resetPickerFilters}
                            >
                              Limpiar filtros
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="apm-preview-pane">
                  <div className="apm-preview-label">
                    {editingPurchase ? "Vista previa del registro" : "Vista previa en tu haul"}
                  </div>

                  <div className="apm-live-card">
                    <div className="apm-live-media">
                      {previewCover ? (
                        <img
                          src={previewCover}
                          alt=""
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="apm-live-placeholder">
                          <Layers size={28} />
                          <span>Artículo / lote libre</span>
                        </div>
                      )}
                      <span className="mp-date-pill">
                        {formatShortPurchaseDate(effectiveDate)}
                      </span>
                      <span className="mp-price-pill">
                        {parsedPrice !== null
                          ? formatCurrency(parsedPrice, currency)
                          : `— ${currencySymbol}`}
                      </span>
                    </div>
                    <div className="apm-live-body">
                      {previewBrand && (
                        <span className="apm-live-brand">{previewBrand}</span>
                      )}
                      <strong className="apm-live-title">{previewTitle}</strong>
                      <div className="apm-live-tags">
                        <span className="apm-live-tag">
                          {getPurchaseConditionLabel(condition)}
                        </span>
                        {store.trim() && (
                          <span className="apm-live-tag is-store">
                            <Store size={11} /> {store.trim()}
                          </span>
                        )}
                      </div>
                      {note.trim() && (
                        <p className="apm-live-note">{note.trim()}</p>
                      )}
                    </div>
                  </div>

                  {customMode && !editingPurchase && (
                    <>
                      <div className="apm-templates-section">
                        <span className="apm-preview-label">Plantillas rápidas</span>
                        <div className="apm-chip-row">
                          {CUSTOM_TEMPLATES.map((tpl) => (
                            <button
                              key={tpl}
                              type="button"
                              className={`apm-chip-btn ${title === tpl ? "active" : ""}`}
                              onClick={() => {
                                if (!title.trim() || CUSTOM_TEMPLATES.includes(title)) {
                                  setTitle(tpl);
                                }
                                setValidationError(null);
                                if (!isCoarsePointer()) {
                                  window.setTimeout(() => {
                                    priceInputRef.current?.focus();
                                  }, 20);
                                }
                              }}
                            >
                              {tpl}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="apm-helper-note">
                        Los artículos y lotes libres suman al total mensual y al
                        presupuesto sin modificar tu catálogo de muñecas.
                      </p>
                    </>
                  )}

                  {editingPurchase && onDeletePurchase && (
                    <div className="apm-danger-zone">
                      {!confirmDelete ? (
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm apm-delete-btn"
                          onClick={() => setConfirmDelete(true)}
                        >
                          <Trash2 size={14} /> Eliminar esta compra
                        </button>
                      ) : (
                        <div className="apm-confirm-delete">
                          <span>¿Seguro que quieres eliminarla?</span>
                          <div className="apm-confirm-delete-actions">
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => {
                                onDeletePurchase(editingPurchase.id);
                                onClose();
                              }}
                            >
                              Sí, eliminar
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setConfirmDelete(false)}
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </aside>

            {/* RIGHT PANE: PURCHASE DETAILS FORM */}
            <div className="apm-right-pane">
              {savedBatchCount > 0 && !editingPurchase && (
                <div className="apm-batch-banner" role="status">
                  <CheckCircle2 size={15} />
                  <span>
                    {savedBatchCount === 1
                      ? "1 compra registrada."
                      : `${savedBatchCount} compras registradas.`}{" "}
                    Puedes seguir añadiendo del mismo haul.
                  </span>
                </div>
              )}

              {!customMode && !editingPurchase && (
                selectedDoll ? (
                  <div className="apm-selected-hero">
                    <div className="apm-selected-thumb">
                      <img
                        src={selectedDoll.cover}
                        alt=""
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div className="apm-selected-copy">
                      <div className="apm-selected-eyebrow">
                        <span>Muñeca del catálogo</span>
                        {wish[selectedDoll.id] && (
                          <span className="apm-micro-badge is-wish">
                            <Heart size={9} /> Wishlist
                          </span>
                        )}
                        {owned[selectedDoll.id] && (
                          <span className="apm-micro-badge is-owned">
                            En colección
                          </span>
                        )}
                      </div>
                      <strong>{selectedDoll.title}</strong>
                      <span>
                        {selectedDoll.brand ? `${selectedDoll.brand} · ` : ""}
                        {selectedDoll.character} · {selectedDoll.line}
                        {selectedDoll.year ? ` · ${selectedDoll.year}` : ""}
                      </span>
                    </div>
                    <div className="apm-selected-actions">
                      <button
                        type="button"
                        className="mini-btn apm-mobile-change-btn"
                        onClick={() => setMobilePickerOpen((v) => !v)}
                      >
                        {mobilePickerOpen ? "Ocultar lista" : "Cambiar"}
                      </button>
                      <button
                        type="button"
                        className="apm-unlink-btn"
                        aria-label="Desvincular muñeca"
                        title="Desvincular muñeca"
                        onClick={handleUnlinkDoll}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="apm-selected-placeholder">
                    <Search size={16} />
                    <span>
                      Selecciona una muñeca del catálogo para vincular su foto y
                      datos, o escribe el nombre directamente.
                    </span>
                  </div>
                )
              )}

              <div className="apm-field">
                <label htmlFor="purchaseTitleInput">
                  Nombre de la muñeca o compra
                </label>
                <input
                  id="purchaseTitleInput"
                  ref={titleInputRef}
                  type="text"
                  required
                  className="apm-input"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="Ej. Bratz Forever Diamondz Yasmin"
                />
              </div>

              {customMode && (
                <div className="apm-field">
                  <label htmlFor="purchaseBrandInput">
                    Marca / Colección (opcional)
                  </label>
                  <input
                    id="purchaseBrandInput"
                    type="text"
                    className="apm-input"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Bratz, Monster High..."
                  />
                  {brandOptions.length > 0 && (
                    <div className="apm-chip-row">
                      {brandOptions.map((b) => (
                        <button
                          key={b}
                          type="button"
                          className={`apm-chip-btn ${brand === b ? "active" : ""}`}
                          onClick={() => setBrand(brand === b ? "" : b)}
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="apm-hero-fields">
                <div className="apm-field">
                  <label htmlFor="purchasePriceInput">Precio pagado</label>
                  <div className="apm-money-wrap">
                    <input
                      id="purchasePriceInput"
                      ref={priceInputRef}
                      type="text"
                      inputMode="decimal"
                      value={price}
                      onChange={(e) => {
                        setPrice(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      placeholder="35,00"
                    />
                    <span className="apm-currency-badge">{currencySymbol}</span>
                  </div>
                  <div className="apm-field-helpers">
                    {typeof selectedWishMeta?.targetPrice === "number" && (
                      <button
                        type="button"
                        className={`apm-chip-btn is-accent ${
                          parsedPrice === selectedWishMeta.targetPrice ? "active" : ""
                        }`}
                        onClick={() => {
                          setPrice(String(selectedWishMeta.targetPrice));
                          setValidationError(null);
                        }}
                      >
                        Objetivo:{" "}
                        {formatCurrency(selectedWishMeta.targetPrice, currency)}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`apm-chip-btn ${parsedPrice === 0 ? "active" : ""}`}
                      onClick={() => {
                        setPrice("0");
                        setValidationError(null);
                      }}
                    >
                      0 € (Regalo)
                    </button>
                  </div>
                </div>

                <div className="apm-field">
                  <label htmlFor="purchaseDateInput">Fecha de compra</label>
                  <input
                    id="purchaseDateInput"
                    type="date"
                    required
                    className="apm-input apm-date-input"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                  />
                  <div className="apm-field-helpers">
                    <button
                      type="button"
                      className={`apm-chip-btn ${purchaseDate === todayKey ? "active" : ""}`}
                      onClick={() => setPurchaseDate(todayKey)}
                    >
                      Hoy
                    </button>
                    <button
                      type="button"
                      className={`apm-chip-btn ${purchaseDate === yesterdayKey ? "active" : ""}`}
                      onClick={() => setPurchaseDate(yesterdayKey)}
                    >
                      Ayer
                    </button>
                    <span className="apm-month-dest">
                      <Calendar size={11} /> {destMonthShort}
                    </span>
                  </div>
                </div>
              </div>

              <div className="apm-field">
                <label htmlFor="purchaseStoreInput">Tienda / Plataforma</label>
                <div className="apm-icon-input-wrap">
                  <Store size={15} className="apm-input-icon" />
                  <input
                    id="purchaseStoreInput"
                    type="text"
                    value={store}
                    onChange={(e) => setStore(e.target.value)}
                    placeholder="Vinted, Wallapop, Amazon..."
                  />
                  {store && (
                    <button
                      type="button"
                      className="apm-input-clear"
                      aria-label="Limpiar tienda"
                      onClick={() => setStore("")}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <div className="apm-chip-row">
                  {mergedStoreOptions.map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`apm-chip-btn ${store === st ? "active" : ""}`}
                      onClick={() => handleStorePresetClick(st)}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="apm-field">
                <label>Estado</label>
                <div className="apm-condition-grid">
                  {CONDITIONS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      className={`apm-condition-btn ${condition === id ? "active" : ""}`}
                      onClick={() => setCondition(id)}
                    >
                      <Icon size={14} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="apm-field">
                <div className="apm-label-row">
                  <label htmlFor="purchaseNoteInput">Notas (opcional)</label>
                  {note.length > 260 && (
                    <span className="apm-char-count">{note.length}/400</span>
                  )}
                </div>
                <textarea
                  id="purchaseNoteInput"
                  className="apm-textarea"
                  maxLength={400}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ej. Incluye zapatos extra, envío incluido, regalo..."
                />
              </div>

              {!editingPurchase && !customMode && selectedDoll && (
                <label className={`apm-sync-card ${markOwned ? "active" : ""}`}>
                  <input
                    type="checkbox"
                    checked={markOwned}
                    onChange={(e) => setMarkOwned(e.target.checked)}
                  />
                  <span className="apm-sync-icon">
                    <Sparkles size={15} />
                  </span>
                  <div className="apm-sync-copy">
                    <strong>
                      {owned[selectedDoll.id]
                        ? "Ya está marcada en tu colección"
                        : "Marcar como «La tengo» al registrar"}
                    </strong>
                    <span>
                      {wish[selectedDoll.id]
                        ? "Se añadirá a tu colección y seguirá en tu Wishlist."
                        : "Añade esta muñeca a tu colección automáticamente."}
                    </span>
                  </div>
                </label>
              )}

              {validationError && (
                <div className="apm-inline-error" role="alert">
                  <AlertCircle size={15} />
                  <span>{validationError}</span>
                </div>
              )}
            </div>
          </div>

          {/* STICKY FOOTER */}
          <div className="apm-footer">
            <div className="apm-footer-summary">
              <div className="apm-summary-main">
                <strong>
                  {parsedPrice !== null
                    ? formatCurrency(parsedPrice, currency)
                    : "Sin importe"}
                </strong>
                <span>· {destMonthLabel}</span>
                {store.trim() && <span>· {store.trim()}</span>}
              </div>

              {monthlyBudget !== null && monthlyBudget > 0 && budgetTone && (
                <div className={`apm-budget-pill ${budgetTone}`}>
                  Mes: {formatCurrency(projectedMonthSpend, currency)} /{" "}
                  {formatCurrency(monthlyBudget, currency)}
                </div>
              )}
            </div>

            <div className="apm-footer-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              {!editingPurchase && (
                <button
                  type="button"
                  className="btn btn-ghost apm-save-next-btn"
                  onClick={() => savePurchase(true)}
                >
                  Guardar y otra
                </button>
              )}
              <button type="submit" className="btn btn-pink apm-submit-btn">
                <Check size={16} />
                {prefillDoll ? "Guardar datos" : editingPurchase ? "Guardar cambios" : "Registrar compra"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
