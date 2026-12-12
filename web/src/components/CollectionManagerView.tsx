"use client";

import React, { useMemo, useState } from "react";
import {
  Camera,
  Check,
  Clock,
  Compass,
  Coins,
  Dices,
  Eye,
  Heart,
  Package,
  RotateCcw,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Trash2,
} from "lucide-react";
import type {
  CollectionDefinition,
  DisplayStatus,
  DollItem,
  DollRotationStats,
  OwnShopState,
} from "@/types";
import { isCollectorItem, norm } from "@/utils/catalog";
import {
  compareByStorageWait,
  computeDailyClaimInfo,
  computeStorageWaitInfo,
  DEFAULT_DOLL_PRICE,
  formatPoints,
  formatShortDateEs,
  formatStorageWaitLabel,
  getDollDisplayStatus,
  getEffectiveDollPrice,
} from "@/utils/shop";

interface CollectionManagerViewProps {
  items: DollItem[];
  owned: Record<string, boolean>;
  wish: Record<string, boolean>;
  fav: Record<string, boolean>;
  notes: Record<string, string>;
  displayStatus: Record<string, DisplayStatus>;
  shopPrices: Record<string, number>;
  dollRotation: Record<string, DollRotationStats>;
  shop: OwnShopState;
  availableBrands: string[];
  collectionsByName: Map<string, CollectionDefinition>;
  onOpenDoll: (dollId: string) => void;
  onToggleOwned: (dollId: string) => void;
  onToggleFav: (dollId: string) => void;
  onSetDisplayStatus: (dollId: string, status: DisplayStatus) => void;
  onBulkSetDisplayStatus: (dollIds: string[], status: DisplayStatus) => void;
  onSetShopPrice: (dollId: string, price: number | null) => void;
  onBulkSetShopPrices: (priceMap: Record<string, number>) => void;
  onToggleShopEnabled: (enabled: boolean) => void;
  onOpenShop: () => void;
  onOpenShopSettings: () => void;
  onGoToCatalog: () => void;
  onOpenUploadPhotos: () => void;
  onBuySingleInShop: (dollId: string) => void;
  onReturnDollsToStorage: (dollIds: string[], note?: string) => void;
  onOpenWeightedRandom: () => void;
  onOpenVisualWishlist?: () => void;
}

type ManagerTab = "owned" | "displayed" | "stored" | "wish" | "fav";
type ManagerSort =
  | "title-asc"
  | "title-desc"
  | "year-desc"
  | "character"
  | "price-asc"
  | "price-desc"
  | "longest-stored";

export const CollectionManagerView: React.FC<CollectionManagerViewProps> = ({
  items,
  owned,
  wish,
  fav,
  notes,
  displayStatus,
  shopPrices,
  dollRotation,
  shop,
  availableBrands,
  collectionsByName,
  onOpenDoll,
  onToggleOwned,
  onToggleFav,
  onSetDisplayStatus,
  onBulkSetDisplayStatus,
  onSetShopPrice,
  onBulkSetShopPrices,
  onToggleShopEnabled,
  onOpenShop,
  onOpenShopSettings,
  onGoToCatalog,
  onOpenUploadPhotos,
  onBuySingleInShop,
  onReturnDollsToStorage,
  onOpenWeightedRandom,
  onOpenVisualWishlist,
}) => {
  const [tab, setTab] = useState<ManagerTab>("owned");
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("all");
  const [sort, setSort] = useState<ManagerSort>("title-asc");
  const [bulkPriceInput, setBulkPriceInput] = useState(
    String(shop.defaultDollPrice || DEFAULT_DOLL_PRICE),
  );

  const effectiveTab: ManagerTab =
    !shop.enabled && (tab === "displayed" || tab === "stored") ? "owned" : tab;

  const stats = useMemo(() => {
    let ownedCount = 0;
    let wishCount = 0;
    let favCount = 0;
    let displayedCount = 0;
    let storedCount = 0;
    let storedValue = 0;

    for (const item of items) {
      const isOwned = Boolean(owned[item.id]);
      if (isOwned) {
        ownedCount += 1;
        if (getDollDisplayStatus(item.id, displayStatus) === "stored") {
          storedCount += 1;
          storedValue += getEffectiveDollPrice(
            item.id,
            shopPrices,
            shop.defaultDollPrice,
          );
        } else {
          displayedCount += 1;
        }
      }
      if (wish[item.id]) wishCount += 1;
      if (fav[item.id]) favCount += 1;
    }

    return {
      ownedCount,
      wishCount,
      favCount,
      displayedCount,
      storedCount,
      storedValue,
    };
  }, [items, owned, wish, fav, displayStatus, shopPrices, shop.defaultDollPrice]);

  const dailyClaim = useMemo(() => computeDailyClaimInfo(shop), [shop]);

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
        case "wish":
          if (!wish[item.id]) return false;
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
        case "price-asc":
          return (
            getEffectiveDollPrice(a.id, shopPrices, shop.defaultDollPrice) -
              getEffectiveDollPrice(b.id, shopPrices, shop.defaultDollPrice) ||
            a.title.localeCompare(b.title, "es")
          );
        case "price-desc":
          return (
            getEffectiveDollPrice(b.id, shopPrices, shop.defaultDollPrice) -
              getEffectiveDollPrice(a.id, shopPrices, shop.defaultDollPrice) ||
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
    wish,
    fav,
    displayStatus,
    notes,
    sort,
    shopPrices,
    shop.defaultDollPrice,
    dollRotation,
  ]);

  const ownedInFiltered = useMemo(
    () => filteredList.filter((i) => owned[i.id]),
    [filteredList, owned],
  );
  const storedInFiltered = useMemo(
    () =>
      ownedInFiltered.filter(
        (i) => getDollDisplayStatus(i.id, displayStatus) === "stored",
      ),
    [ownedInFiltered, displayStatus],
  );

  const handleApplyBulkPrice = () => {
    const val = Math.max(
      0,
      Math.min(1_000_000, Math.round(Number(bulkPriceInput) || 0)),
    );
    const target = storedInFiltered.length ? storedInFiltered : ownedInFiltered;
    if (!target.length) return;
    const priceMap: Record<string, number> = {};
    for (const item of target) {
      priceMap[item.id] = val;
    }
    onBulkSetShopPrices(priceMap);
  };

  const handleAutoPrice = () => {
    const target = storedInFiltered.length ? storedInFiltered : ownedInFiltered;
    if (!target.length) return;
    const collectorPrice = Math.max(shop.defaultDollPrice, 500);
    const priceMap: Record<string, number> = {};
    for (const item of target) {
      priceMap[item.id] = isCollectorItem(item, collectionsByName)
        ? collectorPrice
        : shop.defaultDollPrice;
    }
    onBulkSetShopPrices(priceMap);
  };

  return (
    <section className="collection-manager" aria-label="Gestor de Mi Colección">
      {/* KPI SUMMARY STRIP */}
      <div className="cm-kpi-grid">
        <div className="cm-kpi-card">
          <span className="cm-kpi-val">{stats.ownedCount}</span>
          <span className="cm-kpi-label">En colección</span>
        </div>
        <div className="cm-kpi-card">
          <span className="cm-kpi-val">{stats.wishCount}</span>
          <span className="cm-kpi-label">Wishlist</span>
        </div>
        <div className="cm-kpi-card">
          <span className="cm-kpi-val">{stats.favCount}</span>
          <span className="cm-kpi-label">Favoritas</span>
        </div>
        {shop.enabled && (
          <>
            <div className="cm-kpi-card cm-kpi-displayed">
              <span className="cm-kpi-val">{stats.displayedCount}</span>
              <span className="cm-kpi-label">Expuestas en vitrina</span>
            </div>
            <div className="cm-kpi-card cm-kpi-stored">
              <span className="cm-kpi-val">{stats.storedCount}</span>
              <span className="cm-kpi-label">Guardadas en tienda</span>
            </div>
            <div className="cm-kpi-card">
              <span className="cm-kpi-val">{formatPoints(stats.storedValue)}</span>
              <span className="cm-kpi-label">Valor en almacén</span>
            </div>
          </>
        )}
      </div>

      {/* OWN SHOP MODE ACTIVATION / CONTROL CARD */}
      <div className={`cm-shop-banner ${shop.enabled ? "is-enabled" : ""}`}>
        <div className="cm-shop-banner-main">
          <div className="cm-shop-icon">
            <Store size={20} />
          </div>
          <div>
            <div className="cm-shop-title-row">
              <h2>Modo Tienda Propia</h2>
              <span className={`cm-shop-pill ${shop.enabled ? "on" : "off"}`}>
                {shop.enabled ? "Activo" : "Desactivado"}
              </span>
              {shop.enabled && dailyClaim.canClaim && (
                <span className="cm-claim-badge">
                  <Sparkles size={11} /> +{formatPoints(dailyClaim.pointsAvailable)} hoy
                </span>
              )}
            </div>
            <p>
              {shop.enabled
                ? "Marca qué muñecas tienes guardadas o expuestas, asígnales un precio en puntos y entra a explorar tu tienda con tu tarjeta RFID."
                : "Actívalo para separar tus muñecas entre expuestas y guardadas, ponerles precio y desbloquearlas comprándolas con puntos diarios."}
            </p>
          </div>
        </div>

        <div className="cm-shop-banner-actions">
          {shop.enabled && (
            <>
              <span className="cm-balance-pill">
                <Coins size={14} /> {formatPoints(shop.pointsBalance)}
              </span>
              <button
                type="button"
                className="btn btn-pink btn-sm"
                onClick={onOpenShop}
              >
                <ShoppingBag size={14} /> Entrar a Mi Tienda →
              </button>
              {stats.storedCount > 0 && (
                <button
                  type="button"
                  className="btn btn-cyan btn-sm"
                  onClick={onOpenWeightedRandom}
                >
                  <Dices size={14} /> Aleatoria
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onOpenShopSettings}
              >
                <Settings size={14} /> Ajustes y RFID
              </button>
            </>
          )}
          <label className="cm-toggle-pill">
            <input
              type="checkbox"
              checked={shop.enabled}
              onChange={(e) => onToggleShopEnabled(e.target.checked)}
            />
            <span>{shop.enabled ? "Activado" : "Activar modo tienda"}</span>
          </label>
        </div>
      </div>

      {/* SUB-TABS & FILTERS */}
      <div className="cm-controls-bar">
        <div className="cm-tabs" role="tablist" aria-label="Filtrar mi colección">
          <button
            type="button"
            className={effectiveTab === "owned" ? "active" : ""}
            onClick={() => setTab("owned")}
          >
            Todas mías <span>{stats.ownedCount}</span>
          </button>
          {shop.enabled && (
            <>
              <button
                type="button"
                className={effectiveTab === "displayed" ? "active" : ""}
                onClick={() => setTab("displayed")}
              >
                <Eye size={13} /> Expuestas <span>{stats.displayedCount}</span>
              </button>
              <button
                type="button"
                className={effectiveTab === "stored" ? "active" : ""}
                onClick={() => setTab("stored")}
              >
                <Package size={13} /> Guardadas <span>{stats.storedCount}</span>
              </button>
            </>
          )}
          <button
            type="button"
            className={effectiveTab === "wish" ? "active" : ""}
            onClick={() => setTab("wish")}
          >
            <Heart size={13} /> Wishlist <span>{stats.wishCount}</span>
          </button>
          <button
            type="button"
            className={effectiveTab === "fav" ? "active" : ""}
            onClick={() => setTab("fav")}
          >
            <Star size={13} /> Favoritas <span>{stats.favCount}</span>
          </button>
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
            {shop.enabled && <option value="price-asc">Precio: menor a mayor</option>}
            {shop.enabled && <option value="price-desc">Precio: mayor a menor</option>}
            {shop.enabled && (
              <option value="longest-stored">Más tiempo sin salir</option>
            )}
          </select>
          {effectiveTab === "wish" && onOpenVisualWishlist && (
            <button
              type="button"
              className="btn btn-pink btn-sm"
              onClick={onOpenVisualWishlist}
            >
              <Heart size={13} /> Abrir Wishlist visual →
            </button>
          )}
        </div>
      </div>

      {/* BULK ACTIONS WHEN SHOP ENABLED */}
      {shop.enabled &&
        ownedInFiltered.length > 0 &&
        (effectiveTab === "owned" ||
          effectiveTab === "displayed" ||
          effectiveTab === "stored") && (
          <div className="cm-bulk-strip">
            <div className="cm-bulk-btns">
              <button
                type="button"
                className="mini-btn"
                title="Cambio manual de estado sin registrar fecha de rotación"
                onClick={() =>
                  onBulkSetDisplayStatus(
                    ownedInFiltered.map((i) => i.id),
                    "stored",
                  )
                }
              >
                <Package size={13} /> Marcar {ownedInFiltered.length} como Guardadas
              </button>
              <button
                type="button"
                className="mini-btn"
                title="Cambio manual de estado sin registrar fecha de rotación"
                onClick={() =>
                  onBulkSetDisplayStatus(
                    ownedInFiltered.map((i) => i.id),
                    "displayed",
                  )
                }
              >
                <Eye size={13} /> Marcar {ownedInFiltered.length} como Expuestas
              </button>
            </div>

            <div className="cm-bulk-pricing">
              <label htmlFor="bulkPriceInput">Precio en lote:</label>
              <input
                id="bulkPriceInput"
                type="number"
                inputMode="numeric"
                min={0}
                max={1000000}
                value={bulkPriceInput}
                onChange={(e) => setBulkPriceInput(e.target.value)}
              />
              <span>pts</span>
              <button
                type="button"
                className="mini-btn active"
                onClick={handleApplyBulkPrice}
              >
                Aplicar a {storedInFiltered.length || ownedInFiltered.length}
              </button>
              <button
                type="button"
                className="mini-btn"
                title="Asigna 500 pts a Collector y el precio base al resto"
                onClick={handleAutoPrice}
              >
                <Sparkles size={12} /> Auto-precio
              </button>
            </div>
          </div>
        )}

      {/* LIST / EMPTY STATE */}
      {!filteredList.length ? (
        <div className="empty-state">
          <Sparkles size={34} color="#e11d74" />
          <h3>
            {effectiveTab === "stored"
              ? "No tienes muñecas guardadas en tu almacén"
              : effectiveTab === "displayed"
                ? "No tienes muñecas expuestas con este filtro"
                : effectiveTab === "wish"
                  ? "Tu Wishlist está vacía"
                  : effectiveTab === "fav"
                    ? "Aún no tienes muñecas favoritas"
                    : "Aún no has marcado muñecas en tu colección"}
          </h3>
          <p>
            {effectiveTab === "stored"
              ? "En la pestaña «Todas mías» puedes marcar cuáles quieres guardar para comprarlas después en tu tienda."
              : "Explora el archivo del catálogo para añadir piezas a tu colección o sube fotos de tus muñecas propias."}
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-pink"
              onClick={
                effectiveTab === "stored" ? () => setTab("owned") : onGoToCatalog
              }
            >
              <Compass size={15} />{" "}
              {effectiveTab === "stored" ? "Ver Todas mías" : "Explorar archivo"}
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
            const hasCustomPrice = typeof shopPrices[item.id] === "number";
            const noteText = (notes[item.id] || "").trim();
            const waitInfo = computeStorageWaitInfo(item.id, dollRotation);

            return (
              <article
                key={item.id}
                className={`cm-item-card ${st === "stored" && isOwned ? "is-stored" : ""}`}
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
                    <>
                      <div className="cm-shop-row">
                        <div className="segmented cm-status-seg">
                          <button
                            type="button"
                            title="Cambio manual silencioso (no registra fecha de rotación)"
                            className={st === "displayed" ? "active" : ""}
                            onClick={() => onSetDisplayStatus(item.id, "displayed")}
                          >
                            <Eye size={12} /> Expuesta
                          </button>
                          <button
                            type="button"
                            title="Cambio manual silencioso (no registra fecha de rotación)"
                            className={st === "stored" ? "active" : ""}
                            onClick={() => onSetDisplayStatus(item.id, "stored")}
                          >
                            <Package size={12} /> Guardada
                          </button>
                        </div>

                        <label className="cm-price-field">
                          <span>Precio</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={1000000}
                            value={hasCustomPrice ? shopPrices[item.id] : ""}
                            placeholder={String(shop.defaultDollPrice)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === "") {
                                onSetShopPrice(item.id, null);
                              } else {
                                const parsed = Math.max(
                                  0,
                                  Math.min(1_000_000, Math.round(Number(raw) || 0)),
                                );
                                onSetShopPrice(item.id, parsed);
                              }
                            }}
                          />
                          <small>pts</small>
                        </label>
                      </div>

                      {(st === "stored" ||
                        waitInfo.lastPurchasedAt ||
                        waitInfo.lastReturnedAt) && (
                        <div className="cm-rotation-meta">
                          {st === "stored" && (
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
                          )}
                          {waitInfo.lastPurchasedAt && (
                            <span>
                              Compra:{" "}
                              {formatShortDateEs(waitInfo.lastPurchasedAt)}
                            </span>
                          )}
                          {waitInfo.lastReturnedAt && (
                            <span>
                              Devolución:{" "}
                              {formatShortDateEs(waitInfo.lastReturnedAt)}
                            </span>
                          )}
                        </div>
                      )}
                    </>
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
                    {shop.enabled && isOwned && st === "stored" && (
                      <button
                        type="button"
                        className="mini-btn active"
                        onClick={() => onBuySingleInShop(item.id)}
                      >
                        <ShoppingBag size={12} /> Comprar ({formatPoints(effectivePrice)})
                      </button>
                    )}
                    {shop.enabled && isOwned && st === "displayed" && (
                      <button
                        type="button"
                        className="mini-btn"
                        title="Devolver al almacén y registrar la fecha en el historial"
                        onClick={() => onReturnDollsToStorage([item.id])}
                      >
                        <RotateCcw size={12} /> Devolver al almacén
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
