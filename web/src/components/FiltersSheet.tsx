"use client";

import React, { useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type {
  CollectionDefinition,
  FiltersState,
  SortMode,
  StatusFilter,
  VariantDisplayMode,
  ViewMode,
} from "@/types";
import { getBrandColor, getCharColor } from "@/utils/catalog";

interface FiltersSheetProps {
  open: boolean;
  filters: FiltersState;
  totalItems: number;
  filteredCount: number;
  hasActiveFilters: boolean;
  availableBrands: string[];
  brandCounts: Map<string, number>;
  collectionsByName: Map<string, CollectionDefinition>;
  quickCoreCharacters: string[];
  charCounts: Map<string, number>;
  sortedChars: string[];
  sortedLines: string[];
  lineCounts: Map<string, number>;
  sortedProviders: string[];
  providerCounts: Map<string, number>;
  sortedGens: string[];
  genCounts: Map<string, number>;
  sortedYears: string[];
  yearCounts: Map<string, number>;
  goalTotal: number;
  goalMissingCount: number;
  goalOwnedCount: number;
  globalOwnedCount: number;
  globalWishCount: number;
  collectorCount: number;
  dollsWithUserPhotosCount: number;
  dollsWithoutPhotosCount?: number;
  shopEnabled?: boolean;
  displayedCount?: number;
  storedCount?: number;
  cardMin: number;
  variantDisplayMode: VariantDisplayMode;
  onClose: () => void;
  onChangeFilters: React.Dispatch<React.SetStateAction<FiltersState>>;
  onResetFilters: () => void;
  onChangeCardMin: (size: number) => void;
  onChangeVariantDisplayMode: (mode: VariantDisplayMode) => void;
}

interface AccordionProps {
  title: string;
  badge?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const SheetAccordion: React.FC<AccordionProps> = ({
  title,
  badge,
  open,
  onToggle,
  children,
}) => (
  <section className="sheet-accordion">
    <button
      type="button"
      className="sheet-accordion-trigger"
      aria-expanded={open}
      onClick={onToggle}
    >
      <span className="sheet-accordion-title">
        <span>{title}</span>
        {badge && <span className="group-badge">{badge}</span>}
      </span>
      {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
    </button>
    {open && <div className="sheet-accordion-body">{children}</div>}
  </section>
);

export const FiltersSheet: React.FC<FiltersSheetProps> = ({
  open,
  filters,
  totalItems,
  filteredCount,
  hasActiveFilters,
  availableBrands,
  brandCounts,
  collectionsByName,
  quickCoreCharacters,
  charCounts,
  sortedChars,
  sortedLines,
  lineCounts,
  sortedProviders,
  providerCounts,
  sortedGens,
  genCounts,
  sortedYears,
  yearCounts,
  goalTotal,
  goalMissingCount,
  goalOwnedCount,
  globalOwnedCount,
  globalWishCount,
  collectorCount,
  dollsWithUserPhotosCount,
  dollsWithoutPhotosCount = 0,
  shopEnabled = false,
  displayedCount = 0,
  storedCount = 0,
  cardMin,
  variantDisplayMode,
  onClose,
  onChangeFilters,
  onResetFilters,
  onChangeCardMin,
  onChangeVariantDisplayMode,
}) => {
  const [sections, setSections] = useState({
    status: true,
    characters: true,
    catalog: true,
    display: true,
  });
  const touchStartYRef = useRef<number | null>(null);

  if (!open) return null;

  const toggleSection = (key: keyof typeof sections) =>
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleHeaderTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartYRef.current = e.touches[0].clientY;
    }
  };

  const handleHeaderTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current !== null && e.changedTouches.length) {
      const dy = e.changedTouches[0].clientY - touchStartYRef.current;
      if (dy > 75) onClose();
    }
    touchStartYRef.current = null;
  };

  const statusChips: {
    id: StatusFilter;
    label: string;
    count?: number | string;
    color: string;
  }[] = [
    { id: "all", label: "Todas", count: totalItems, color: "#e11d74" },
    {
      id: "owned",
      label: "✓ La tengo",
      count: globalOwnedCount,
      color: "#1d6b4c",
    },
    ...(shopEnabled
      ? [
          {
            id: "displayed" as StatusFilter,
            label: "✦ Expuestas",
            count: displayedCount,
            color: "#1d6b4c",
          },
          {
            id: "stored" as StatusFilter,
            label: "📦 Guardadas",
            count: storedCount,
            color: "#b45309",
          },
        ]
      : []),
    {
      id: "wish",
      label: "♡ Wishlist",
      count: globalWishCount,
      color: "#db2777",
    },
    { id: "fav", label: "★ Favoritas", color: "#d97706" },
    {
      id: "collector",
      label: "✦ Collector",
      count: collectorCount,
      color: "#7c3aed",
    },
    {
      id: "with-photos",
      label: "📷 Con mis fotos",
      count: dollsWithUserPhotosCount,
      color: "#0284c7",
    },
    {
      id: "without-photos",
      label: "Sin fotos",
      count: dollsWithoutPhotosCount,
      color: "#b45309",
    },
    {
      id: "goal-all",
      label: "◎ En mi objetivo",
      count: `${goalOwnedCount}/${goalTotal}`,
      color: "#24537a",
    },
    {
      id: "goal-missing",
      label: "◎ Faltan objetivo",
      count: goalMissingCount,
      color: "#b45309",
    },
    { id: "missing", label: "○ Me faltan", color: "#57504a" },
  ];

  const catalogActiveCount = [
    filters.character !== "all",
    filters.line !== "all",
    filters.generation !== "all",
    filters.year !== "all",
    filters.provider !== "all",
  ].filter(Boolean).length;

  return (
    <div
      className="sheet-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Filtros y vista de galería"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="side-sheet">
        <div
          className="sheet-drag-handle"
          aria-hidden="true"
          onTouchStart={handleHeaderTouchStart}
          onTouchEnd={handleHeaderTouchEnd}
        />
        <div
          className="side-sheet-header"
          onTouchStart={handleHeaderTouchStart}
          onTouchEnd={handleHeaderTouchEnd}
        >
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <SlidersHorizontal size={17} />
            </span>
            <div>
              <h2>Filtros y vista</h2>
              <p>
                Mostrando <strong>{filteredCount}</strong> de {totalItems}{" "}
                artículos
              </p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar filtros"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="side-sheet-body">
          {/* 1. COLLECTION & STATUS */}
          <SheetAccordion
            title="Colección y estado"
            badge={
              filters.brand !== "all" || filters.status !== "all"
                ? "Activo"
                : undefined
            }
            open={sections.status}
            onToggle={() => toggleSection("status")}
          >
            {availableBrands.length > 1 && (
              <div className="sheet-subsection">
                <span className="goal-field-label">Colección</span>
                <div className="sheet-chips-wrap">
                  <button
                    type="button"
                    className={`chip ${filters.brand === "all" ? "active" : ""}`}
                    style={{ "--chip-accent": "#e11d74" } as React.CSSProperties}
                    onClick={() =>
                      onChangeFilters((prev) => ({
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
                    <span className="chip-dot" />
                    Todas <span className="chip-count">{totalItems}</span>
                  </button>
                  {availableBrands.map((b) => (
                    <button
                      key={b}
                      type="button"
                      className={`chip ${filters.brand === b ? "active" : ""}`}
                      style={
                        {
                          "--chip-accent": getBrandColor(b, collectionsByName),
                        } as React.CSSProperties
                      }
                      onClick={() =>
                        onChangeFilters((prev) => ({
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
                      <span className="chip-count">
                        {brandCounts.get(b) || 0}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="sheet-subsection">
              <span className="goal-field-label">Estado en tu colección</span>
              <div className="sheet-chips-wrap">
                {statusChips.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    className={`chip ${filters.status === sc.id ? "active" : ""}`}
                    style={{ "--chip-accent": sc.color } as React.CSSProperties}
                    onClick={() =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        status:
                          prev.status === sc.id && sc.id !== "all"
                            ? "all"
                            : sc.id,
                      }))
                    }
                  >
                    <span className="chip-dot" />
                    {sc.label}
                    {sc.count !== undefined && (
                      <span className="chip-count">{sc.count}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </SheetAccordion>

          {/* 2. FEATURED CHARACTERS */}
          {quickCoreCharacters.length > 0 && (
            <SheetAccordion
              title="Personajes destacados"
              badge={
                filters.character !== "all" ? filters.character : undefined
              }
              open={sections.characters}
              onToggle={() => toggleSection("characters")}
            >
              <div className="sheet-chips-wrap">
                <button
                  type="button"
                  className={`chip ${filters.character === "all" ? "active" : ""}`}
                  style={{ "--chip-accent": "#e11d74" } as React.CSSProperties}
                  onClick={() =>
                    onChangeFilters((prev) => ({ ...prev, character: "all" }))
                  }
                >
                  Todos
                </button>
                {quickCoreCharacters.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`chip ${filters.character === c ? "active" : ""}`}
                    style={
                      { "--chip-accent": getCharColor(c) } as React.CSSProperties
                    }
                    onClick={() =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        character: prev.character === c ? "all" : c,
                      }))
                    }
                  >
                    <span className="chip-dot" />
                    {c} <span className="chip-count">{charCounts.get(c)}</span>
                  </button>
                ))}
              </div>
            </SheetAccordion>
          )}

          {/* 3. CATALOG DROPDOWNS */}
          <SheetAccordion
            title="Filtros del catálogo"
            badge={
              catalogActiveCount > 0 ? String(catalogActiveCount) : undefined
            }
            open={sections.catalog}
            onToggle={() => toggleSection("catalog")}
          >
            <div className="sheet-field-grid">
              <div className="auth-field">
                <label htmlFor="sheetFilterChar">Personaje / Categoría</label>
                <select
                  id="sheetFilterChar"
                  className="ctrl sheet-ctrl"
                  value={filters.character}
                  onChange={(e) =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      character: e.target.value,
                    }))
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
              </div>

              <div className="auth-field">
                <label htmlFor="sheetFilterLine">Línea / Serie</label>
                <select
                  id="sheetFilterLine"
                  className="ctrl sheet-ctrl"
                  value={filters.line}
                  onChange={(e) =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      line: e.target.value,
                    }))
                  }
                >
                  <option value="all">
                    Todas las líneas ({lineCounts.size})
                  </option>
                  {sortedLines.map((l) => (
                    <option key={l} value={l}>
                      {l} ({lineCounts.get(l)})
                    </option>
                  ))}
                </select>
              </div>

              {sortedGens.length > 0 && (
                <div className="auth-field">
                  <label htmlFor="sheetFilterGen">Era / Generación</label>
                  <select
                    id="sheetFilterGen"
                    className="ctrl sheet-ctrl"
                    value={filters.generation}
                    onChange={(e) =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        generation: e.target.value,
                      }))
                    }
                  >
                    <option value="all">
                      Todas las eras ({genCounts.size})
                    </option>
                    {sortedGens.map((g) => (
                      <option key={g} value={g}>
                        {g} ({genCounts.get(g)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {sortedYears.length > 0 && (
                <div className="auth-field">
                  <label htmlFor="sheetFilterYear">Año</label>
                  <select
                    id="sheetFilterYear"
                    className="ctrl sheet-ctrl"
                    value={filters.year}
                    onChange={(e) =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        year: e.target.value,
                      }))
                    }
                  >
                    <option value="all">
                      Todos los años ({yearCounts.size})
                    </option>
                    {sortedYears.map((y) => (
                      <option key={y} value={y}>
                        {y} ({yearCounts.get(y)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {sortedProviders.length > 0 && (
                <div className="auth-field">
                  <label htmlFor="sheetFilterProvider">
                    Proveedor de imágenes
                  </label>
                  <select
                    id="sheetFilterProvider"
                    className="ctrl sheet-ctrl"
                    value={filters.provider}
                    onChange={(e) =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        provider: e.target.value,
                      }))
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
                </div>
              )}
            </div>
          </SheetAccordion>

          {/* 4. DISPLAY, SORT & VARIANTS */}
          <SheetAccordion
            title="Vista, orden y variantes"
            open={sections.display}
            onToggle={() => toggleSection("display")}
          >
            <div className="sheet-field-grid">
              <div className="auth-field">
                <label htmlFor="sheetSort">Ordenar por</label>
                <select
                  id="sheetSort"
                  className="ctrl sheet-ctrl"
                  value={filters.sort}
                  onChange={(e) =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      sort: e.target.value as SortMode,
                    }))
                  }
                >
                  <option value="title-asc">Título: A → Z</option>
                  <option value="title-desc">Título: Z → A</option>
                  {sortedYears.length > 0 && (
                    <option value="year-desc">Publicación: Más recientes</option>
                  )}
                  {sortedYears.length > 0 && (
                    <option value="year-asc">Publicación: Más antiguos</option>
                  )}
                  <option value="photos-desc">Más fotos primero</option>
                  <option value="character">Por Personaje</option>
                  <option value="line">Por Línea</option>
                </select>
              </div>

              <div className="auth-field">
                <label>Modo de agrupación</label>
                <div className="segmented sheet-segmented">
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
                      onClick={() =>
                        onChangeFilters((prev) => ({ ...prev, view }))
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="auth-field">
                <label>Variantes en galería</label>
                <div className="segmented sheet-segmented">
                  <button
                    type="button"
                    className={
                      variantDisplayMode === "grouped" ? "active" : ""
                    }
                    onClick={() => onChangeVariantDisplayMode("grouped")}
                  >
                    Juntas (1 ficha)
                  </button>
                  <button
                    type="button"
                    className={
                      variantDisplayMode === "separated" ? "active" : ""
                    }
                    onClick={() => onChangeVariantDisplayMode("separated")}
                  >
                    Separadas
                  </button>
                </div>
              </div>

              <div className="auth-field">
                <label>Tamaño de tarjetas</label>
                <div className="segmented sheet-segmented">
                  {[
                    [185, "Pequeño (S)"],
                    [235, "Medio (M)"],
                    [310, "Grande (L)"],
                  ].map(([size, label]) => (
                    <button
                      key={String(size)}
                      type="button"
                      className={cardMin === size ? "active" : ""}
                      onClick={() => onChangeCardMin(Number(size))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </SheetAccordion>
        </div>

        <div className="side-sheet-footer">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!hasActiveFilters}
            onClick={onResetFilters}
          >
            <RotateCcw size={14} /> Limpiar filtros
          </button>
          <button
            type="button"
            className="btn btn-pink"
            style={{ flex: 1, justifyContent: "center" }}
            onClick={onClose}
          >
            Ver {filteredCount} artículos
          </button>
        </div>
      </aside>
    </div>
  );
};
