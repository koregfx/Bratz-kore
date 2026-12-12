"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Dices,
  Eye,
  Nfc,
  Package,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Store,
} from "lucide-react";
import type {
  CollectionDefinition,
  DisplayStatus,
  DollItem,
  DollRotationStats,
  OwnShopState,
  ShopPurchaseItem,
} from "@/types";
import { isCollectorItem, norm } from "@/utils/catalog";
import {
  buildWeightedStoredPool,
  computeStorageWaitInfo,
  DEFAULT_DOLL_PRICE,
  formatPoints,
  formatShortDateEs,
  formatStorageWaitLabel,
  getDollDisplayStatus,
  getEffectiveDollPrice,
} from "@/utils/shop";

interface StorageRotationViewProps {
  items: DollItem[];
  owned: Record<string, boolean>;
  displayStatus: Record<string, DisplayStatus>;
  shopPrices: Record<string, number>;
  dollRotation: Record<string, DollRotationStats>;
  shop: OwnShopState;
  availableBrands: string[];
  collectionsByName: Map<string, CollectionDefinition>;
  onOpenDoll: (dollId: string) => void;
  onSetDisplayStatus: (dollId: string, status: DisplayStatus) => void;
  onBulkSetDisplayStatus: (dollIds: string[], status: DisplayStatus) => void;
  onSetShopPrice: (dollId: string, price: number | null) => void;
  onBulkSetShopPrices: (priceMap: Record<string, number>) => void;
  onCheckoutItems: (purchaseItems: ShopPurchaseItem[]) => void;
  onReturnDollsToStorage: (dollIds: string[], note?: string) => void;
  onOpenWeightedRandom: () => void;
  onOpenShop: () => void;
  onOpenCollection: () => void;
  onToggleShopEnabled: (enabled: boolean) => void;
}

type StorageTab = "waiting" | "returns" | "stock";
type StockStatusFilter = "all" | "stored" | "displayed";

export const StorageRotationView: React.FC<StorageRotationViewProps> = ({
  items,
  owned,
  displayStatus,
  shopPrices,
  dollRotation,
  shop,
  availableBrands,
  collectionsByName,
  onOpenDoll,
  onSetDisplayStatus,
  onBulkSetDisplayStatus,
  onSetShopPrice,
  onBulkSetShopPrices,
  onCheckoutItems,
  onReturnDollsToStorage,
  onOpenWeightedRandom,
  onOpenShop,
  onOpenCollection,
  onToggleShopEnabled,
}) => {
  const [tab, setTab] = useState<StorageTab>("waiting");
  const [showAllRotation, setShowAllRotation] = useState(false);
  const [returnQuery, setReturnQuery] = useState("");
  const [selectedReturnIds, setSelectedReturnIds] = useState<string[]>([]);
  const [stockQuery, setStockQuery] = useState("");
  const [stockBrand, setStockBrand] = useState("all");
  const [stockFilter, setStockFilter] = useState<StockStatusFilter>("all");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkPriceInput, setBulkPriceInput] = useState(
    String(shop.defaultDollPrice || DEFAULT_DOLL_PRICE),
  );
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const nowDate = useMemo(() => new Date(nowTick), [nowTick]);

  const ownedItems = useMemo(
    () => items.filter((item) => Boolean(owned[item.id])),
    [items, owned],
  );

  const storedItems = useMemo(
    () =>
      ownedItems.filter(
        (item) => getDollDisplayStatus(item.id, displayStatus) === "stored",
      ),
    [ownedItems, displayStatus],
  );

  const displayedItems = useMemo(
    () =>
      ownedItems.filter(
        (item) => getDollDisplayStatus(item.id, displayStatus) === "displayed",
      ),
    [ownedItems, displayStatus],
  );

  const weightedStoredPool = useMemo(
    () => buildWeightedStoredPool(storedItems, dollRotation, nowDate),
    [storedItems, dollRotation, nowDate],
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

  const filteredStock = useMemo(() => {
    const q = norm(stockQuery.trim());
    const list = ownedItems.filter((item) => {
      if (stockBrand !== "all" && item.brand !== stockBrand) return false;
      const st = getDollDisplayStatus(item.id, displayStatus);
      if (stockFilter !== "all" && st !== stockFilter) return false;
      if (q) {
        const hay = norm(
          `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${item.year || ""}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    list.sort((a, b) => a.title.localeCompare(b.title, "es"));
    return list;
  }, [ownedItems, stockBrand, stockFilter, stockQuery, displayStatus]);

  const storedInStockFilter = useMemo(
    () =>
      filteredStock.filter(
        (i) => getDollDisplayStatus(i.id, displayStatus) === "stored",
      ),
    [filteredStock, displayStatus],
  );

  const handleApplyBulkPrice = () => {
    const val = Math.max(
      0,
      Math.min(1_000_000, Math.round(Number(bulkPriceInput) || 0)),
    );
    const target = storedInStockFilter.length ? storedInStockFilter : filteredStock;
    if (!target.length) return;
    const priceMap: Record<string, number> = {};
    for (const item of target) {
      priceMap[item.id] = val;
    }
    onBulkSetShopPrices(priceMap);
  };

  const handleAutoPrice = () => {
    const target = storedInStockFilter.length ? storedInStockFilter : filteredStock;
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

  if (!shop.enabled) {
    return (
      <section className="shop-view" aria-label="Almacén y Rotación">
        <div className="empty-state">
          <Package size={38} color="var(--accent)" />
          <h3>Almacén y Rotación forma parte de Mi Tienda</h3>
          <p>
            Activa el Modo Tienda Propia para separar tus muñecas entre
            almacén y vitrina, ponerles precio en puntos, registrar
            devoluciones y elegir aleatorias priorizando las que llevan más
            tiempo guardadas.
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
              onClick={() => onToggleShopEnabled(true)}
            >
              <Sparkles size={15} /> Activar Mi Tienda Propia
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onOpenCollection}
            >
              Volver a Mi Colección
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="shop-view" aria-label="Almacén y Rotación">
      <div className="mobile-shop-subnav" role="navigation" aria-label="Cambiar entre Tienda y Almacén">
        <button type="button" onClick={onOpenShop}>
          <Store size={14} /> Mi Tienda
        </button>
        <button type="button" className="active">
          <Package size={14} /> Almacén y Rotación
        </button>
      </div>

      <div className="section-intro-bar">
        <div className="section-intro-copy">
          <h2>Almacén y Rotación</h2>
          <p>
            Organiza qué muñecas están en almacén o vitrina, sus precios en
            puntos y cuáles llevan más tiempo sin salir.
          </p>
        </div>
        <div className="section-intro-actions">
          {storedItems.length > 0 && (
            <button
              type="button"
              className="btn btn-pink btn-sm"
              onClick={onOpenWeightedRandom}
            >
              <Dices size={14} /> Aleatoria ponderada
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onOpenShop}
          >
            <Store size={14} /> Ir a Mi Tienda
          </button>
        </div>
      </div>

      <div className="cm-kpi-grid">
        <div className="cm-kpi-card cm-kpi-stored">
          <span className="cm-kpi-val">{storedItems.length}</span>
          <span className="cm-kpi-label">En almacén</span>
        </div>
        <div className="cm-kpi-card">
          <span className="cm-kpi-val">{neverExitedCount}</span>
          <span className="cm-kpi-label">Nunca han salido</span>
        </div>
        <div className="cm-kpi-card cm-kpi-displayed">
          <span className="cm-kpi-val">{displayedItems.length}</span>
          <span className="cm-kpi-label">En vitrina</span>
        </div>
        <div className="cm-kpi-card">
          <span className="cm-kpi-val">{shop.rotationLog.length}</span>
          <span className="cm-kpi-label">Movimientos</span>
        </div>
      </div>

      <div className="cm-tabs" role="tablist" aria-label="Subsecciones de almacén">
        <button
          type="button"
          className={tab === "waiting" ? "active" : ""}
          onClick={() => setTab("waiting")}
        >
          <Clock size={14} /> Más tiempo sin salir{" "}
          <span>{storedItems.length}</span>
        </button>
        <button
          type="button"
          className={tab === "returns" ? "active" : ""}
          onClick={() => setTab("returns")}
        >
          <RotateCcw size={14} /> Devolver al almacén{" "}
          <span>{displayedItems.length}</span>
        </button>
        <button
          type="button"
          className={tab === "stock" ? "active" : ""}
          onClick={() => setTab("stock")}
        >
          <SlidersHorizontal size={14} /> Stock y precios{" "}
          <span>{ownedItems.length}</span>
        </button>
      </div>

      {tab === "waiting" ? (
        <div className="shop-rotation-card">
          <div className="shop-rotation-head">
            <div>
              <h3>Ranking de espera en almacén</h3>
              <p>
                Las muñecas que nunca han salido van primero, seguidas de las
                que llevan más días esperando desde su última compra o
                devolución.
              </p>
            </div>
            {storedItems.length > 0 && (
              <button
                type="button"
                className="btn btn-pink btn-sm"
                onClick={onOpenWeightedRandom}
              >
                <Dices size={14} /> Elegir aleatoria ponderada
              </button>
            )}
          </div>

          {!weightedStoredPool.length ? (
            <div className="empty-state" style={{ padding: "28px 18px" }}>
              <Package size={32} color="var(--accent)" />
              <h3>No tienes muñecas guardadas en almacén</h3>
              <p>
                Marca muñecas como guardadas en «Stock y precios» o devuelve
                piezas desde «Devolver al almacén».
              </p>
              <button
                type="button"
                className="btn btn-pink btn-sm"
                onClick={() => setTab("stock")}
              >
                Configurar stock y precios
              </button>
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
      ) : tab === "returns" ? (
        <div className="shop-rotation-card">
          <div className="shop-rotation-head">
            <div>
              <h3>Devolver muñecas de vitrina al almacén</h3>
              <p>
                Registrar una devolución aquí guarda la fecha exacta para
                calcular cuánto tiempo llevan sin salir.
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
                  : "Ninguna muñeca en vitrina coincide"}
              </h3>
              <p>
                {displayedItems.length === 0
                  ? "Cuando compres una muñeca en Mi Tienda aparecerá aquí para poder devolverla más adelante."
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
      ) : (
        <div className="shop-rotation-card">
          <div className="shop-rotation-head">
            <div>
              <h3>Stock y precios en puntos</h3>
              <p>
                Cambia manualmente si una muñeca está en vitrina o guardada y
                ajusta su precio. El ajuste manual de estado no altera fechas de
                rotación.
              </p>
            </div>
            {filteredStock.length > 0 && (
              <button
                type="button"
                className={`mini-btn ${bulkOpen ? "active" : ""}`}
                onClick={() => setBulkOpen((v) => !v)}
              >
                <SlidersHorizontal size={12} /> Edición en lote{" "}
                {bulkOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
          </div>

          <div className="storage-stock-toolbar">
            <div className="search-box" style={{ minWidth: 200 }}>
              <Search size={15} className="search-icon" />
              <input
                type="search"
                value={stockQuery}
                onChange={(e) => setStockQuery(e.target.value)}
                placeholder="Buscar en tu stock..."
              />
            </div>

            <div className="shop-filter-pills">
              {(
                [
                  ["all", `Todas (${ownedItems.length})`],
                  ["stored", `Almacén (${storedItems.length})`],
                  ["displayed", `Vitrina (${displayedItems.length})`],
                ] as [StockStatusFilter, string][]
              ).map(([stKey, label]) => (
                <button
                  key={stKey}
                  type="button"
                  className={`chip ${stockFilter === stKey ? "active" : ""}`}
                  onClick={() => setStockFilter(stKey)}
                >
                  {label}
                </button>
              ))}

              {availableBrands.length > 1 && (
                <select
                  className="ctrl"
                  aria-label="Filtrar stock por marca"
                  value={stockBrand}
                  onChange={(e) => setStockBrand(e.target.value)}
                >
                  <option value="all">Todas las colecciones</option>
                  {availableBrands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {bulkOpen && filteredStock.length > 0 && (
            <div className="cm-bulk-strip">
              <div className="cm-bulk-btns">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() =>
                    onBulkSetDisplayStatus(
                      filteredStock.map((i) => i.id),
                      "stored",
                    )
                  }
                >
                  <Package size={13} /> Marcar {filteredStock.length} en almacén
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() =>
                    onBulkSetDisplayStatus(
                      filteredStock.map((i) => i.id),
                      "displayed",
                    )
                  }
                >
                  <Eye size={13} /> Marcar {filteredStock.length} en vitrina
                </button>
              </div>

              <div className="cm-bulk-pricing">
                <label htmlFor="storageBulkPriceInput">Precio en lote:</label>
                <input
                  id="storageBulkPriceInput"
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
                  Aplicar a {storedInStockFilter.length || filteredStock.length}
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

          {!ownedItems.length ? (
            <div className="empty-state" style={{ padding: "28px 18px" }}>
              <Package size={32} color="var(--accent)" />
              <h3>Tu colección aún está vacía</h3>
              <p>
                Primero marca las muñecas que ya tienes en Explorar y luego
                podrás organizarlas aquí.
              </p>
            </div>
          ) : !filteredStock.length ? (
            <div className="empty-state" style={{ padding: "24px 18px" }}>
              <Search size={28} color="var(--accent)" />
              <h3>No hay piezas con este filtro</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setStockQuery("");
                  setStockBrand("all");
                  setStockFilter("all");
                }}
              >
                Limpiar filtros
              </button>
            </div>
          ) : (
            <div className="shop-rotation-list">
              {filteredStock.map((item) => {
                const st = getDollDisplayStatus(item.id, displayStatus);
                const hasCustomPrice = typeof shopPrices[item.id] === "number";
                const waitInfo = computeStorageWaitInfo(
                  item.id,
                  dollRotation,
                  nowDate,
                );
                return (
                  <div key={item.id} className="shop-rotation-row">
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
                      </div>
                      <div className="shop-rot-sub">
                        <span>
                          {item.brand ? `${item.brand} · ` : ""}
                          {item.character} · {item.line}
                        </span>
                      </div>
                    </div>
                    <div className="storage-stock-controls">
                      <div className="segmented cm-status-seg">
                        <button
                          type="button"
                          title="Cambio manual sin registrar fecha"
                          className={st === "displayed" ? "active" : ""}
                          onClick={() => onSetDisplayStatus(item.id, "displayed")}
                        >
                          <Eye size={12} /> Vitrina
                        </button>
                        <button
                          type="button"
                          title="Cambio manual sin registrar fecha"
                          className={st === "stored" ? "active" : ""}
                          onClick={() => onSetDisplayStatus(item.id, "stored")}
                        >
                          <Package size={12} /> Almacén
                        </button>
                      </div>
                      <label className="cm-price-field">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={1000000}
                          aria-label={`Precio en puntos de ${item.title}`}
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
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
