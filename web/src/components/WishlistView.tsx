"use client";

import { DollShelf, ShelfButtons, type ShelfMode } from "./DollShelf";
import React, { useMemo, useState } from "react";
import {
  Check,
  Compass,
  Crown,
  ExternalLink,
  Grid2X2,
  Heart,
  LayoutGrid,
  Link2,
  Pencil,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  CollectionDefinition,
  DollItem,
  WishlistItemMeta,
  WishlistPriority,
} from "@/types";
import { compareReleaseYear, norm } from "@/utils/catalog";
import {
  formatCurrency,
  getWishlistPriorityMeta,
  sanitizeWishlistLink,
} from "@/utils/purchases";

interface WishlistViewProps {
  owned: Record<string, boolean>;
  items: DollItem[];
  wish: Record<string, boolean>;
  notes: Record<string, string>;
  wishlistMeta: Record<string, WishlistItemMeta>;
  availableBrands: string[];
  collectionsByName: Map<string, CollectionDefinition>;
  onOpenDoll: (dollId: string) => void;
  onToggleWish: (dollId: string) => void;
  onMarkOwnedOnly: (dollId: string) => void;
  onMarkAcquiredWithPurchase: (doll: DollItem) => void;
  onUpdateWishlistMeta: (dollId: string, patch: Partial<WishlistItemMeta>) => void;
  onGoToCatalog: () => void;
}

type WishlistLayout = ShelfMode | "poster" | "mosaic";
type WishlistSort =
  | "priority"
  | "recent"
  | "price-asc"
  | "price-desc"
  | "title-asc"
  | "year-asc"
  | "year-desc";

const PRIORITY_OPTIONS: { id: WishlistPriority; label: string }[] = [
  { id: "grail", label: "Grial" },
  { id: "high", label: "Alta" },
  { id: "medium", label: "Media" },
  { id: "low", label: "Baja" },
];

export const WishlistView: React.FC<WishlistViewProps> = ({
  owned,
  items,
  wish,
  notes,
  wishlistMeta,
  availableBrands,
  onOpenDoll,
  onToggleWish,
  onMarkOwnedOnly,
  onMarkAcquiredWithPurchase,
  onUpdateWishlistMeta,
  onGoToCatalog,
}) => {
  const [layout, setLayout] = useState<WishlistLayout>("shelf");
  const [priorityFilter, setPriorityFilter] = useState<WishlistPriority | "all">(
    "all",
  );
  const [brand, setBrand] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<WishlistSort>("year-asc");
  const [editingDollId, setEditingDollId] = useState<string | null>(null);

  const wishItems = useMemo(
    () => items.filter((item) => Boolean(wish[item.id])),
    [items, wish],
  );

  const stats = useMemo(() => {
    const counts: Record<WishlistPriority, number> = {
      grail: 0,
      high: 0,
      medium: 0,
      low: 0,
    };
    let estimatedTotal = 0;
    let pricedCount = 0;
    let withLinkCount = 0;

    for (const item of wishItems) {
      const meta = wishlistMeta[item.id];
      const prio = meta?.priority || "medium";
      counts[prio] += 1;
      if (typeof meta?.targetPrice === "number" && meta.targetPrice >= 0) {
        estimatedTotal += meta.targetPrice;
        pricedCount += 1;
      }
      if (meta?.link) withLinkCount += 1;
    }

    return {
      total: wishItems.length,
      counts,
      estimatedTotal: Math.round(estimatedTotal * 100) / 100,
      pricedCount,
      withLinkCount,
    };
  }, [wishItems, wishlistMeta]);

  const grailsList = useMemo(
    () =>
      wishItems.filter(
        (item) => (wishlistMeta[item.id]?.priority || "medium") === "grail",
      ),
    [wishItems, wishlistMeta],
  );

  const filteredItems = useMemo(() => {
    const q = norm(query.trim());
    const list = wishItems.filter((item) => {
      if (brand !== "all" && item.brand !== brand) return false;
      const prio = wishlistMeta[item.id]?.priority || "medium";
      if (priorityFilter !== "all" && prio !== priorityFilter) return false;
      if (q) {
        const hay = norm(
          `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${item.year || ""} ${notes[item.id] || ""}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const metaA = wishlistMeta[a.id];
      const metaB = wishlistMeta[b.id];
      const rankA = getWishlistPriorityMeta(metaA?.priority).rank;
      const rankB = getWishlistPriorityMeta(metaB?.priority).rank;
      const priceA =
        typeof metaA?.targetPrice === "number" ? metaA.targetPrice : null;
      const priceB =
        typeof metaB?.targetPrice === "number" ? metaB.targetPrice : null;

      switch (sort) {
        case "recent":
          return (
            (metaB?.addedAt || "").localeCompare(metaA?.addedAt || "") ||
            rankA - rankB ||
            a.title.localeCompare(b.title, "es")
          );
        case "price-asc":
          return (
            (priceA ?? 999999) - (priceB ?? 999999) ||
            rankA - rankB ||
            a.title.localeCompare(b.title, "es")
          );
        case "price-desc":
          return (
            (priceB ?? -1) - (priceA ?? -1) ||
            rankA - rankB ||
            a.title.localeCompare(b.title, "es")
          );
        case "title-asc":
          return a.title.localeCompare(b.title, "es");
        case "year-asc":
          return compareReleaseYear(a, b);
        case "year-desc":
          return (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, "es");
        default:
          return (
            rankA - rankB ||
            (metaB?.addedAt || "").localeCompare(metaA?.addedAt || "") ||
            a.title.localeCompare(b.title, "es")
          );
      }
    });

    return list;
  }, [wishItems, brand, priorityFilter, query, notes, wishlistMeta, sort]);

  const showSpotlight =
    priorityFilter === "all" &&
    brand === "all" &&
    !query.trim() &&
    grailsList.length > 0;

  return (
    <section className="wishlist-view" aria-label="Wishlist">
      <div className="section-intro-bar">
        <div className="section-intro-copy">
          <h2>Wishlist</h2>
          <p>
            Las muñecas que quieres conseguir, ordenadas por prioridad y precio
            objetivo.
          </p>
        </div>
      </div>

      {/* KPI HEADER */}
      <div className="cm-kpi-grid">
        <div className="cm-kpi-card wl-kpi-total">
          <span className="cm-kpi-val">{stats.total}</span>
          <span className="cm-kpi-label">En Wishlist</span>
        </div>
        <div className="cm-kpi-card wl-kpi-grail">
          <span className="cm-kpi-val">{stats.counts.grail}</span>
          <span className="cm-kpi-label">Griales ✦</span>
        </div>
        <div className="cm-kpi-card">
          <span className="cm-kpi-val">
            {stats.pricedCount > 0 ? formatCurrency(stats.estimatedTotal) : "—"}
          </span>
          <span className="cm-kpi-label">
            Presupuesto est. ({stats.pricedCount})
          </span>
        </div>
      </div>

      {/* GRAILS SPOTLIGHT STRIP */}
      {showSpotlight && (
        <div className="wl-grails-spotlight">
          <div className="wl-spotlight-head">
            <div>
              <span className="wl-spotlight-eyebrow">
                <Crown size={13} /> MIS GRIALES PRIORITARIOS
              </span>
              <h2>Las piezas más buscadas de tu radar</h2>
            </div>
            <span className="group-badge">{grailsList.length}</span>
          </div>

          <div className="wl-spotlight-row">
            {grailsList.map((item) => {
              const meta = wishlistMeta[item.id];
              return (
                <article key={item.id} className="wl-grail-card">
                  <div
                    className="wl-grail-media"
                    onClick={() => onOpenDoll(item.id)}
                  >
                    <img
                      className="primary-img"
                      src={item.cover}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    {item.hover && (
                      <img
                        className="hover-img"
                        src={item.hover}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        aria-hidden="true"
                      />
                    )}
                    <span className="wl-priority-pill prio-grail">
                      <Crown size={10} /> GRIAL
                    </span>
                    {typeof meta?.targetPrice === "number" && (
                      <span className="wl-price-badge">
                        ~{formatCurrency(meta.targetPrice)}
                      </span>
                    )}
                  </div>
                  <div className="wl-grail-body">
                    <span className="wl-card-meta">
                      {item.brand ? `${item.brand} · ` : ""}
                      {item.character}
                    </span>
                    <strong onClick={() => onOpenDoll(item.id)}>
                      {item.title}
                    </strong>
                    <div className="wl-grail-actions">
                      <button
                        type="button"
                        className="btn btn-pink btn-sm"
                        style={{ flex: 1, justifyContent: "center" }}
                        onClick={() => onMarkAcquiredWithPurchase(item)}
                      >
                        <ShoppingBag size={13} /> {owned[item.id] ? "Registrar compra" : "¡La conseguí!"}
                      </button>
                      {meta?.link && (
                        <a
                          href={sanitizeWishlistLink(meta.link)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mini-btn"
                          title="Abrir anuncio o enlace guardado"
                        >
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* CONTROLS BAR */}
      {wishItems.length > 0 && (
        <div className="wl-controls-wrap">
          <div className="wl-priority-chips" role="tablist" aria-label="Filtrar por prioridad">
            <button
              type="button"
              className={`chip ${priorityFilter === "all" ? "active" : ""}`}
              onClick={() => setPriorityFilter("all")}
            >
              Todas <span className="chip-count">{stats.total}</span>
            </button>
            {PRIORITY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`chip ${priorityFilter === opt.id ? "active" : ""}`}
                onClick={() =>
                  setPriorityFilter((prev) => (prev === opt.id ? "all" : opt.id))
                }
              >
                {opt.id === "grail" && <Crown size={12} />}
                {opt.label}{" "}
                <span className="chip-count">{stats.counts[opt.id]}</span>
              </button>
            ))}
          </div>

          <div className="wl-toolbar-row">
            <div className="search-box">
              <Search size={15} className="search-icon" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar en mi wishlist visual..."
              />
            </div>

            {availableBrands.length > 1 && (
              <select
                className="ctrl"
                aria-label="Filtrar wishlist por colección"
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
              aria-label="Ordenar wishlist"
              value={sort}
              onChange={(e) => setSort(e.target.value as WishlistSort)}
            >
              <option value="priority">Por prioridad (Griales primero)</option>
              <option value="recent">Añadidas recientemente</option>
              <option value="price-asc">Precio objetivo: menor a mayor</option>
              <option value="price-desc">Precio objetivo: mayor a menor</option>
              <option value="title-asc">Título: A → Z</option>
              <option value="year-asc">Año: más antiguas primero</option>
              <option value="year-desc">Año: recientes</option>
            </select>

            <div className="segmented shelf-switch" role="group" aria-label="Vista de wishlist">
              <ShelfButtons mode={layout} onChange={setLayout} />
              <button
                type="button"
                className={layout === "poster" ? "active" : ""}
                onClick={() => setLayout("poster")}
                title="Vista tablero editorial"
              >
                <LayoutGrid size={13} style={{ verticalAlign: "-2px" }} /> Tablero
              </button>
              <button
                type="button"
                className={layout === "mosaic" ? "active" : ""}
                onClick={() => setLayout("mosaic")}
                title="Vista mosaico visual"
              >
                <Grid2X2 size={13} style={{ verticalAlign: "-2px" }} /> Mosaico
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EMPTY OR VISUAL BOARD */}
      {!wishItems.length ? (
        <div className="empty-state">
          <Heart size={38} color="var(--accent)" />
          <h3>Tu Wishlist visual está esperando</h3>
          <p>
            Pulsa el corazón ♡ en cualquier muñeca del archivo para crear tu
            muro visual de deseos, fijar precios objetivo, guardar enlaces y
            destacar tus griales.
          </p>
          <button type="button" className="btn btn-pink" onClick={onGoToCatalog}>
            <Compass size={15} /> Explorar archivo y añadir deseos
          </button>
        </div>
      ) : !filteredItems.length ? (
        <div className="empty-state">
          <Sparkles size={34} color="var(--accent)" />
          <h3>No hay deseos que coincidan con este filtro</h3>
          <p>Prueba cambiando la prioridad o limpiando el buscador.</p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setPriorityFilter("all");
              setBrand("all");
              setQuery("");
            }}
          >
            Mostrar toda la wishlist ({wishItems.length})
          </button>
        </div>
      ) : layout === "shelf" || layout === "3d" ? (
        <DollShelf items={filteredItems} mode={layout} onOpen={onOpenDoll}
          owned={owned} wish={wish} onToggleWish={onToggleWish}
          onToggleOwned={onMarkOwnedOnly} />
      ) : layout === "mosaic" ? (
        <div className="wl-mosaic-grid">
          {filteredItems.map((item) => {
            const meta = wishlistMeta[item.id];
            const prioMeta = getWishlistPriorityMeta(meta?.priority);
            return (
              <article
                key={item.id}
                className={`wl-mosaic-card prio-${prioMeta.id}`}
              >
                <div
                  className="wl-mosaic-media"
                  onClick={() => onOpenDoll(item.id)}
                >
                  <img
                    className="primary-img"
                    src={item.cover}
                    alt={item.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                  {item.hover && (
                    <img
                      className="hover-img"
                      src={item.hover}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      aria-hidden="true"
                    />
                  )}
                  <div className="wl-mosaic-badges">
                    <span className={`wl-priority-pill prio-${prioMeta.id}`}>
                      {prioMeta.id === "grail" && <Crown size={10} />}
                      {prioMeta.label}
                    </span>
                    {typeof meta?.targetPrice === "number" && (
                      <span className="wl-price-badge">
                        ~{formatCurrency(meta.targetPrice)}
                      </span>
                    )}
                  </div>
                  <div className="wl-mosaic-overlay">
                    <span className="wl-mosaic-sub">
                      {item.brand ? `${item.brand} · ` : ""}
                      {item.character}
                    </span>
                    <strong>{item.title}</strong>
                    <small>{owned[item.id] && "En propiedad · "}{meta?.addedAt ? `En wishlist desde el ${new Date(meta.addedAt).toLocaleDateString("es-ES")}` : "En wishlist"}</small>
                  </div>
                </div>
                <div className="wl-mosaic-foot">
                  <button
                    type="button"
                    className="btn btn-pink btn-sm"
                    style={{ flex: 1, justifyContent: "center" }}
                    onClick={() => onMarkAcquiredWithPurchase(item)}
                  >
                    <ShoppingBag size={13} /> {owned[item.id] ? "Registrar compra" : "¡La conseguí!"}
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    title={owned[item.id] ? "Quitar de mi colección" : "Marcar mía sin registrar gasto"}
                    onClick={() => onMarkOwnedOnly(item.id)}
                  >
                    <Check size={13} />
                  </button>
                  <button
                    type="button"
                    className="mini-btn btn-danger-mini"
                    title="Quitar de Wishlist"
                    onClick={() => onToggleWish(item.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="wl-poster-grid">
          {filteredItems.map((item) => {
            const meta = wishlistMeta[item.id];
            const prioMeta = getWishlistPriorityMeta(meta?.priority);
            const isEditing = editingDollId === item.id;
            const noteText = (notes[item.id] || "").trim();
            const safeLink = meta?.link ? sanitizeWishlistLink(meta.link) : "";

            return (
              <article
                key={item.id}
                className={`wl-poster-card prio-${prioMeta.id}`}
              >
                <div
                  className="wl-poster-media"
                  onClick={() => onOpenDoll(item.id)}
                >
                  <img
                    className="primary-img"
                    src={item.cover}
                    alt={item.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                  {item.hover && (
                    <img
                      className="hover-img"
                      src={item.hover}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      aria-hidden="true"
                    />
                  )}
                  <div className="media-top-badges">
                    <div className="badge-cluster">
                      <span className={`wl-priority-pill prio-${prioMeta.id}`}>
                        {prioMeta.id === "grail" && <Crown size={10} />}
                        {prioMeta.label}
                      </span>
                      {item.brand && (
                        <span className="pill pill-year">{item.brand}</span>
                      )}
                      {item.year && (
                        <span className="pill pill-year">{item.year}</span>
                      )}
                    </div>
                    {typeof meta?.targetPrice === "number" && (
                      <span className="wl-price-badge">
                        ~{formatCurrency(meta.targetPrice)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="wl-poster-body">
                    <small>{owned[item.id] && "En propiedad · "}{meta?.addedAt ? `En wishlist desde el ${new Date(meta.addedAt).toLocaleDateString("es-ES")}` : "En wishlist"}</small>
                  <div className="card-meta-row">
                    <span className="char-tag">{item.character}</span>
                    <span className="line-tag" title={item.line}>
                      {item.line}
                    </span>
                  </div>

                  <h3
                    className="card-title"
                    onClick={() => onOpenDoll(item.id)}
                  >
                    {item.title}
                  </h3>

                  {noteText && <p className="cm-item-note">{noteText}</p>}

                  {safeLink && !isEditing && (
                    <a
                      href={safeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="wl-ext-link"
                    >
                      <ExternalLink size={12} /> Ver anuncio / tienda
                    </a>
                  )}

                  {isEditing && (
                    <div className="wl-inline-editor">
                      <div className="wl-inline-prio">
                        {PRIORITY_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            className={`mini-btn ${
                              prioMeta.id === opt.id ? "active" : ""
                            }`}
                            onClick={() =>
                              onUpdateWishlistMeta(item.id, { priority: opt.id })
                            }
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <div className="wl-inline-inputs">
                        <label>
                          <span>Precio objetivo (€)</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.01"
                            value={
                              typeof meta?.targetPrice === "number"
                                ? meta.targetPrice
                                : ""
                            }
                            placeholder="Ej. 45"
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === "") {
                                onUpdateWishlistMeta(item.id, {
                                  targetPrice: null,
                                });
                              } else {
                                const parsed = Math.max(
                                  0,
                                  Math.round(Number(raw) * 100) / 100,
                                );
                                if (Number.isFinite(parsed)) {
                                  onUpdateWishlistMeta(item.id, {
                                    targetPrice: parsed,
                                  });
                                }
                              }
                            }}
                          />
                        </label>
                        <label>
                          <span>
                            <Link2 size={11} /> Enlace (Vinted, eBay...)
                          </span>
                          <input
                            type="url"
                            value={meta?.link || ""}
                            placeholder="https://..."
                            onChange={(e) =>
                              onUpdateWishlistMeta(item.id, {
                                link: e.target.value,
                              })
                            }
                          />
                        </label>
                      </div>

                      <button
                        type="button"
                        className="mini-btn"
                        style={{ justifyContent: "center" }}
                        onClick={() => onMarkOwnedOnly(item.id)}
                      >
                        <Check size={12} /> {owned[item.id] ? "Quitar de mi colección" : "Marcar mía sin registrar gasto"}
                      </button>
                    </div>
                  )}

                  <div className="wl-poster-actions">
                    <button
                      type="button"
                      className="btn btn-pink btn-sm"
                      style={{ flex: 1, justifyContent: "center" }}
                      onClick={() => onMarkAcquiredWithPurchase(item)}
                    >
                      <ShoppingBag size={13} /> {owned[item.id] ? "Registrar compra" : "¡La conseguí!"}
                    </button>
                    <button
                      type="button"
                      className={`mini-btn ${isEditing ? "active" : ""}`}
                      title="Editar prioridad, presupuesto y enlace"
                      onClick={() =>
                        setEditingDollId((prev) =>
                          prev === item.id ? null : item.id,
                        )
                      }
                    >
                      <Pencil size={12} /> Editar
                    </button>
                    <button
                      type="button"
                      className="mini-btn btn-danger-mini"
                      title="Quitar de Wishlist"
                      onClick={() => onToggleWish(item.id)}
                    >
                      <Trash2 size={12} />
                    </button>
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
