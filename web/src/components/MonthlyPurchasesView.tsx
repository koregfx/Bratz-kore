"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  Pencil,
  Plus,
  Receipt,
  Search,
  Sparkles,
  Store,
  Trash2,
  Wallet,
} from "lucide-react";
import type {
  DollItem,
  MonthlyPurchaseRecord,
  OwnShopState,
} from "@/types";
import { norm } from "@/utils/catalog";
import {
  computeYearlyPurchaseSummary,
  formatCurrency,
  formatShortPurchaseDate,
  getAvailablePurchaseYears,
  getMonthKeyFromDate,
  getPurchaseConditionLabel,
  MONTH_NAMES_ES,
  sanitizeMonthlyBudget,
} from "@/utils/purchases";
import { getLocalDateKey } from "@/utils/shop";

interface MonthlyPurchasesViewProps {
  purchases: MonthlyPurchaseRecord[];
  items: DollItem[];
  shop: OwnShopState;
  monthlyBudget: number | null;
  availableBrands: string[];
  onOpenAddPurchase: (defaultDate?: string) => void;
  onEditPurchase: (record: MonthlyPurchaseRecord) => void;
  onDeletePurchase: (purchaseId: string) => void;
  onChangeMonthlyBudget: (budget: number | null) => void;
  onOpenDoll: (dollId: string) => void;
}

export const MonthlyPurchasesView: React.FC<MonthlyPurchasesViewProps> = ({
  purchases,
  items,
  shop,
  monthlyBudget,
  availableBrands,
  onOpenAddPurchase,
  onEditPurchase,
  onDeletePurchase,
  onChangeMonthlyBudget,
  onOpenDoll,
}) => {
  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const currentMonthIdx = now.getMonth();

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number | "all">(
    currentMonthIdx,
  );
  const [query, setQuery] = useState("");
  const [storeFilter, setStoreFilter] = useState("all");
  const [brandFilter, setBrandFilter] = useState("all");
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(
    monthlyBudget !== null ? String(monthlyBudget) : "",
  );
  const chartBarsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = chartBarsRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(
      '[data-active-month="true"], [data-current-month="true"]',
    );
    target?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [selectedYear, selectedMonth]);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  const availableYears = useMemo(
    () => getAvailablePurchaseYears(purchases, currentYear),
    [purchases, currentYear],
  );

  const yearSummary = useMemo(
    () => computeYearlyPurchaseSummary(purchases, selectedYear),
    [purchases, selectedYear],
  );

  const activeMonthBucket =
    selectedMonth === "all" ? null : yearSummary.months[selectedMonth];

  const periodItems = useMemo(() => {
    if (selectedMonth === "all") {
      return yearSummary.months.flatMap((m) => m.items);
    }
    return activeMonthBucket?.items || [];
  }, [selectedMonth, yearSummary, activeMonthBucket]);

  const periodStores = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of periodItems) {
      if (p.store) map.set(p.store, (map.get(p.store) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [periodItems]);

  const filteredItems = useMemo(() => {
    const q = norm(query.trim());
    return periodItems.filter((p) => {
      if (storeFilter !== "all" && (p.store || "") !== storeFilter) return false;
      if (brandFilter !== "all" && (p.brand || "") !== brandFilter) return false;
      if (q) {
        const hay = norm(
          `${p.title} ${p.brand || ""} ${p.character || ""} ${p.line || ""} ${p.store || ""} ${p.note || ""}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [periodItems, storeFilter, brandFilter, query]);

  const periodTotal = useMemo(
    () =>
      Math.round(
        filteredItems.reduce((sum, p) => sum + p.price, 0) * 100,
      ) / 100,
    [filteredItems],
  );
  const periodAvg =
    filteredItems.length > 0
      ? Math.round((periodTotal / filteredItems.length) * 100) / 100
      : 0;

  // Count how many own-shop point redemptions happened in the selected month/year
  const shopRedemptionsInPeriod = useMemo(() => {
    if (!shop.enabled) return 0;
    const prefix =
      selectedMonth === "all"
        ? `${selectedYear}-`
        : `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}`;
    let count = 0;
    for (const tx of shop.transactions) {
      if (tx.type !== "purchase") continue;
      const d = new Date(tx.createdAt);
      const localKey = getLocalDateKey(d);
      if (localKey.startsWith(prefix)) {
        count += tx.items?.length || 1;
      }
    }
    return count;
  }, [shop.enabled, shop.transactions, selectedYear, selectedMonth]);

  const groupedByMonth = useMemo(() => {
    if (selectedMonth !== "all") return null;
    const groups: {
      monthKey: string;
      label: string;
      items: MonthlyPurchaseRecord[];
      total: number;
    }[] = [];
    const map = new Map<string, MonthlyPurchaseRecord[]>();
    for (const p of filteredItems) {
      const k = getMonthKeyFromDate(p.purchaseDate);
      const arr = map.get(k) || [];
      arr.push(p);
      map.set(k, arr);
    }
    for (const [monthKey, list] of map.entries()) {
      const mIdx = Number(monthKey.slice(5, 7)) - 1;
      const total =
        Math.round(list.reduce((sum, it) => sum + it.price, 0) * 100) / 100;
      groups.push({
        monthKey,
        label: `${MONTH_NAMES_ES[mIdx] || monthKey} ${monthKey.slice(0, 4)}`,
        items: list,
        total,
      });
    }
    return groups.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [filteredItems, selectedMonth]);

  const defaultAddDate = useMemo(() => {
    if (selectedMonth === "all") return getLocalDateKey(now);
    if (selectedYear === currentYear && selectedMonth === currentMonthIdx) {
      return getLocalDateKey(now);
    }
    return `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}-15`;
  }, [selectedYear, selectedMonth, currentYear, currentMonthIdx, now]);

  const periodTitle =
    selectedMonth === "all"
      ? `Año ${selectedYear}`
      : `${MONTH_NAMES_ES[selectedMonth]} ${selectedYear}`;

  const budgetSpend =
    selectedMonth === "all"
      ? null
      : activeMonthBucket?.totalSpent ?? 0;
  const budgetPct =
    monthlyBudget && monthlyBudget > 0 && budgetSpend !== null
      ? Math.round((budgetSpend / monthlyBudget) * 100)
      : 0;
  const budgetTone =
    budgetPct > 100 ? "over" : budgetPct >= 85 ? "warn" : "ok";

  const renderPurchaseCard = (p: MonthlyPurchaseRecord) => {
    const linked = p.dollId ? itemById.get(p.dollId) : undefined;
    const cover = linked?.cover || p.cover;
    return (
      <article key={p.id} className="mp-haul-card">
        <div
          className={`mp-haul-media ${linked ? "is-clickable" : ""}`}
          onClick={() => {
            if (linked) onOpenDoll(linked.id);
          }}
        >
          {cover ? (
            <img
              src={cover}
              alt={p.title}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="img-fallback">
              <Receipt size={24} />
            </div>
          )}
          <span className="mp-date-pill">
            {formatShortPurchaseDate(p.purchaseDate)}
          </span>
          <span className="mp-price-pill">
            {formatCurrency(p.price, p.currency)}
          </span>
        </div>

        <div className="mp-haul-body">
          <div className="cm-item-meta">
            {p.brand && <span className="pill pill-year">{p.brand}</span>}
            {p.store && <span className="mp-store-tag">{p.store}</span>}
            {p.condition && (
              <span>{getPurchaseConditionLabel(p.condition)}</span>
            )}
          </div>
          <h3
            className={`card-title ${linked ? "is-clickable" : ""}`}
            onClick={() => {
              if (linked) onOpenDoll(linked.id);
            }}
          >
            {p.title}
          </h3>
          {p.note && <p className="cm-item-note">{p.note}</p>}
          <div className="mp-haul-actions">
            {linked && (
              <button
                type="button"
                className="mini-btn"
                onClick={() => onOpenDoll(linked.id)}
              >
                Ver ficha
              </button>
            )}
            <button
              type="button"
              className="mini-btn"
              onClick={() => onEditPurchase(p)}
              title="Editar compra"
            >
              <Pencil size={12} /> Editar
            </button>
            <button
              type="button"
              className="mini-btn btn-danger-mini"
              onClick={() => onDeletePurchase(p.id)}
              title="Eliminar registro"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <section className="purchases-view" aria-label="Compras por mes">
      {/* HEADER & YEAR SELECTOR */}
      <div className="mp-header-bar">
        <div>
          <div className="shop-hero-eyebrow">
            <CalendarDays size={13} /> DIARIO DE COMPRAS · HISTORIAL MENSUAL
          </div>
          <h2 className="mp-title">Compras de cada mes</h2>
        </div>

        <div className="mp-header-actions">
          <div className="mp-year-pills" role="group" aria-label="Año">
            {availableYears.map((yr) => (
              <button
                key={yr}
                type="button"
                className={`mini-btn ${selectedYear === yr ? "active" : ""}`}
                onClick={() => setSelectedYear(yr)}
              >
                {yr}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-pink"
            onClick={() => onOpenAddPurchase(defaultAddDate)}
          >
            <Plus size={15} /> Registrar compra
          </button>
        </div>
      </div>

      {/* 12-MONTH INTERACTIVE BAR CHART */}
      <div className="mp-chart-card">
        <div className="mp-chart-head">
          <div>
            <strong>Resumen mensual de {selectedYear}</strong>
            <span>
              Total anual: <strong>{formatCurrency(yearSummary.yearTotal)}</strong>{" "}
              ({yearSummary.yearCount}{" "}
              {yearSummary.yearCount === 1 ? "compra" : "compras"})
            </span>
          </div>
          <button
            type="button"
            className={`mini-btn ${selectedMonth === "all" ? "active" : ""}`}
            onClick={() =>
              setSelectedMonth((prev) =>
                prev === "all" ? currentMonthIdx : "all",
              )
            }
          >
            {selectedMonth === "all"
              ? `Viendo año ${selectedYear}`
              : `Ver año completo (${selectedYear})`}
          </button>
        </div>

        <div
          ref={chartBarsRef}
          className="mp-chart-bars"
          role="tablist"
          aria-label="Meses del año"
        >
          {yearSummary.months.map((m) => {
            const heightPct =
              yearSummary.maxMonthSpend > 0
                ? Math.max(
                    m.totalSpent > 0 ? 12 : 4,
                    Math.round((m.totalSpent / yearSummary.maxMonthSpend) * 100),
                  )
                : 4;
            const isSelected = selectedMonth === m.monthIndex;
            const isCurrent =
              selectedYear === currentYear && m.monthIndex === currentMonthIdx;

            return (
              <button
                key={m.monthKey}
                type="button"
                data-active-month={isSelected ? "true" : undefined}
                data-current-month={isCurrent ? "true" : undefined}
                className={`mp-month-col ${isSelected ? "active" : ""} ${
                  m.count > 0 ? "has-data" : ""
                } ${isCurrent ? "is-current" : ""}`}
                onClick={() => setSelectedMonth(m.monthIndex)}
                title={`${m.label}: ${formatCurrency(m.totalSpent)} (${m.count} compras)`}
              >
                <span className="mp-bar-val">
                  {m.totalSpent > 0 ? formatCurrency(m.totalSpent) : "—"}
                </span>
                <div className="mp-bar-track">
                  <div
                    className="mp-bar-fill"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="mp-bar-label">{m.shortLabel}</span>
                {m.count > 0 && (
                  <span className="mp-bar-count">{m.count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* PERIOD KPIs + BUDGET CARD */}
      <div className="mp-stats-row">
        <div className="cm-kpi-grid" style={{ flex: "1 1 420px" }}>
          <div className="cm-kpi-card">
            <span className="cm-kpi-val">{formatCurrency(periodTotal)}</span>
            <span className="cm-kpi-label">Gastado · {periodTitle}</span>
          </div>
          <div className="cm-kpi-card">
            <span className="cm-kpi-val">{filteredItems.length}</span>
            <span className="cm-kpi-label">Compras</span>
          </div>
          <div className="cm-kpi-card">
            <span className="cm-kpi-val">
              {filteredItems.length > 0 ? formatCurrency(periodAvg) : "—"}
            </span>
            <span className="cm-kpi-label">Media por pieza</span>
          </div>
          <div className="cm-kpi-card">
            <span className="cm-kpi-val">
              {formatCurrency(yearSummary.yearTotal)}
            </span>
            <span className="cm-kpi-label">Acumulado {selectedYear}</span>
          </div>
        </div>

        {/* MONTHLY BUDGET WIDGET */}
        <div className={`mp-budget-card tone-${budgetTone}`}>
          <div className="mp-budget-top">
            <span className="mp-budget-title">
              <Wallet size={14} /> Presupuesto mensual
            </span>
            <button
              type="button"
              className="mini-btn"
              onClick={() => {
                setBudgetDraft(
                  monthlyBudget !== null ? String(monthlyBudget) : "",
                );
                setEditingBudget((v) => !v);
              }}
            >
              {editingBudget
                ? "Cerrar"
                : monthlyBudget !== null
                  ? "Editar"
                  : "Definir límite"}
            </button>
          </div>

          {editingBudget ? (
            <form
              className="mp-budget-form"
              onSubmit={(e) => {
                e.preventDefault();
                onChangeMonthlyBudget(sanitizeMonthlyBudget(budgetDraft));
                setEditingBudget(false);
              }}
            >
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="1"
                value={budgetDraft}
                onChange={(e) => setBudgetDraft(e.target.value)}
                placeholder="Ej. 100 €"
              />
              <button type="submit" className="mini-btn active">
                <Check size={12} /> Guardar
              </button>
              {monthlyBudget !== null && (
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => {
                    onChangeMonthlyBudget(null);
                    setEditingBudget(false);
                  }}
                >
                  Quitar
                </button>
              )}
            </form>
          ) : monthlyBudget !== null && budgetSpend !== null ? (
            <>
              <div className="mp-budget-nums">
                <strong>{formatCurrency(budgetSpend)}</strong>
                <span>de {formatCurrency(monthlyBudget)} ({budgetPct}%)</span>
              </div>
              <div className="progress-track">
                <div
                  className={`progress-fill mp-budget-fill tone-${budgetTone}`}
                  style={{ width: `${Math.min(100, budgetPct)}%` }}
                />
              </div>
              <span className="mp-budget-foot">
                {budgetSpend <= monthlyBudget
                  ? `Te quedan ${formatCurrency(monthlyBudget - budgetSpend)} este mes`
                  : `Superado por ${formatCurrency(budgetSpend - monthlyBudget)}`}
              </span>
            </>
          ) : (
            <p className="mp-budget-empty">
              {selectedMonth === "all"
                ? "Selecciona un mes arriba para comparar el gasto frente a tu presupuesto."
                : "Fija un tope mensual en € para controlar tus compras."}
            </p>
          )}
        </div>
      </div>

      {shopRedemptionsInPeriod > 0 && (
        <div className="mp-shop-info-pill">
          <Store size={14} />
          <span>
            Además, en <strong>{shop.shopName}</strong> desbloqueaste{" "}
            <strong>{shopRedemptionsInPeriod}</strong>{" "}
            {shopRedemptionsInPeriod === 1
              ? "muñeca guardada"
              : "muñecas guardadas"}{" "}
            con tus puntos en este periodo (sin coste en €).
          </span>
        </div>
      )}

      {/* PERIOD FILTERS */}
      {periodItems.length > 0 && (
        <div className="shop-toolbar">
          <div className="search-box">
            <Search size={15} className="search-icon" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Buscar en compras de ${periodTitle}...`}
            />
          </div>

          <div className="shop-filter-pills">
            {periodStores.length > 0 && (
              <>
                <button
                  type="button"
                  className={`chip ${storeFilter === "all" ? "active" : ""}`}
                  onClick={() => setStoreFilter("all")}
                >
                  Todas las tiendas
                </button>
                {periodStores.map(([stName, cnt]) => (
                  <button
                    key={stName}
                    type="button"
                    className={`chip ${storeFilter === stName ? "active" : ""}`}
                    onClick={() =>
                      setStoreFilter((prev) => (prev === stName ? "all" : stName))
                    }
                  >
                    {stName} <span className="chip-count">{cnt}</span>
                  </button>
                ))}
              </>
            )}

            {availableBrands.length > 1 && (
              <select
                className="ctrl"
                aria-label="Filtrar compras por marca"
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
              >
                <option value="all">Todas las marcas</option>
                {availableBrands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      {/* HAUL LIST */}
      {!filteredItems.length ? (
        <div className="empty-state">
          <Sparkles size={34} color="var(--accent)" />
          <h3>
            {periodItems.length > 0
              ? "No hay compras con este filtro"
              : `No hay compras registradas en ${periodTitle}`}
          </h3>
          <p>
            {periodItems.length > 0
              ? "Prueba limpiando el buscador o cambiando el filtro de tienda."
              : "Registra cada muñeca que compres con su precio, fecha y tienda para ver tu evolución mensual."}
          </p>
          {periodItems.length > 0 ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setQuery("");
                setStoreFilter("all");
                setBrandFilter("all");
              }}
            >
              Ver todas las de {periodTitle} ({periodItems.length})
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-pink"
              onClick={() => onOpenAddPurchase(defaultAddDate)}
            >
              <Plus size={15} /> Registrar compra
            </button>
          )}
        </div>
      ) : groupedByMonth ? (
        <div className="mp-month-groups">
          {groupedByMonth.map((group) => (
            <section key={group.monthKey} className="group-section">
              <div className="group-header">
                <h2 className="group-title">
                  {group.label}{" "}
                  <span className="group-badge">{group.items.length}</span>
                </h2>
                <span className="mp-group-total">
                  {formatCurrency(group.total)}
                </span>
              </div>
              <div className="mp-haul-grid">
                {group.items.map(renderPurchaseCard)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="mp-haul-grid">
          {filteredItems.map(renderPurchaseCard)}
        </div>
      )}
    </section>
  );
};
