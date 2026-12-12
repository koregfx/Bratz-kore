"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Coins,
  CreditCard,
  Dices,
  Eye,
  Flame,
  Gift,
  History,
  Nfc,
  Package,
  Receipt,
  RotateCcw,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Store,
} from "lucide-react";
import type {
  DollItem,
  DollRotationStats,
  DisplayStatus,
  OwnShopState,
  ShopPurchaseItem,
} from "@/types";
import { norm } from "@/utils/catalog";
import {
  buildWeightedStoredPool,
  compareByStorageWait,
  computeDailyClaimInfo,
  computeStorageWaitInfo,
  formatCountdown,
  formatPoints,
  formatShortDateEs,
  formatStorageWaitLabel,
  getDollDisplayStatus,
  getEffectiveDollPrice,
  getPaymentMethodLabel,
  maskRfidUid,
} from "@/utils/shop";

interface ShopViewProps {
  items: DollItem[];
  owned: Record<string, boolean>;
  fav: Record<string, boolean>;
  displayStatus: Record<string, DisplayStatus>;
  shopPrices: Record<string, number>;
  dollRotation: Record<string, DollRotationStats>;
  shop: OwnShopState;
  availableBrands: string[];
  cartIds: string[];
  onClaimDailyPoints: () => void;
  onToggleCart: (dollId: string) => void;
  onClearCart: () => void;
  onCheckoutItems: (purchaseItems: ShopPurchaseItem[]) => void;
  onOpenDoll: (dollId: string) => void;
  onOpenCollectionManager: () => void;
  onOpenShopSettings: () => void;
  onToggleShopEnabled: (enabled: boolean) => void;
  onReturnDollsToStorage: (dollIds: string[], note?: string) => void;
  onOpenWeightedRandom: () => void;
}

type ShopTab = "shelf" | "rotation" | "history";
type ShopSort =
  | "price-asc"
  | "price-desc"
  | "title-asc"
  | "fav"
  | "year-desc"
  | "longest-stored";
type HistoryFilter = "all" | "purchase" | "return" | "points";

export const ShopView: React.FC<ShopViewProps> = ({
  items,
  owned,
  fav,
  displayStatus,
  shopPrices,
  dollRotation,
  shop,
  availableBrands,
  cartIds,
  onClaimDailyPoints,
  onToggleCart,
  onClearCart,
  onCheckoutItems,
  onOpenDoll,
  onOpenCollectionManager,
  onOpenShopSettings,
  onToggleShopEnabled,
  onReturnDollsToStorage,
  onOpenWeightedRandom,
}) => {
  const [tab, setTab] = useState<ShopTab>("shelf");
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("all");
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const [sort, setSort] = useState<ShopSort>("price-asc");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [returnQuery, setReturnQuery] = useState("");
  const [selectedReturnIds, setSelectedReturnIds] = useState<string[]>([]);
  const [showAllRotation, setShowAllRotation] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const nowDate = useMemo(() => new Date(nowTick), [nowTick]);
  const dailyClaim = useMemo(
    () => computeDailyClaimInfo(shop, nowDate),
    [shop, nowDate],
  );

  const storedItems = useMemo(
    () =>
      items.filter(
        (item) =>
          owned[item.id] &&
          getDollDisplayStatus(item.id, displayStatus) === "stored",
      ),
    [items, owned, displayStatus],
  );

  const displayedItems = useMemo(
    () =>
      items.filter(
        (item) =>
          owned[item.id] &&
          getDollDisplayStatus(item.id, displayStatus) === "displayed",
      ),
    [items, owned, displayStatus],
  );

  const weightedStoredPool = useMemo(
    () => buildWeightedStoredPool(storedItems, dollRotation, nowDate),
    [storedItems, dollRotation, nowDate],
  );

  const weightedEntryById = useMemo(
    () => new Map(weightedStoredPool.map((entry) => [entry.item.id, entry])),
    [weightedStoredPool],
  );

  const neverExitedCount = useMemo(
    () =>
      weightedStoredPool.filter(
        (entry) => entry.wait.referenceSource === "never",
      ).length,
    [weightedStoredPool],
  );

  const filteredDisplayed = useMemo(() => {
    const q = norm(returnQuery.trim());
    const list = displayedItems.filter((item) => {
      if (!q) return true;
      const hay = norm(
        `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${item.year || ""}`,
      );
      return hay.includes(q);
    });
    list.sort((a, b) => {
      const aBought = dollRotation[a.id]?.lastPurchasedAt
        ? Date.parse(dollRotation[a.id].lastPurchasedAt!)
        : 0;
      const bBought = dollRotation[b.id]?.lastPurchasedAt
        ? Date.parse(dollRotation[b.id].lastPurchasedAt!)
        : 0;
      if (bBought !== aBought) return bBought - aBought;
      return a.title.localeCompare(b.title, "es");
    });
    return list;
  }, [displayedItems, returnQuery, dollRotation]);

  const displayedIdSet = useMemo(
    () => new Set(displayedItems.map((i) => i.id)),
    [displayedItems],
  );

  const validSelectedReturnIds = useMemo(
    () => selectedReturnIds.filter((id) => displayedIdSet.has(id)),
    [selectedReturnIds, displayedIdSet],
  );

  const filteredTransactions = useMemo(() => {
    return shop.transactions.filter((tx) => {
      if (historyFilter === "purchase") return tx.type === "purchase";
      if (historyFilter === "return") return tx.type === "return";
      if (historyFilter === "points") {
        return tx.type === "daily_claim" || tx.type === "adjustment";
      }
      return true;
    });
  }, [shop.transactions, historyFilter]);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  const totalShelfValue = useMemo(
    () =>
      storedItems.reduce(
        (sum, item) =>
          sum + getEffectiveDollPrice(item.id, shopPrices, shop.defaultDollPrice),
        0,
      ),
    [storedItems, shopPrices, shop.defaultDollPrice],
  );

  const affordableCount = useMemo(
    () =>
      storedItems.filter(
        (item) =>
          getEffectiveDollPrice(item.id, shopPrices, shop.defaultDollPrice) <=
          shop.pointsBalance,
      ).length,
    [storedItems, shopPrices, shop.defaultDollPrice, shop.pointsBalance],
  );

  const filteredShelf = useMemo(() => {
    const q = norm(query.trim());
    const list = storedItems.filter((item) => {
      if (brand !== "all" && item.brand !== brand) return false;
      const price = getEffectiveDollPrice(
        item.id,
        shopPrices,
        shop.defaultDollPrice,
      );
      if (onlyAffordable && price > shop.pointsBalance) return false;
      if (q) {
        const hay = norm(
          `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${item.year || ""}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const priceA = getEffectiveDollPrice(a.id, shopPrices, shop.defaultDollPrice);
      const priceB = getEffectiveDollPrice(b.id, shopPrices, shop.defaultDollPrice);
      switch (sort) {
        case "price-desc":
          return priceB - priceA || a.title.localeCompare(b.title, "es");
        case "title-asc":
          return a.title.localeCompare(b.title, "es");
        case "fav":
          return (
            Number(Boolean(fav[b.id])) - Number(Boolean(fav[a.id])) ||
            priceA - priceB
          );
        case "year-desc":
          return (b.year || 0) - (a.year || 0) || priceA - priceB;
        case "longest-stored":
          return (
            compareByStorageWait(a.id, b.id, dollRotation, nowDate) ||
            priceA - priceB ||
            a.title.localeCompare(b.title, "es")
          );
        default:
          return priceA - priceB || a.title.localeCompare(b.title, "es");
      }
    });
    return list;
  }, [
    storedItems,
    brand,
    onlyAffordable,
    query,
    sort,
    shopPrices,
    shop.defaultDollPrice,
    shop.pointsBalance,
    fav,
    dollRotation,
    nowDate,
  ]);

  const cartSet = useMemo(() => new Set(cartIds), [cartIds]);
  const cartPurchaseItems = useMemo<ShopPurchaseItem[]>(() => {
    return cartIds
      .map((id) => itemById.get(id))
      .filter((item): item is DollItem => Boolean(item))
      .filter(
        (item) =>
          owned[item.id] &&
          getDollDisplayStatus(item.id, displayStatus) === "stored",
      )
      .map((item) => ({
        dollId: item.id,
        title: item.title,
        price: getEffectiveDollPrice(
          item.id,
          shopPrices,
          shop.defaultDollPrice,
        ),
        cover: item.cover,
      }));
  }, [cartIds, itemById, owned, displayStatus, shopPrices, shop.defaultDollPrice]);

  const cartTotal = useMemo(
    () => cartPurchaseItems.reduce((sum, it) => sum + it.price, 0),
    [cartPurchaseItems],
  );

  if (!shop.enabled) {
    return (
      <section className="shop-view">
        <div className="empty-state">
          <Store size={38} color="var(--accent)" />
          <h3>Modo Tienda Propia desactivado</h3>
          <p>
            Actívalo para marcar qué muñecas tienes guardadas, ponerles precio y
            explorar tu propio escaparate comprándolas con puntos diarios y
            tarjeta RFID.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-pink"
              onClick={() => onToggleShopEnabled(true)}
            >
              <Sparkles size={15} /> Activar Mi Tienda Propia
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onOpenCollectionManager}
            >
              Ir a Mi Colección
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="shop-view" aria-label={shop.shopName}>
      {/* BOUTIQUE WALLET & DAILY POINTS HERO */}
      <div className="shop-wallet-hero">
        <div className="shop-hero-info">
          <div className="shop-hero-eyebrow">
            <Store size={13} /> ESCAPARATE PRIVADO · MODO TIENDA PROPIA
          </div>
          <h2 className="shop-hero-title">{shop.shopName}</h2>
          <p className="shop-hero-sub">
            <strong>{storedItems.length}</strong>{" "}
            {storedItems.length === 1
              ? "muñeca guardada en venta"
              : "muñecas guardadas en venta"}{" "}
            · Valor total{" "}
            <strong>{formatPoints(totalShelfValue)}</strong>
          </p>

          <div className="shop-hero-badges">
            {shop.streakDays > 0 && (
              <span className="shop-meta-pill streak">
                <Flame size={13} /> Racha: {shop.streakDays}{" "}
                {shop.streakDays === 1 ? "día" : "días"}
              </span>
            )}
            <span className="shop-meta-pill">
              <CreditCard size={13} />{" "}
              {shop.linkedCard
                ? `${shop.linkedCard.label} (${maskRfidUid(shop.linkedCard.uid)})`
                : "Tarjeta contactless lista"}
            </span>
            <button
              type="button"
              className="mini-btn"
              onClick={onOpenShopSettings}
            >
              <Settings size={12} /> Configurar tienda y RFID
            </button>
            <button
              type="button"
              className="mini-btn"
              onClick={onOpenCollectionManager}
            >
              <Package size={12} /> Gestionar stock
            </button>
            {storedItems.length > 0 && (
              <button
                type="button"
                className="mini-btn active"
                onClick={onOpenWeightedRandom}
              >
                <Dices size={12} /> Aleatoria ponderada
              </button>
            )}
          </div>
        </div>

        <div className="shop-wallet-card">
          <div className="shop-balance-block">
            <span className="shop-balance-label">TU SALDO DISPONIBLE</span>
            <strong className="shop-balance-val">
              <Coins size={22} /> {formatPoints(shop.pointsBalance)}
            </strong>
          </div>

          <div className={`shop-daily-box ${dailyClaim.canClaim ? "ready" : "claimed"}`}>
            {dailyClaim.canClaim ? (
              <>
                <div className="shop-daily-copy">
                  <strong>
                    <Gift size={14} />{" "}
                    {dailyClaim.isFirstClaim
                      ? "Recompensa diaria disponible"
                      : dailyClaim.daysPending > 1
                        ? `¡${dailyClaim.daysPending} días acumulados!`
                        : "¡Tus puntos diarios te esperan!"}
                  </strong>
                  <span>
                    +{formatPoints(shop.dailyPoints)} al día · Pasa por caja
                    cuando quieras
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-pink"
                  onClick={onClaimDailyPoints}
                >
                  <Sparkles size={15} /> Cobrar +{formatPoints(dailyClaim.pointsAvailable)}
                </button>
              </>
            ) : (
              <div className="shop-daily-copy">
                <strong>
                  <Check size={14} /> Puntos de hoy cobrados
                </strong>
                <span>
                  Próximos +{formatPoints(shop.dailyPoints)} en{" "}
                  <strong>{formatCountdown(dailyClaim.msUntilNextDay)}</strong>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SHOP TABS */}
      <div className="cm-tabs" role="tablist">
        <button
          type="button"
          className={tab === "shelf" ? "active" : ""}
          onClick={() => setTab("shelf")}
        >
          <ShoppingBag size={14} /> Escaparate <span>{storedItems.length}</span>
        </button>
        <button
          type="button"
          className={tab === "rotation" ? "active" : ""}
          onClick={() => setTab("rotation")}
        >
          <Clock size={14} /> Rotación y almacén{" "}
          <span>{shop.rotationLog.length}</span>
        </button>
        <button
          type="button"
          className={tab === "history" ? "active" : ""}
          onClick={() => setTab("history")}
        >
          <History size={14} /> Tickets y movimientos{" "}
          <span>{shop.transactions.length}</span>
        </button>
      </div>

      {tab === "shelf" ? (
        <>
          {/* STOREFRONT TOOLBAR */}
          <div className="shop-toolbar">
            <div className="search-box">
              <Search size={15} className="search-icon" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar en tu tienda por nombre, personaje, línea..."
              />
            </div>

            <div className="shop-filter-pills">
              <button
                type="button"
                className={`chip ${!onlyAffordable ? "active" : ""}`}
                onClick={() => setOnlyAffordable(false)}
              >
                Todas en stock <span className="chip-count">{storedItems.length}</span>
              </button>
              <button
                type="button"
                className={`chip ${onlyAffordable ? "active" : ""}`}
                onClick={() => setOnlyAffordable((v) => !v)}
              >
                Me alcanza el saldo{" "}
                <span className="chip-count">{affordableCount}</span>
              </button>
              {availableBrands.length > 1 && (
                <select
                  className="ctrl"
                  aria-label="Filtrar por colección en tienda"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                >
                  <option value="all">Todas las marcas</option>
                  {availableBrands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}
              <select
                className="ctrl"
                aria-label="Ordenar escaparate"
                value={sort}
                onChange={(e) => setSort(e.target.value as ShopSort)}
              >
                <option value="price-asc">Precio: menor a mayor</option>
                <option value="price-desc">Precio: mayor a menor</option>
                <option value="longest-stored">Más tiempo sin salir</option>
                <option value="title-asc">Título: A → Z</option>
                <option value="fav">Favoritas primero</option>
                <option value="year-desc">Año: recientes</option>
              </select>
              {storedItems.length > 0 && (
                <button
                  type="button"
                  className="mini-btn active"
                  title="Elegir una muñeca aleatoria priorizando las que llevan más tiempo sin salir"
                  onClick={onOpenWeightedRandom}
                >
                  <Dices size={13} /> Aleatoria
                </button>
              )}
            </div>
          </div>

          {!storedItems.length ? (
            <div className="empty-state">
              <Package size={36} color="var(--accent)" />
              <h3>Tu escaparate está vacío</h3>
              <p>
                Marca muñecas de tu colección como «Guardadas» y ponles un precio
                en puntos para poder explorarlas y comprarlas aquí.
              </p>
              <button
                type="button"
                className="btn btn-pink"
                onClick={onOpenCollectionManager}
              >
                <Package size={15} /> Gestionar muñecas en Mi Colección
              </button>
            </div>
          ) : !filteredShelf.length ? (
            <div className="empty-state">
              <ShoppingBag size={34} color="var(--accent)" />
              <h3>Ninguna muñeca coincide con este filtro</h3>
              <p>Prueba quitando el filtro de saldo o buscando otro nombre.</p>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setQuery("");
                  setBrand("all");
                  setOnlyAffordable(false);
                }}
              >
                Ver todo el escaparate ({storedItems.length})
              </button>
            </div>
          ) : (
            <div className="shop-grid">
              {filteredShelf.map((item) => {
                const price = getEffectiveDollPrice(
                  item.id,
                  shopPrices,
                  shop.defaultDollPrice,
                );
                const canAfford = shop.pointsBalance >= price;
                const progressPct =
                  price > 0
                    ? Math.min(
                        100,
                        Math.round((shop.pointsBalance / price) * 100),
                      )
                    : 100;
                const missing = Math.max(0, price - shop.pointsBalance);
                const inCart = cartSet.has(item.id);
                const waitInfo =
                  weightedEntryById.get(item.id)?.wait ||
                  computeStorageWaitInfo(item.id, dollRotation, nowDate);
                const lastExitOrReturnDate = waitInfo.referenceAt
                  ? formatShortDateEs(waitInfo.referenceAt)
                  : "";

                return (
                  <article
                    key={item.id}
                    className={`shop-product-card ${canAfford ? "is-affordable" : ""} ${
                      inCart ? "in-cart" : ""
                    }`}
                  >
                    <div
                      className="shop-product-media"
                      onClick={() => onOpenDoll(item.id)}
                    >
                      <div className="media-top-badges">
                        <div className="badge-cluster">
                          {item.brand && (
                            <span className="pill pill-year">{item.brand}</span>
                          )}
                          <span className="pill pill-stored">Guardada</span>
                        </div>
                        <span className="shop-price-tag">
                          {formatPoints(price)}
                        </span>
                      </div>
                      <img
                        className="primary-img"
                        src={item.cover}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    </div>

                    <div className="shop-product-body">
                      <div className="card-meta-row">
                        <span className="char-tag">{item.character}</span>
                        <span className="line-tag" title={item.line}>
                          {item.line}
                        </span>
                      </div>
                      <h3
                        className="card-title"
                        title={item.title}
                        onClick={() => onOpenDoll(item.id)}
                      >
                        {item.title}
                      </h3>

                      <div className="shop-wait-row">
                        <span
                          className={`shop-wait-badge ${
                            waitInfo.referenceSource === "never"
                              ? "is-never"
                              : "is-waiting"
                          }`}
                        >
                          <Clock size={11} />{" "}
                          {formatStorageWaitLabel(waitInfo)}
                        </span>
                        {lastExitOrReturnDate && (
                          <span className="shop-wait-date">
                            {waitInfo.referenceSource === "returned"
                              ? `Devuelta ${lastExitOrReturnDate}`
                              : `Comprada ${lastExitOrReturnDate}`}
                          </span>
                        )}
                      </div>

                      {!canAfford && (
                        <div className="shop-afford-progress">
                          <div className="progress-track">
                            <div
                              className="progress-fill"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <span>
                            {progressPct}% · Te faltan {formatPoints(missing)}
                          </span>
                        </div>
                      )}

                      <div className="shop-product-actions">
                        <button
                          type="button"
                          className={`btn ${canAfford ? "btn-pink" : "btn-ghost"} btn-sm`}
                          style={{ flex: 1, justifyContent: "center" }}
                          disabled={!canAfford}
                          onClick={() =>
                            onCheckoutItems([
                              {
                                dollId: item.id,
                                title: item.title,
                                price,
                                cover: item.cover,
                              },
                            ])
                          }
                        >
                          <Nfc size={14} />{" "}
                          {canAfford
                            ? `Comprar · ${formatPoints(price)}`
                            : `Faltan ${formatPoints(missing)}`}
                        </button>
                        <button
                          type="button"
                          className={`mini-btn ${inCart ? "active" : ""}`}
                          title={inCart ? "Quitar de la cesta" : "Añadir a la cesta"}
                          onClick={() => onToggleCart(item.id)}
                        >
                          {inCart ? "En cesta ✓" : "+ Cesta"}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : tab === "rotation" ? (
        <div className="shop-rotation-section">
          <div className="shop-rotation-kpis">
            <div className="cm-kpi-card">
              <span className="cm-kpi-val">{storedItems.length}</span>
              <span className="cm-kpi-label">En almacén</span>
            </div>
            <div className="cm-kpi-card cm-kpi-stored">
              <span className="cm-kpi-val">{neverExitedCount}</span>
              <span className="cm-kpi-label">Nunca han salido</span>
            </div>
            <div className="cm-kpi-card cm-kpi-displayed">
              <span className="cm-kpi-val">{displayedItems.length}</span>
              <span className="cm-kpi-label">En vitrina ahora</span>
            </div>
            <div className="cm-kpi-card">
              <span className="cm-kpi-val">{shop.rotationLog.length}</span>
              <span className="cm-kpi-label">Eventos registrados</span>
            </div>
          </div>

          {/* LONGEST WAITING IN STORAGE */}
          <div className="shop-rotation-card">
            <div className="shop-rotation-head">
              <div>
                <h3>Más tiempo sin salir del almacén</h3>
                <p>
                  Ordenadas por prioridad para salir primero: las que nunca han
                  salido encabezan el ranking seguidas por las que llevan más
                  días guardadas tras una devolución o compra.
                </p>
              </div>
              {storedItems.length > 0 && (
                <button
                  type="button"
                  className="btn btn-pink btn-sm"
                  onClick={onOpenWeightedRandom}
                >
                  <Dices size={14} /> Elegir muñeca aleatoria (ponderada)
                </button>
              )}
            </div>

            {!weightedStoredPool.length ? (
              <div className="empty-state" style={{ padding: "28px 18px" }}>
                <Package size={30} color="var(--accent)" />
                <h3>No hay muñecas guardadas en almacén</h3>
                <p>
                  Cuando devuelvas muñecas expuestas con el botón «Devolver al
                  almacén», aparecerán aquí con su contador de días.
                </p>
              </div>
            ) : (
              <>
                <div className="shop-rotation-list">
                  {(showAllRotation
                    ? weightedStoredPool
                    : weightedStoredPool.slice(0, 30)
                  ).map((entry, idx) => {
                    const price = getEffectiveDollPrice(
                      entry.item.id,
                      shopPrices,
                      shop.defaultDollPrice,
                    );
                    const canAfford = shop.pointsBalance >= price;
                    return (
                      <div key={entry.item.id} className="shop-rotation-row">
                        <span className="shop-rot-rank">#{idx + 1}</span>
                        <img
                          className="shop-rot-thumb"
                          src={entry.item.cover}
                          alt=""
                          referrerPolicy="no-referrer"
                          onClick={() => onOpenDoll(entry.item.id)}
                        />
                        <div className="shop-rot-main">
                          <div className="shop-rot-title-row">
                            <strong onClick={() => onOpenDoll(entry.item.id)}>
                              {entry.item.title}
                            </strong>
                            <span
                              className={`shop-wait-badge ${
                                entry.wait.referenceSource === "never"
                                  ? "is-never"
                                  : "is-waiting"
                              }`}
                            >
                              <Clock size={11} />{" "}
                              {formatStorageWaitLabel(entry.wait)}
                            </span>
                            <span className="shop-rot-prob">
                              {(entry.probability * 100).toFixed(1)}% prob.
                            </span>
                          </div>
                          <div className="shop-rot-sub">
                            <span>
                              {entry.item.brand ? `${entry.item.brand} · ` : ""}
                              {entry.item.character} · {entry.item.line}
                            </span>
                            <span>
                              Última compra:{" "}
                              {entry.wait.lastPurchasedAt
                                ? `${formatShortDateEs(entry.wait.lastPurchasedAt)} (${entry.wait.purchaseCount}×)`
                                : "Nunca"}
                            </span>
                            <span>
                              Última devolución:{" "}
                              {entry.wait.lastReturnedAt
                                ? `${formatShortDateEs(entry.wait.lastReturnedAt)} (${entry.wait.returnCount}×)`
                                : "Nunca"}
                            </span>
                          </div>
                        </div>
                        <div className="shop-rot-actions">
                          <button
                            type="button"
                            className={`mini-btn ${canAfford ? "active" : ""}`}
                            disabled={!canAfford}
                            onClick={() =>
                              onCheckoutItems([
                                {
                                  dollId: entry.item.id,
                                  title: entry.item.title,
                                  price,
                                  cover: entry.item.cover,
                                },
                              ])
                            }
                          >
                            <Nfc size={12} /> {formatPoints(price)}
                          </button>
                          <button
                            type="button"
                            className="mini-btn"
                            onClick={() => onOpenDoll(entry.item.id)}
                          >
                            Ver
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {weightedStoredPool.length > 30 && (
                  <div style={{ display: "flex", justifyContent: "center", paddingTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowAllRotation((v) => !v)}
                    >
                      {showAllRotation
                        ? "Mostrar Top 30"
                        : `Ver todas las guardadas (${weightedStoredPool.length})`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* DISPLAYED DOLLS -> EXPLICIT RETURN ACTION */}
          <div className="shop-rotation-card">
            <div className="shop-rotation-head">
              <div>
                <h3>
                  <Eye size={16} style={{ verticalAlign: "-2px" }} /> En vitrina ·
                  Devolver al almacén ({displayedItems.length})
                </h3>
                <p>
                  Usa esta acción explícita cuando devuelvas muñecas reales al
                  almacén para guardar la fecha. Cambiar el estado manualmente en
                  Mi Colección no modifica el historial.
                </p>
              </div>
            </div>

            {displayedItems.length > 0 && (
              <div className="shop-return-bar">
                <div className="search-box" style={{ minWidth: 200 }}>
                  <Search size={15} className="search-icon" />
                  <input
                    type="search"
                    value={returnQuery}
                    onChange={(e) => setReturnQuery(e.target.value)}
                    placeholder="Buscar muñeca en vitrina..."
                  />
                </div>
                {validSelectedReturnIds.length > 0 && (
                  <div className="shop-return-bulk-actions">
                    <button
                      type="button"
                      className="btn btn-pink btn-sm"
                      onClick={() => {
                        onReturnDollsToStorage(validSelectedReturnIds);
                        setSelectedReturnIds([]);
                      }}
                    >
                      <RotateCcw size={13} /> Devolver{" "}
                      {validSelectedReturnIds.length} al almacén
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => setSelectedReturnIds([])}
                    >
                      Limpiar
                    </button>
                  </div>
                )}
              </div>
            )}

            {!filteredDisplayed.length ? (
              <div className="empty-state" style={{ padding: "26px 18px" }}>
                <Eye size={28} color="var(--accent)" />
                <h3>
                  {displayedItems.length === 0
                    ? "No tienes muñecas en vitrina ahora mismo"
                    : "Ninguna muñeca en vitrina coincide con la búsqueda"}
                </h3>
                <p>
                  {displayedItems.length === 0
                    ? "Cuando compres una muñeca en el escaparate aparecerá aquí para poder devolverla más adelante."
                    : "Prueba con otro término de búsqueda."}
                </p>
              </div>
            ) : (
              <div className="shop-rotation-list">
                {filteredDisplayed.slice(0, 60).map((item) => {
                  const rot = dollRotation[item.id];
                  const isChecked = validSelectedReturnIds.includes(item.id);
                  return (
                    <div key={item.id} className="shop-rotation-row">
                      <input
                        type="checkbox"
                        className="shop-rot-check"
                        aria-label={`Seleccionar ${item.title}`}
                        checked={isChecked}
                        onChange={(e) => {
                          setSelectedReturnIds((prev) =>
                            e.target.checked
                              ? [...prev.filter((x) => x !== item.id), item.id]
                              : prev.filter((x) => x !== item.id),
                          );
                        }}
                      />
                      <img
                        className="shop-rot-thumb"
                        src={item.cover}
                        alt=""
                        referrerPolicy="no-referrer"
                        onClick={() => onOpenDoll(item.id)}
                      />
                      <div className="shop-rot-main">
                        <div className="shop-rot-title-row">
                          <strong onClick={() => onOpenDoll(item.id)}>
                            {item.title}
                          </strong>
                        </div>
                        <div className="shop-rot-sub">
                          <span>
                            {item.brand ? `${item.brand} · ` : ""}
                            {item.character} · {item.line}
                          </span>
                          <span>
                            Última compra:{" "}
                            {rot?.lastPurchasedAt
                              ? `${formatShortDateEs(rot.lastPurchasedAt)} (${rot.purchaseCount}×)`
                              : "Sin compra previa"}
                          </span>
                          {rot?.lastReturnedAt && (
                            <span>
                              Última devolución:{" "}
                              {formatShortDateEs(rot.lastReturnedAt)} (
                              {rot.returnCount}×)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="shop-rot-actions">
                        <button
                          type="button"
                          className="mini-btn active"
                          onClick={() => onReturnDollsToStorage([item.id])}
                        >
                          <RotateCcw size={12} /> Devolver al almacén
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="shop-history-list">
          {shop.transactions.length > 0 && (
            <div className="shop-filter-pills">
              {(
                [
                  ["all", "Todos"],
                  ["purchase", "Compras"],
                  ["return", "Devoluciones"],
                  ["points", "Puntos"],
                ] as [HistoryFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`chip ${historyFilter === key ? "active" : ""}`}
                  onClick={() => setHistoryFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {!filteredTransactions.length ? (
            <div className="empty-state">
              <Receipt size={34} color="var(--accent)" />
              <h3>
                {!shop.transactions.length
                  ? "Aún no hay movimientos"
                  : "Sin movimientos en este filtro"}
              </h3>
              <p>
                {!shop.transactions.length
                  ? "Cuando cobres tus puntos diarios, compres una muñeca o la devuelvas al almacén aparecerán aquí tus registros."
                  : "Prueba seleccionando «Todos» para ver el historial completo."}
              </p>
            </div>
          ) : (
            filteredTransactions.map((tx) => (
              <article key={tx.id} className="shop-tx-card">
                <div className="shop-tx-top">
                  <div className="shop-tx-title-wrap">
                    <span className={`shop-tx-icon tx-${tx.type}`}>
                      {tx.type === "purchase" ? (
                        <Receipt size={16} />
                      ) : tx.type === "return" ? (
                        <RotateCcw size={16} />
                      ) : tx.type === "daily_claim" ? (
                        <Gift size={16} />
                      ) : (
                        <Coins size={16} />
                      )}
                    </span>
                    <div>
                      <strong>{tx.note || "Movimiento de tienda"}</strong>
                      <span>
                        {new Date(tx.createdAt).toLocaleString("es-ES", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                        {tx.paymentMethod
                          ? ` · ${getPaymentMethodLabel(tx.paymentMethod)}`
                          : ""}
                        {tx.cardUid ? ` (${maskRfidUid(tx.cardUid)})` : ""}
                      </span>
                    </div>
                  </div>
                  <div className="shop-tx-amounts">
                    {tx.type === "return" ? (
                      <span className="pill pill-stored">Devolución</span>
                    ) : (
                      <strong className={tx.amount >= 0 ? "pos" : "neg"}>
                        {tx.amount >= 0 ? "+" : ""}
                        {formatPoints(tx.amount)}
                      </strong>
                    )}
                    <span>Saldo: {formatPoints(tx.balanceAfter)}</span>
                  </div>
                </div>

                {tx.items && tx.items.length > 0 && (
                  <div className="shop-tx-items">
                    {tx.items.map((it) => {
                      const liveItem = itemById.get(it.dollId);
                      const isOwned = Boolean(owned[it.dollId]);
                      const isCurrentlyDisplayed =
                        isOwned &&
                        getDollDisplayStatus(it.dollId, displayStatus) ===
                          "displayed";
                      return (
                        <div key={it.dollId} className="shop-tx-item-chip">
                          {(liveItem?.cover || it.cover) && (
                            <img
                              src={liveItem?.cover || it.cover}
                              alt=""
                              referrerPolicy="no-referrer"
                            />
                          )}
                          <button
                            type="button"
                            className="shop-tx-item-link"
                            onClick={() => onOpenDoll(it.dollId)}
                          >
                            {it.title} ({formatPoints(it.price)})
                          </button>
                          {tx.type === "purchase" && isCurrentlyDisplayed && (
                            <button
                              type="button"
                              className="mini-btn"
                              onClick={() => onReturnDollsToStorage([it.dollId])}
                            >
                              <RotateCcw size={11} /> Devolver al almacén
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* FLOATING CART CHECKOUT BAR */}
      {cartPurchaseItems.length > 0 && (
        <div className="shop-cart-dock" aria-live="polite">
          <div className="compare-thumbs">
            {cartPurchaseItems.slice(0, 4).map((it) => (
              <div
                key={it.dollId}
                className="compare-chip-img"
                title={`Quitar ${it.title}`}
                onClick={() => onToggleCart(it.dollId)}
              >
                {it.cover && (
                  <img src={it.cover} alt="" referrerPolicy="no-referrer" />
                )}
              </div>
            ))}
          </div>
          <div className="shop-cart-meta">
            <strong>
              {cartPurchaseItems.length}{" "}
              {cartPurchaseItems.length === 1 ? "muñeca" : "muñecas"}
            </strong>
            <span>Total: {formatPoints(cartTotal)}</span>
          </div>
          <button
            type="button"
            className="btn btn-pink"
            disabled={shop.pointsBalance < cartTotal}
            onClick={() => onCheckoutItems(cartPurchaseItems)}
          >
            <Nfc size={14} />{" "}
            {shop.pointsBalance >= cartTotal
              ? `Pagar con tarjeta RFID · ${formatPoints(cartTotal)}`
              : `Faltan ${formatPoints(cartTotal - shop.pointsBalance)}`}
          </button>
          <button type="button" className="mini-btn" onClick={onClearCart}>
            Vaciar
          </button>
        </div>
      )}
    </section>
  );
};
