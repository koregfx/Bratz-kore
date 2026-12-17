"use client";

import { DollShelf, ShelfButtons, type ShelfMode } from "./DollShelf";
import React, { useMemo, useState } from "react";
import {
  Camera,
  Check,
  Clock,
  Compass,
  Eye,
  Package,
  Search,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import type {
  DisplayStatus,
  DollItem,
  DollRotationStats,
  OwnShopState,
} from "@/types";
import { norm } from "@/utils/catalog";
import {
  compareByStorageWait,
  computeStorageWaitInfo,
  formatPoints,
  formatStorageWaitLabel,
  getDollDisplayStatus,
  getEffectiveDollPrice,
} from "@/utils/shop";

interface CollectionManagerViewProps {
  items: DollItem[];
  owned: Record<string, boolean>;
  fav: Record<string, boolean>;
  notes: Record<string, string>;
  displayStatus: Record<string, DisplayStatus>;
  shopPrices: Record<string, number>;
  dollRotation: Record<string, DollRotationStats>;
  shop: OwnShopState;
  availableBrands: string[];
  onOpenDoll: (dollId: string) => void;
  onToggleOwned: (dollId: string) => void;
  onToggleFav: (dollId: string) => void;
  onGoToCatalog: () => void;
  onOpenUploadPhotos: () => void;
  onOpenStorage: () => void;
}

type ManagerTab = "owned" | "fav" | "displayed" | "stored";
type ManagerSort =
  | "title-asc"
  | "title-desc"
  | "year-desc"
  | "character"
  | "longest-stored";

export const CollectionManagerView: React.FC<CollectionManagerViewProps> = ({
  items,
  owned,
  fav,
  notes,
  displayStatus,
  shopPrices,
  dollRotation,
  shop,
  availableBrands,
  onOpenDoll,
  onToggleOwned,
  onToggleFav,
  onGoToCatalog,
  onOpenUploadPhotos,
  onOpenStorage,
}) => {
  const [layout, setLayout] = useState<ShelfMode | "list">("shelf");
  const [tab, setTab] = useState<ManagerTab>("owned");
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("all");
  const [sort, setSort] = useState<ManagerSort>("title-asc");

  const effectiveTab: ManagerTab =
    !shop.enabled && (tab === "displayed" || tab === "stored") ? "owned" : tab;

  const stats = useMemo(() => {
    let ownedCount = 0;
    let favCount = 0;
    let displayedCount = 0;
    let storedCount = 0;

    for (const item of items) {
      const isOwned = Boolean(owned[item.id]);
      if (isOwned) {
        ownedCount += 1;
        if (getDollDisplayStatus(item.id, displayStatus) === "stored") {
          storedCount += 1;
        } else {
          displayedCount += 1;
        }
      }
      if (fav[item.id]) favCount += 1;
    }

    return {
      ownedCount,
      favCount,
      displayedCount,
      storedCount,
    };
  }, [items, owned, fav, displayStatus]);

  const filteredList = useMemo(() => {
    const q = norm(query.trim());
    const list = items.filter((item) => {
      if (brand !== "all" && item.brand !== brand) return false;
      const isOwned = Boolean(owned[item.id]);
      const st = getDollDisplayStatus(item.id, displayStatus);

      switch (effectiveTab) {
        case "owned":
          if (!isOwned) return false;
          break;
        case "displayed":
          if (!isOwned || st !== "displayed") return false;
          break;
        case "stored":
          if (!isOwned || st !== "stored") return false;
          break;
        case "fav":
          if (!fav[item.id]) return false;
          break;
      }

      if (q) {
        const hay = norm(
          `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${item.year || ""} ${notes[item.id] || ""}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sort) {
        case "title-desc":
          return b.title.localeCompare(a.title, "es");
        case "year-desc":
          return (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, "es");
        case "character":
          return (
            a.character.localeCompare(b.character, "es") ||
            a.title.localeCompare(b.title, "es")
          );
        case "longest-stored":
          return (
            compareByStorageWait(a.id, b.id, dollRotation) ||
            a.title.localeCompare(b.title, "es")
          );
        default:
          return a.title.localeCompare(b.title, "es");
      }
    });

    return list;
  }, [
    items,
    brand,
    query,
    effectiveTab,
    owned,
    fav,
    displayStatus,
    notes,
    sort,
    dollRotation,
  ]);

  return (
    <section className="collection-manager" aria-label="Mi Colección">
      <div className="section-intro-bar">
        <div className="section-intro-copy">
          <h2>Mi Colección</h2>
          <p>
            Las muñecas que ya tienes. Toca cualquiera para añadir notas, fotos
            reales o marcarla favorita.
          </p>
        </div>
        <div className="section-intro-actions">
          <button
            type="button"
            className="btn btn-pink btn-sm"
            onClick={onOpenUploadPhotos}
          >
            <Camera size={14} /> Subir foto / pieza
          </button>
        </div>
      </div>

      {/* KPI SUMMARY STRIP */}
      <div className="cm-kpi-grid">
        <div className="cm-kpi-card">
          <span className="cm-kpi-val">{stats.ownedCount}</span>
          <span className="cm-kpi-label">En colección</span>
        </div>
        <div className="cm-kpi-card">
          <span className="cm-kpi-val">{stats.favCount}</span>
          <span className="cm-kpi-label">Favoritas</span>
        </div>
        {shop.enabled && (
          <>
            <div className="cm-kpi-card cm-kpi-displayed">
              <span className="cm-kpi-val">{stats.displayedCount}</span>
              <span className="cm-kpi-label">En vitrina</span>
            </div>
            <div className="cm-kpi-card cm-kpi-stored">
              <span className="cm-kpi-val">{stats.storedCount}</span>
              <span className="cm-kpi-label">En almacén</span>
            </div>
          </>
        )}
      </div>

      {shop.enabled && (
        <div className="cm-storage-link-bar">
          <span>
            <Package size={14} /> Tienes{" "}
            <strong>{stats.storedCount}</strong> en almacén y{" "}
            <strong>{stats.displayedCount}</strong> en vitrina.
          </span>
          <button
            type="button"
            className="mini-btn active"
            onClick={onOpenStorage}
          >
            Gestionar almacén, precios y devoluciones →
          </button>
        </div>
      )}

      {/* SUB-TABS & FILTERS */}
      <div className="cm-controls-bar">
        <div className="cm-tabs" role="tablist" aria-label="Filtrar mi colección">
          <button
            type="button"
            className={effectiveTab === "owned" ? "active" : ""}
            onClick={() => setTab("owned")}
          >
            Todas <span>{stats.ownedCount}</span>
          </button>
          <button
            type="button"
            className={effectiveTab === "fav" ? "active" : ""}
            onClick={() => setTab("fav")}
          >
            <Star size={13} /> Favoritas <span>{stats.favCount}</span>
          </button>
          {shop.enabled && (
            <>
              <button
                type="button"
                className={effectiveTab === "displayed" ? "active" : ""}
                onClick={() => setTab("displayed")}
              >
                <Eye size={13} /> En vitrina <span>{stats.displayedCount}</span>
              </button>
              <button
                type="button"
                className={effectiveTab === "stored" ? "active" : ""}
                onClick={() => setTab("stored")}
              >
                <Package size={13} /> En almacén <span>{stats.storedCount}</span>
              </button>
            </>
          )}
        </div>

        <div className="cm-search-row">
          <div className="search-box">
            <Search size={15} className="search-icon" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar en mi colección..."
            />
          </div>
          {availableBrands.length > 1 && (
            <select
              className="ctrl"
              aria-label="Filtrar por colección"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
            >
              <option value="all">Todas las colecciones</option>
              {availableBrands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}
          <select
            className="ctrl"
            aria-label="Ordenar colección"
            value={sort}
            onChange={(e) => setSort(e.target.value as ManagerSort)}
          >
            <option value="title-asc">Título: A → Z</option>
            <option value="title-desc">Título: Z → A</option>
            <option value="year-desc">Año: recientes</option>
            <option value="character">Por personaje</option>
            {shop.enabled && (
              <option value="longest-stored">Más tiempo sin salir</option>
            )}
          </select>
          <div className="segmented shelf-switch" role="group" aria-label="Vista de colección">
            <ShelfButtons mode={layout} onChange={setLayout} />
            <button type="button" className={layout === "list" ? "active" : ""}
              aria-pressed={layout === "list"} onClick={() => setLayout("list")}>Lista</button>
          </div>
        </div>
      </div>

      {/* LIST / EMPTY STATE */}
      {!filteredList.length ? (
        <div className="empty-state">
          <Sparkles size={34} color="var(--accent)" />
          <h3>
            {effectiveTab === "stored"
              ? "No tienes muñecas en almacén"
              : effectiveTab === "displayed"
                ? "No tienes muñecas en vitrina con este filtro"
                : effectiveTab === "fav"
                  ? "Aún no tienes muñecas favoritas"
                  : "Tu colección está vacía"}
          </h3>
          <p>
            {effectiveTab === "stored"
              ? "Puedes pasar muñecas al almacén desde la sección «Almacén y Rotación»."
              : "Explora el catálogo y pulsa ✓ en las muñecas que ya tienes, o sube fotos de una pieza propia."}
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-pink"
              onClick={
                effectiveTab === "stored" ? onOpenStorage : onGoToCatalog
              }
            >
              <Compass size={15} />{" "}
              {effectiveTab === "stored"
                ? "Ir a Almacén y Rotación"
                : "Explorar catálogo"}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onOpenUploadPhotos}
            >
              <Camera size={15} /> Subir pieza propia
            </button>
          </div>
        </div>
      ) : layout !== "list" ? (
        <DollShelf items={filteredList} mode={layout} onOpen={onOpenDoll} />
      ) : (
        <div className="cm-list-grid">
          {filteredList.map((item) => {
            const isOwned = Boolean(owned[item.id]);
            const isFav = Boolean(fav[item.id]);
            const st = getDollDisplayStatus(item.id, displayStatus);
            const effectivePrice = getEffectiveDollPrice(
              item.id,
              shopPrices,
              shop.defaultDollPrice,
            );
            const noteText = (notes[item.id] || "").trim();
            const waitInfo = computeStorageWaitInfo(item.id, dollRotation);

            return (
              <article
                key={item.id}
                className={`cm-item-card ${st === "stored" && isOwned && shop.enabled ? "is-stored" : ""}`}
              >
                <div
                  className="cm-item-thumb"
                  onClick={() => onOpenDoll(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenDoll(item.id);
                    }
                  }}
                >
                  <img
                    src={item.cover}
                    alt={item.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                </div>

                <div className="cm-item-body">
                  <div className="cm-item-meta">
                    {item.brand && (
                      <span className="pill pill-year">{item.brand}</span>
                    )}
                    <span>{item.character}</span>
                    <span>·</span>
                    <span>{item.line}</span>
                    {item.year && <span>({item.year})</span>}
                  </div>
                  <h3
                    className="cm-item-title"
                    onClick={() => onOpenDoll(item.id)}
                  >
                    {item.title}
                  </h3>
                  {noteText && <p className="cm-item-note">{noteText}</p>}

                  {shop.enabled && isOwned && (
                    <div className="cm-rotation-meta">
                      {st === "stored" ? (
                        <>
                          <span className="pill pill-stored">
                            En almacén · {formatPoints(effectivePrice)}
                          </span>
                          <span
                            className={`shop-wait-badge ${
                              waitInfo.referenceSource === "never"
                                ? "is-never"
                                : "is-waiting"
                            }`}
                          >
                            <Clock size={10} />{" "}
                            {formatStorageWaitLabel(waitInfo)}
                          </span>
                        </>
                      ) : (
                        <span className="pill pill-displayed">En vitrina</span>
                      )}
                    </div>
                  )}

                  <div className="cm-item-actions">
                    {!isOwned && (
                      <button
                        type="button"
                        className="mini-btn active"
                        onClick={() => onToggleOwned(item.id)}
                      >
                        <Check size={12} /> Ya la tengo
                      </button>
                    )}
                    <button
                      type="button"
                      className={`mini-btn ${isFav ? "active" : ""}`}
                      onClick={() => onToggleFav(item.id)}
                      title="Favorita"
                    >
                      <Star size={12} />
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => onOpenDoll(item.id)}
                    >
                      Ver ficha
                    </button>
                    {isOwned && (
                      <button
                        type="button"
                        className="mini-btn btn-danger-mini"
                        title="Quitar de mi colección"
                        onClick={() => onToggleOwned(item.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
