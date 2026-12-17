"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Coins,
  CreditCard,
  Dices,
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
import { compareReleaseYear, norm } from "@/utils/catalog";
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
  onOpenStorage: () => void;
  onOpenCollection: () => void;
  onOpenShopSettings: () => void;
  onToggleShopEnabled: (enabled: boolean) => void;
  onOpenWeightedRandom: () => void;
}

type ShopTab = "shelf" | "history";
type ShopSort =
  | "price-asc"
  | "price-desc"
  | "title-asc"
  | "fav"
  | "year-asc"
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
  onOpenStorage,
  onOpenCollection,
  onOpenShopSettings,
  onToggleShopEnabled,
  onOpenWeightedRandom,
}) => {
  const [tab, setTab] = useState<ShopTab>("shelf");
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("all");
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const [sort, setSort] = useState<ShopSort>("year-asc");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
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

  const weightedStoredPool = useMemo(
    () => buildWeightedStoredPool(storedItems, dollRotation, nowDate),
    [storedItems, dollRotation, nowDate],
  );

  const weightedEntryById = useMemo(
    () => new Map(weightedStoredPool.map((entry) => [entry.item.id, entry])),
    [weightedStoredPool],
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
        case "year-asc":
          return compareReleaseYear(a, b);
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
      <section className="shop-view" aria-label="Mi Tienda Propia">
        <div className="shop-welcome-card">
          <div className="shop-welcome-head">
            <span className="cm-shop-icon">
              <Store size={22} />
            </span>
            <div>
              <h2>Mi Tienda Propia (Juego de rotación opcional)</h2>
              <p>
                Convierte tus muñecas guardadas en tu propia tienda privada para
                sacarlas a la vitrina poco a poco. No gasta dinero real: usa
                puntos diarios virtuales.
              </p>
            </div>
          </div>

          <div className="shop-welcome-steps">
            <div className="shop-welcome-step">
              <strong>1. Elige cuáles están guardadas</strong>
              <span>
                En <b>Almacén y Rotación</b> marcas qué muñecas de tu colección
                están guardadas y les pones un precio en puntos.
              </span>
            </div>
            <div className="shop-welcome-step">
              <strong>2. Cobra puntos cada día</strong>
              <span>
                Entra cuando quieras a cobrar tu recompensa diaria y acumula
                racha.
              </span>
            </div>
            <div className="shop-welcome-step">
              <strong>3. Saca muñecas de tu almacén</strong>
              <span>
                Cómpralas aquí con tus puntos (o tarjeta NFC/RFID) para pasarlas
                a vitrina o saca una aleatoria ponderada.
              </span>
            </div>
          </div>

          <div className="shop-welcome-actions">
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
              onClick={onOpenCollection}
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
      <div
        className="mobile-shop-subnav"
        role="navigation"
        aria-label="Cambiar entre Tienda y Almacén"
      >
        <button type="button" className="active">
          <Store size={14} /> Mi Tienda
        </button>
        <button type="button" onClick={onOpenStorage}>
          <Package size={14} /> Almacén y Rotación
        </button>
      </div>

      {/* BOUTIQUE WALLET & DAILY POINTS HERO */}
      <div className="shop-wallet-hero">
        <div className="shop-hero-info">
          <div className="shop-hero-eyebrow">
            <Store size={13} /> ESCAPARATE PRIVADO · PUNTOS VIRTUALES
          </div>
          <h2 className="shop-hero-title">{shop.shopName}</h2>
          <p className="shop-hero-sub">
            <strong>{storedItems.length}</strong>{" "}
            {storedItems.length === 1
              ? "muñeca en almacén"
              : "muñecas en almacén"}{" "}
            · Valor{" "}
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
              <Settings size={12} /> Ajustes y RFID
            </button>
            <button
              type="button"
              className="mini-btn"
              onClick={onOpenStorage}
            >
              <Package size={12} /> Almacén y Rotación →
            </button>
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
                <option value="year-asc">Año: más antiguas primero</option>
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
                Marca muñecas de tu colección como guardadas en <b>Almacén y
                Rotación</b> y ponles un precio en puntos para comprarlas aquí.
              </p>
              <button
                type="button"
                className="btn btn-pink"
                onClick={onOpenStorage}
              >
                <Package size={15} /> Ir a Almacén y Rotación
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
                          <span className="pill pill-stored">En almacén</span>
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
          <div className="cart-dock-thumbs">
            {cartPurchaseItems.slice(0, 4).map((it) => (
              <div
                key={it.dollId}
                className="cart-dock-thumb"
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
