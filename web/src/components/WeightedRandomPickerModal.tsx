"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clock,
  Dices,
  ExternalLink,
  Nfc,
  Package,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import type {
  DollItem,
  DollRotationStats,
  OwnShopState,
  ShopPurchaseItem,
} from "@/types";
import {
  buildWeightedStoredPool,
  formatPoints,
  formatShortDateEs,
  formatStorageWaitLabel,
  getEffectiveDollPrice,
  pickWeightedStoredDoll,
} from "@/utils/shop";

interface WeightedRandomPickerModalProps {
  open: boolean;
  storedItems: DollItem[];
  dollRotation: Record<string, DollRotationStats>;
  shop: OwnShopState;
  shopPrices: Record<string, number>;
  cartIds: string[];
  availableBrands: string[];
  onClose: () => void;
  onOpenDoll: (dollId: string) => void;
  onToggleCart: (dollId: string) => void;
  onCheckoutItem: (item: ShopPurchaseItem) => void;
}

export const WeightedRandomPickerModal: React.FC<
  WeightedRandomPickerModalProps
> = ({
  open,
  storedItems,
  dollRotation,
  shop,
  shopPrices,
  cartIds,
  availableBrands,
  onClose,
  onOpenDoll,
  onToggleCart,
  onCheckoutItem,
}) => {
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const [brand, setBrand] = useState("all");
  const [noRepeat, setNoRepeat] = useState(true);
  const [drawnIds, setDrawnIds] = useState<string[]>([]);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [shuffling, setShuffling] = useState(false);

  const shuffleTimerRef = useRef<number | null>(null);

  const clearShuffleTimer = useCallback(() => {
    if (shuffleTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(shuffleTimerRef.current);
      shuffleTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearShuffleTimer, [clearShuffleTimer]);

  const storedBrands = useMemo(() => {
    const present = new Set(
      storedItems.map((i) => i.brand).filter((b): b is string => Boolean(b)),
    );
    return availableBrands.filter((b) => present.has(b));
  }, [storedItems, availableBrands]);

  const brandFilteredItems = useMemo(() => {
    if (brand === "all") return storedItems;
    return storedItems.filter((item) => item.brand === brand);
  }, [storedItems, brand]);

  const affordableCount = useMemo(
    () =>
      brandFilteredItems.filter(
        (item) =>
          getEffectiveDollPrice(item.id, shopPrices, shop.defaultDollPrice) <=
          shop.pointsBalance,
      ).length,
    [brandFilteredItems, shopPrices, shop.defaultDollPrice, shop.pointsBalance],
  );

  const candidateItems = useMemo(() => {
    if (!onlyAffordable) return brandFilteredItems;
    return brandFilteredItems.filter(
      (item) =>
        getEffectiveDollPrice(item.id, shopPrices, shop.defaultDollPrice) <=
        shop.pointsBalance,
    );
  }, [
    brandFilteredItems,
    onlyAffordable,
    shopPrices,
    shop.defaultDollPrice,
    shop.pointsBalance,
  ]);

  const weightedPool = useMemo(
    () => buildWeightedStoredPool(candidateItems, dollRotation),
    [candidateItems, dollRotation],
  );

  const drawFromPool = useCallback(
    (
      pool: ReturnType<typeof buildWeightedStoredPool<DollItem>>,
      currentDrawn: string[],
      useNoRepeat: boolean,
      animate: boolean,
    ) => {
      clearShuffleTimer();
      if (!pool.length) {
        setPickedId(null);
        setShuffling(false);
        return;
      }

      const excludeSet = useNoRepeat ? new Set(currentDrawn) : undefined;
      const allExcluded =
        excludeSet && pool.every((entry) => excludeSet.has(entry.item.id));
      const chosen = pickWeightedStoredDoll(pool, {
        excludeIds: allExcluded ? undefined : excludeSet,
      });
      if (!chosen) return;

      const nextDrawn = allExcluded
        ? [chosen.item.id]
        : [...currentDrawn.filter((id) => id !== chosen.item.id), chosen.item.id];
      setDrawnIds(nextDrawn);

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

      if (!animate || prefersReduced || pool.length <= 1) {
        setPickedId(chosen.item.id);
        setShuffling(false);
        return;
      }

      setShuffling(true);
      let step = 0;
      const totalSteps = 4;
      const tick = () => {
        step += 1;
        if (step < totalSteps) {
          const preview = pool[Math.floor(Math.random() * pool.length)];
          if (preview) setPickedId(preview.item.id);
          shuffleTimerRef.current = window.setTimeout(tick, 65);
        } else {
          setPickedId(chosen.item.id);
          setShuffling(false);
          shuffleTimerRef.current = null;
        }
      };
      shuffleTimerRef.current = window.setTimeout(tick, 55);
    },
    [clearShuffleTimer],
  );

  useEffect(() => {
    if (!open) {
      clearShuffleTimer();
      setShuffling(false);
      return;
    }
    drawFromPool(weightedPool, [], noRepeat, false);
    // Only trigger initial draw when modal opens or filter pool identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, brand, onlyAffordable, storedItems.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const selectedEntry =
    (pickedId && weightedPool.find((e) => e.item.id === pickedId)) ||
    weightedPool[0] ||
    null;

  const selectedPrice = selectedEntry
    ? getEffectiveDollPrice(
        selectedEntry.item.id,
        shopPrices,
        shop.defaultDollPrice,
      )
    : 0;
  const canAffordSelected = shop.pointsBalance >= selectedPrice;
  const isInCart = selectedEntry ? cartIds.includes(selectedEntry.item.id) : false;
  const topCandidates = weightedPool.slice(0, 5);
  const topProb = topCandidates[0]?.probability || 1;

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Elección aleatoria ponderada"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="account-modal-shell weighted-random-shell">
        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <Dices size={19} />
            </span>
            <div>
              <h2>Elección aleatoria del almacén</h2>
              <p>
                Mayor probabilidad para muñecas que llevan más días sin salir o
                nunca han salido.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar selector aleatorio"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="account-modal-body wr-modal-body">
          {/* FILTER STRIP */}
          <div className="wr-filters">
            <div className="segmented">
              <button
                type="button"
                className={!onlyAffordable ? "active" : ""}
                onClick={() => setOnlyAffordable(false)}
              >
                Todo el almacén ({brandFilteredItems.length})
              </button>
              <button
                type="button"
                className={onlyAffordable ? "active" : ""}
                onClick={() => setOnlyAffordable(true)}
              >
                Me alcanza el saldo ({affordableCount})
              </button>
            </div>

            {storedBrands.length > 1 && (
              <select
                className="ctrl"
                aria-label="Filtrar marca en sorteo"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              >
                <option value="all">Todas las marcas</option>
                {storedBrands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            )}

            <label className="wr-norepeat-check">
              <input
                type="checkbox"
                checked={noRepeat}
                onChange={(e) => setNoRepeat(e.target.checked)}
              />
              <span>Sin repetir en esta ronda</span>
            </label>

            {drawnIds.length > 1 && (
              <button
                type="button"
                className="mini-btn"
                onClick={() => drawFromPool(weightedPool, [], noRepeat, true)}
              >
                <RotateCcw size={12} /> Reiniciar ronda ({drawnIds.length})
              </button>
            )}
          </div>

          {!selectedEntry ? (
            <div className="empty-state" style={{ padding: "36px 20px" }}>
              <Package size={32} color="var(--accent)" />
              <h3>Sin muñecas disponibles en este filtro</h3>
              <p>
                {onlyAffordable
                  ? `Tu saldo actual es de ${formatPoints(shop.pointsBalance)}. Prueba con todo el almacén o cobra tus puntos diarios.`
                  : "Marca muñecas como Guardadas en Mi Colección o devuélvelas al almacén para incluirlas en el sorteo."}
              </p>
              {onlyAffordable && brandFilteredItems.length > 0 && (
                <button
                  type="button"
                  className="btn btn-pink btn-sm"
                  onClick={() => setOnlyAffordable(false)}
                >
                  Mostrar todo el almacén ({brandFilteredItems.length})
                </button>
              )}
            </div>
          ) : (
            <>
              {/* DRAWN RESULT CARD */}
              <div className={`wr-result-card ${shuffling ? "is-shuffling" : ""}`}>
                <div
                  className="wr-result-media"
                  onClick={() => {
                    onOpenDoll(selectedEntry.item.id);
                    onClose();
                  }}
                >
                  {selectedEntry.item.brand && (
                    <span className="pill pill-year wr-brand-pill">
                      {selectedEntry.item.brand}
                    </span>
                  )}
                  <span className="shop-price-tag wr-price-pill">
                    {formatPoints(selectedPrice)}
                  </span>
                  <img
                    src={selectedEntry.item.cover}
                    alt={selectedEntry.item.title}
                    referrerPolicy="no-referrer"
                  />
                </div>

                <div className="wr-result-info">
                  <div className="card-meta-row">
                    <span className="char-tag">
                      {selectedEntry.item.character}
                    </span>
                    <span className="line-tag">
                      {selectedEntry.item.line}
                      {selectedEntry.item.year
                        ? ` (${selectedEntry.item.year})`
                        : ""}
                    </span>
                  </div>

                  <h3 className="wr-result-title">
                    {selectedEntry.item.title}
                  </h3>

                  <div className="wr-prob-row">
                    <span
                      className={`shop-wait-badge ${
                        selectedEntry.wait.referenceSource === "never"
                          ? "is-never"
                          : "is-waiting"
                      }`}
                    >
                      <Clock size={11} />{" "}
                      {formatStorageWaitLabel(selectedEntry.wait)}
                    </span>
                    <span className="wr-weight-pill">
                      <Sparkles size={11} /> Probabilidad:{" "}
                      {(selectedEntry.probability * 100).toFixed(1)}% · Peso ×
                      {selectedEntry.weight.toFixed(0)}
                    </span>
                  </div>

                  <div className="wr-history-lines">
                    <span>
                      <strong>Última compra:</strong>{" "}
                      {selectedEntry.wait.lastPurchasedAt
                        ? `${formatShortDateEs(selectedEntry.wait.lastPurchasedAt)} (${selectedEntry.wait.purchaseCount}×)`
                        : "Sin compras registradas"}
                    </span>
                    <span>
                      <strong>Última devolución:</strong>{" "}
                      {selectedEntry.wait.lastReturnedAt
                        ? `${formatShortDateEs(selectedEntry.wait.lastReturnedAt)} (${selectedEntry.wait.returnCount}×)`
                        : "Sin devoluciones registradas"}
                    </span>
                  </div>

                  <div className="wr-actions">
                    <button
                      type="button"
                      className="btn btn-cyan btn-sm"
                      onClick={() =>
                        drawFromPool(weightedPool, drawnIds, noRepeat, true)
                      }
                    >
                      <Dices size={14} /> Sacar otra
                    </button>

                    <button
                      type="button"
                      className={`btn ${
                        canAffordSelected ? "btn-pink" : "btn-ghost"
                      } btn-sm`}
                      disabled={!canAffordSelected}
                      onClick={() => {
                        onCheckoutItem({
                          dollId: selectedEntry.item.id,
                          title: selectedEntry.item.title,
                          price: selectedPrice,
                          cover: selectedEntry.item.cover,
                        });
                        onClose();
                      }}
                    >
                      <Nfc size={14} />{" "}
                      {canAffordSelected
                        ? `Comprar · ${formatPoints(selectedPrice)}`
                        : `Faltan ${formatPoints(selectedPrice - shop.pointsBalance)}`}
                    </button>

                    <button
                      type="button"
                      className={`mini-btn ${isInCart ? "active" : ""}`}
                      onClick={() => onToggleCart(selectedEntry.item.id)}
                    >
                      {isInCart ? (
                        <>
                          <Check size={12} /> En cesta
                        </>
                      ) : (
                        <>
                          <ShoppingBag size={12} /> + Cesta
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => {
                        onOpenDoll(selectedEntry.item.id);
                        onClose();
                      }}
                    >
                      <ExternalLink size={12} /> Ver ficha
                    </button>
                  </div>
                </div>
              </div>

              {/* TOP CANDIDATES */}
              <div className="wr-top-section">
                <div className="wr-top-head">
                  <strong>Top con más probabilidad en este filtro</strong>
                  <span>
                    Saldo disponible: {formatPoints(shop.pointsBalance)}
                  </span>
                </div>
                <div className="wr-top-list">
                  {topCandidates.map((entry, idx) => {
                    const price = getEffectiveDollPrice(
                      entry.item.id,
                      shopPrices,
                      shop.defaultDollPrice,
                    );
                    const pct = entry.probability * 100;
                    const barWidth = Math.max(
                      6,
                      Math.round((entry.probability / topProb) * 100),
                    );
                    const isSelected = entry.item.id === selectedEntry.item.id;
                    return (
                      <button
                        key={entry.item.id}
                        type="button"
                        className={`wr-top-row ${isSelected ? "is-picked" : ""}`}
                        onClick={() => setPickedId(entry.item.id)}
                      >
                        <span className="wr-top-rank">#{idx + 1}</span>
                        <img
                          src={entry.item.cover}
                          alt=""
                          referrerPolicy="no-referrer"
                        />
                        <div className="wr-top-meta">
                          <strong>{entry.item.title}</strong>
                          <span>
                            {formatStorageWaitLabel(entry.wait)} ·{" "}
                            {formatPoints(price)}
                          </span>
                        </div>
                        <div className="wr-top-prob">
                          <span>{pct.toFixed(1)}%</span>
                          <div className="wr-prob-track">
                            <div
                              className="wr-prob-fill"
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
