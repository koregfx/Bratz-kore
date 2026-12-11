"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Heart,
  Receipt,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  DollItem,
  MonthlyPurchaseRecord,
  PurchaseCondition,
} from "@/types";
import { norm } from "@/utils/catalog";
import { STORE_PRESETS } from "@/utils/purchases";
import { getLocalDateKey } from "@/utils/shop";

interface AddPurchaseModalProps {
  open: boolean;
  items: DollItem[];
  owned: Record<string, boolean>;
  wish: Record<string, boolean>;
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

const CONDITIONS: { id: PurchaseCondition; label: string }[] = [
  { id: "new_box", label: "En caja (NIB)" },
  { id: "complete", label: "Completa" },
  { id: "loose", label: "Suelta" },
  { id: "custom", label: "Custom" },
  { id: "other", label: "Otro" },
];

export const AddPurchaseModal: React.FC<AddPurchaseModalProps> = ({
  open,
  items,
  owned,
  wish,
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
  const [title, setTitle] = useState("");
  const [brand, setBrand] = useState("");
  const [price, setPrice] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(getLocalDateKey());
  const [store, setStore] = useState("");
  const [condition, setCondition] = useState<PurchaseCondition>("complete");
  const [note, setNote] = useState("");
  const [markOwned, setMarkOwned] = useState(true);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  useEffect(() => {
    if (!open) return;
    setPickerQuery("");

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
      return;
    }

    if (prefillDoll) {
      setCustomMode(false);
      setSelectedDollId(prefillDoll.id);
      setTitle(prefillDoll.title);
      setBrand(prefillDoll.brand || "");
      setPrice(
        typeof prefillPrice === "number" && Number.isFinite(prefillPrice)
          ? String(prefillPrice)
          : "",
      );
      setPurchaseDate(defaultDate || getLocalDateKey());
      setStore("");
      setCondition("complete");
      setNote("");
      setMarkOwned(!owned[prefillDoll.id]);
      return;
    }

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
  }, [open, editingPurchase, prefillDoll, prefillPrice, defaultDate, owned]);

  const pickerResults = useMemo(() => {
    const q = norm(pickerQuery.trim());
    const wishlistMatches: DollItem[] = [];
    const catalogMatches: DollItem[] = [];

    for (const item of items) {
      if (q) {
        const hay = norm(
          `${item.title} ${item.brand || ""} ${item.character} ${item.line} ${item.year || ""}`,
        );
        if (!hay.includes(q)) continue;
      }
      if (wish[item.id]) wishlistMatches.push(item);
      else catalogMatches.push(item);

      if (!q && wishlistMatches.length + catalogMatches.length >= 40) break;
      if (q && wishlistMatches.length + catalogMatches.length >= 48) break;
    }

    return [...wishlistMatches, ...catalogMatches].slice(0, 40);
  }, [items, wish, pickerQuery]);

  if (!open) return null;

  const selectedDoll = selectedDollId
    ? itemById.get(selectedDollId) || null
    : null;

  const handleSelectDoll = (doll: DollItem) => {
    setCustomMode(false);
    setSelectedDollId(doll.id);
    setTitle(doll.title);
    setBrand(doll.brand || "");
    if (!editingPurchase) {
      setMarkOwned(!owned[doll.id]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || selectedDoll?.title || "";
    if (!cleanTitle) return;

    const cleanPrice = Math.max(
      0,
      Math.min(1_000_000, Math.round((Number(price) || 0) * 100) / 100),
    );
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
      price: cleanPrice,
      currency: editingPurchase?.currency || "EUR",
      purchaseDate: purchaseDate || getLocalDateKey(),
      store: store.trim() || undefined,
      condition,
      note: note.trim() || undefined,
      createdAt: editingPurchase?.createdAt || new Date().toISOString(),
    };

    onSavePurchase(record, {
      markOwned: Boolean(linked && markOwned),
    });
    onClose();
  };

  return (
    <div
      className="modal-backdrop modal-top open"
      role="dialog"
      aria-modal="true"
      aria-label={editingPurchase ? "Editar compra" : "Registrar compra"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="account-modal-shell prefs-modal-shell">
        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <Receipt size={19} />
            </span>
            <div>
              <h2>{editingPurchase ? "Editar compra" : "Registrar compra"}</h2>
              <p>
                Apunta cuánto costó, dónde la conseguiste y en qué mes se suma
              </p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form className="account-modal-body" onSubmit={handleSubmit}>
          {/* MODE SWITCHER */}
          {!editingPurchase && (
            <div className="segmented" style={{ width: "fit-content" }}>
              <button
                type="button"
                className={!customMode ? "active" : ""}
                onClick={() => setCustomMode(false)}
              >
                Elegir muñeca del catálogo
              </button>
              <button
                type="button"
                className={customMode ? "active" : ""}
                onClick={() => {
                  setCustomMode(true);
                  setSelectedDollId("");
                }}
              >
                Artículo / lote libre
              </button>
            </div>
          )}

          {/* DOLL PICKER */}
          {!customMode && !editingPurchase && (
            <div className="mp-picker-box">
              {selectedDoll ? (
                <div className="mp-selected-doll">
                  <img
                    src={selectedDoll.cover}
                    alt=""
                    referrerPolicy="no-referrer"
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{selectedDoll.title}</strong>
                    <span>
                      {selectedDoll.brand ? `${selectedDoll.brand} · ` : ""}
                      {selectedDoll.character} · {selectedDoll.line}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => setSelectedDollId("")}
                  >
                    Cambiar
                  </button>
                </div>
              ) : (
                <>
                  <div className="search-box">
                    <Search size={14} className="search-icon" />
                    <input
                      type="search"
                      value={pickerQuery}
                      onChange={(e) => setPickerQuery(e.target.value)}
                      placeholder="Busca por nombre, personaje o línea (Wishlist sale primero)..."
                    />
                  </div>
                  <div className="mp-picker-list">
                    {pickerResults.map((doll) => (
                      <button
                        key={doll.id}
                        type="button"
                        className="mp-picker-row"
                        onClick={() => handleSelectDoll(doll)}
                      >
                        <img
                          src={doll.cover}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                        <div className="mp-picker-info">
                          <strong>{doll.title}</strong>
                          <span>
                            {doll.brand ? `${doll.brand} · ` : ""}
                            {doll.character} · {doll.line}
                          </span>
                        </div>
                        {wish[doll.id] && (
                          <span className="pill pill-collector">
                            <Heart size={9} /> Wishlist
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="purchaseTitleInput">Nombre de la muñeca o compra</label>
            <input
              id="purchaseTitleInput"
              type="text"
              required
              className="goal-name-input"
              style={{ fontSize: "0.92rem" }}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Bratz Forever Diamondz Yasmin"
            />
          </div>

          <div className="prefs-two-cols">
            <div className="auth-field">
              <label htmlFor="purchasePriceInput">Precio pagado (€)</label>
              <input
                id="purchasePriceInput"
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                max={1000000}
                required
                className="goal-name-input"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="35.00"
              />
            </div>

            <div className="auth-field">
              <label htmlFor="purchaseDateInput">Fecha de compra</label>
              <input
                id="purchaseDateInput"
                type="date"
                required
                className="goal-name-input"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="purchaseStoreInput">Tienda / Plataforma</label>
            <input
              id="purchaseStoreInput"
              type="text"
              className="goal-name-input"
              style={{ fontSize: "0.88rem" }}
              value={store}
              onChange={(e) => setStore(e.target.value)}
              placeholder="Vinted, Wallapop, Amazon..."
            />
            <div className="preset-mini-row">
              {STORE_PRESETS.map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`mini-btn ${store === st ? "active" : ""}`}
                  onClick={() => setStore(store === st ? "" : st)}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="auth-field">
            <label>Estado</label>
            <div className="preset-mini-row">
              {CONDITIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`mini-btn ${condition === c.id ? "active" : ""}`}
                  onClick={() => setCondition(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {customMode && (
            <div className="auth-field">
              <label htmlFor="purchaseBrandInput">Marca / Colección (opcional)</label>
              <input
                id="purchaseBrandInput"
                type="text"
                className="goal-name-input"
                style={{ fontSize: "0.88rem" }}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Bratz, Monster High..."
              />
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="purchaseNoteInput">Notas (opcional)</label>
            <textarea
              id="purchaseNoteInput"
              className="admin-textarea"
              style={{ minHeight: 58 }}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Incluye zapatos extra, envío incluido, regalo..."
            />
          </div>

          {!editingPurchase && !customMode && selectedDoll && (
            <label className="check-row">
              <input
                type="checkbox"
                checked={markOwned}
                onChange={(e) => setMarkOwned(e.target.checked)}
              />
              <span>
                <Sparkles
                  size={13}
                  style={{ verticalAlign: "-2px", marginRight: 4 }}
                />
                Marcar como «La tengo» en mi colección y quitar de Wishlist
              </span>
            </label>
          )}

          <div className="prefs-footer">
            <div>
              {editingPurchase && onDeletePurchase && (
                <button
                  type="button"
                  className="btn btn-danger-outline btn-sm"
                  onClick={() => {
                    onDeletePurchase(editingPurchase.id);
                    onClose();
                  }}
                >
                  <Trash2 size={14} /> Eliminar compra
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onClose}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-pink">
                <Check size={15} />{" "}
                {editingPurchase ? "Guardar cambios" : "Registrar compra"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
