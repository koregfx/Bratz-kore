"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Crown,
  Filter,
  Heart,
  Layers,
  Plus,
  Search,
  Target,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  CollectionDefinition,
  CollectionGoal,
  DollItem,
  GoalType,
} from "../types";
import {
  computeGoalProgress,
  getCharColor,
  getGoalTypeLabel,
  dollMatcher, norm,
} from "../utils/catalog";

interface GoalModalProps {
  open: boolean;
  items: DollItem[];
  goals: CollectionGoal[];
  activeGoalId: string;
  owned: Record<string, boolean>;
  wish: Record<string, boolean>;
  allCharacters: string[];
  allLines: string[];
  coreCharacters: string[];
  brands?: string[];
  collectionsByName?: Map<string, CollectionDefinition>;
  onClose: () => void;
  onSelectGoal: (goalId: string) => void;
  onUpdateGoal: (goal: CollectionGoal) => void;
  onCreateGoal: (goal: CollectionGoal) => void;
  onDeleteGoal: (goalId: string) => void;
  onFilterByGoal: (mode: "goal-all" | "goal-missing") => void;
  onOpenDoll: (dollId: string) => void;
}

const GOAL_TYPES: { value: GoalType; label: string; desc: string }[] = [
  {
    value: "all",
    label: "Colección completa",
    desc: "Todas las muñecas del archivo",
  },
  {
    value: "characters",
    label: "Por personajes",
    desc: "Elige uno o varios personajes o categorías",
  },
  {
    value: "lines",
    label: "Por líneas",
    desc: "Completa una o varias colecciones/líneas",
  },
  {
    value: "collector",
    label: "Solo Collector",
    desc: "Todas las ediciones Collector del archivo",
  },
  {
    value: "collabs",
    label: "Colaboraciones y crossovers",
    desc: "Ediciones cruzadas y colaboraciones (Marca x ...)",
  },
  {
    value: "custom",
    label: "Selección manual",
    desc: "Escoge exactamente qué muñecas forman tu meta",
  },
];

export const GoalModal: React.FC<GoalModalProps> = ({
  open,
  items,
  goals,
  activeGoalId,
  owned,
  wish,
  allCharacters,
  allLines,
  coreCharacters,
  brands,
  collectionsByName,
  onClose,
  onSelectGoal,
  onUpdateGoal,
  onCreateGoal,
  onDeleteGoal,
  onFilterByGoal,
  onOpenDoll,
}) => {
  const [lineSearch, setLineSearch] = useState("");
  const [dollSearch, setDollSearch] = useState("");

  const activeGoal =
    goals.find((g) => g.id === activeGoalId) || goals[0];

  const activeProgress = useMemo(
    () => computeGoalProgress(activeGoal, items, owned, collectionsByName),
    [activeGoal, items, owned, collectionsByName],
  );

  const scopedItems = useMemo(() => {
    if (!activeGoal?.brand) return items;
    return items.filter((item) => item.brand === activeGoal.brand);
  }, [items, activeGoal?.brand]);

  const charStats = useMemo(() => {
    const map = new Map<string, { total: number; owned: number }>();
    for (const item of scopedItems) {
      const cur = map.get(item.character) || { total: 0, owned: 0 };
      cur.total += 1;
      if (owned[item.id]) cur.owned += 1;
      map.set(item.character, cur);
    }
    return map;
  }, [scopedItems, owned]);

  const lineStats = useMemo(() => {
    const map = new Map<string, { total: number; owned: number }>();
    for (const item of scopedItems) {
      const cur = map.get(item.line) || { total: 0, owned: 0 };
      cur.total += 1;
      if (owned[item.id]) cur.owned += 1;
      map.set(item.line, cur);
    }
    return map;
  }, [scopedItems, owned]);

  const scopedCharacters = useMemo(() => {
    if (!activeGoal?.brand) return allCharacters;
    const activeSet = new Set(activeGoal.characters);
    return allCharacters.filter(
      (c) => charStats.has(c) || activeSet.has(c),
    );
  }, [activeGoal?.brand, activeGoal?.characters, allCharacters, charStats]);

  const scopedLines = useMemo(() => {
    if (!activeGoal?.brand) return allLines;
    const activeSet = new Set(activeGoal.lines);
    return allLines.filter((l) => lineStats.has(l) || activeSet.has(l));
  }, [activeGoal?.brand, activeGoal?.lines, allLines, lineStats]);

  const activeBrandCoreChars = useMemo(() => {
    if (activeGoal?.brand) {
      const colCore = collectionsByName?.get(activeGoal.brand)?.coreCharacters;
      if (colCore && colCore.length > 0) return colCore;
      return scopedCharacters.slice(0, 6);
    }
    return coreCharacters;
  }, [activeGoal?.brand, collectionsByName, scopedCharacters, coreCharacters]);

  const filteredLines = useMemo(() => {
    const q = norm(lineSearch.trim());
    const matches = dollMatcher(q);
    if (!q) return scopedLines;
    return scopedLines.filter((l) => matches(norm(l)));
  }, [scopedLines, lineSearch]);

  const filteredDolls = useMemo(() => {
    const q = norm(dollSearch.trim());
    const matches = dollMatcher(q);
    if (!q) return scopedItems;
    return scopedItems.filter((d) =>
      matches(norm(`${d.title} ${d.brand || ""} ${d.character} ${d.line}`)),
    );
  }, [scopedItems, dollSearch]);

  if (!open || !activeGoal) return null;

  const createNewGoal = () => {
    const id = `goal-${Date.now()}`;
    const newGoal: CollectionGoal = {
      id,
      name: `Objetivo #${goals.length + 1}`,
      type: "characters",
      characters: coreCharacters.slice(0, 1),
      lines: [],
      dollIds: [],
    };
    onCreateGoal(newGoal);
  };

  const createPresetGoal = (
    name: string,
    type: GoalType,
    extra?: Partial<CollectionGoal>,
  ) => {
    const id = `goal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onCreateGoal({
      id,
      name,
      type,
      characters: extra?.characters || [],
      lines: extra?.lines || [],
      dollIds: extra?.dollIds || [],
    });
  };

  const toggleCharacter = (charName: string) => {
    const exists = activeGoal.characters.includes(charName);
    const next = exists
      ? activeGoal.characters.filter((c) => c !== charName)
      : [...activeGoal.characters, charName];
    onUpdateGoal({ ...activeGoal, characters: next });
  };

  const toggleLine = (lineName: string) => {
    const exists = activeGoal.lines.includes(lineName);
    const next = exists
      ? activeGoal.lines.filter((l) => l !== lineName)
      : [...activeGoal.lines, lineName];
    onUpdateGoal({ ...activeGoal, lines: next });
  };

  const toggleCustomDoll = (dollId: string) => {
    const exists = activeGoal.dollIds.includes(dollId);
    const next = exists
      ? activeGoal.dollIds.filter((id) => id !== dollId)
      : [...activeGoal.dollIds, dollId];
    onUpdateGoal({ ...activeGoal, dollIds: next });
  };

  const importWishlistToGoal = () => {
    const wishIds = items.filter((i) => wish[i.id]).map((i) => i.id);
    const merged = Array.from(new Set([...activeGoal.dollIds, ...wishIds]));
    onUpdateGoal({ ...activeGoal, type: "custom", dollIds: merged });
  };

  const missingDolls = activeProgress.dolls.filter((d) => !owned[d.id]);

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Objetivo de colección"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="goal-modal-shell">
        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <Target size={19} />
            </span>
            <div>
              <h2>Objetivo de Colección</h2>
              <p>
                Define metas por personaje, línea, ediciones Collector o una
                lista totalmente a tu medida
              </p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            onClick={onClose}
            aria-label="Cerrar objetivos"
          >
            <X size={18} />
          </button>
        </div>

        <div className="goal-modal-body">
          {/* LEFT RAIL: SAVED GOALS */}
          <aside className="goal-sidebar">
            <div className="goal-sidebar-top">
              <span className="goal-section-label">Mis objetivos ({goals.length})</span>
              <button
                type="button"
                className="btn btn-pink btn-sm"
                onClick={createNewGoal}
              >
                <Plus size={14} /> Nuevo
              </button>
            </div>

            <div className="goal-list">
              {goals.map((g) => {
                const prog = computeGoalProgress(g, items, owned);
                const isActive = g.id === activeGoal.id;
                return (
                  <div
                    key={g.id}
                    className={`goal-list-item ${isActive ? "active" : ""}`}
                    onClick={() => onSelectGoal(g.id)}
                  >
                    <div className="goal-list-item-head">
                      <strong>{g.name}</strong>
                      {goals.length > 1 && (
                        <button
                          type="button"
                          className="goal-delete-btn"
                          title="Eliminar objetivo"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteGoal(g.id);
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                    <div className="goal-list-item-meta">
                      <span>{getGoalTypeLabel(g.type)}</span>
                      <span>
                        {prog.ownedCount}/{prog.total} ({prog.percent}%)
                      </span>
                    </div>
                    <div className="goal-mini-bar">
                      <div style={{ width: `${prog.percent}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="goal-presets-box">
              <span className="goal-section-label">Atajos rápidos</span>
              <div className="goal-preset-btns">
                {coreCharacters.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="mini-btn"
                    onClick={() =>
                      createPresetGoal(`Todas las ${c}`, "characters", {
                        characters: [c],
                      })
                    }
                  >
                    + Todas las {c}
                  </button>
                ))}
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() =>
                    createPresetGoal("Colaboraciones y crossovers", "collabs")
                  }
                >
                  + Colaboraciones y crossovers
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => {
                    const wishIds = items
                      .filter((i) => wish[i.id])
                      .map((i) => i.id);
                    createPresetGoal("Objetivo desde Wishlist", "custom", {
                      dollIds: wishIds,
                    });
                  }}
                >
                  + Desde mi Wishlist
                </button>
              </div>
            </div>
          </aside>

          {/* RIGHT PANE: ACTIVE GOAL EDITOR + PROGRESS */}
          <div className="goal-editor">
            <div className="goal-summary-banner">
              <div className="goal-summary-top">
                <div style={{ flex: 1, minWidth: 200 }}>
                  <label className="goal-field-label" htmlFor="goalNameInput">
                    Nombre del objetivo activo
                  </label>
                  <input
                    id="goalNameInput"
                    type="text"
                    className="goal-name-input"
                    value={activeGoal.name}
                    onChange={(e) =>
                      onUpdateGoal({ ...activeGoal, name: e.target.value })
                    }
                    placeholder="Ej. Completar mi personaje favorito"
                  />
                </div>
                <div className="goal-big-percent">
                  <span>{activeProgress.percent}%</span>
                  <small>
                    {activeProgress.ownedCount} / {activeProgress.total} conseguidas
                  </small>
                </div>
              </div>

              <div className="progress-track" style={{ height: 11 }}>
                <div
                  className="progress-fill"
                  style={{ width: `${activeProgress.percent}%` }}
                />
              </div>

              <div className="goal-summary-actions">
                <span className="kbd-hint">
                  {activeProgress.total === 0
                    ? "Selecciona al menos un criterio o muñeca abajo para definir tu objetivo."
                    : activeProgress.missingCount === 0
                      ? "Objetivo completado al 100%."
                      : `Te faltan ${activeProgress.missingCount} muñecas para completar este objetivo.`}
                </span>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={activeProgress.total === 0}
                    onClick={() => {
                      onFilterByGoal("goal-all");
                      onClose();
                    }}
                  >
                    <Filter size={13} /> Ver mi objetivo ({activeProgress.total})
                  </button>
                  <button
                    type="button"
                    className="btn btn-pink btn-sm"
                    disabled={activeProgress.missingCount === 0}
                    onClick={() => {
                      onFilterByGoal("goal-missing");
                      onClose();
                    }}
                  >
                    <Target size={13} /> Ver las que faltan (
                    {activeProgress.missingCount})
                  </button>
                </div>
              </div>
            </div>

            {/* GOAL TYPE SELECTOR */}
            <div>
              <span className="goal-section-label">Tipo de objetivo</span>
              {brands && brands.length > 1 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    marginBottom: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <span className="kbd-hint">Ámbito:</span>
                  <button
                    type="button"
                    className={`mini-btn ${!activeGoal.brand ? "active" : ""}`}
                    onClick={() =>
                      onUpdateGoal({ ...activeGoal, brand: undefined })
                    }
                  >
                    Todas las colecciones
                  </button>
                  {brands.map((b) => (
                    <button
                      key={b}
                      type="button"
                      className={`mini-btn ${
                        activeGoal.brand === b ? "active" : ""
                      }`}
                      onClick={() => onUpdateGoal({ ...activeGoal, brand: b })}
                    >
                      Solo {b}
                    </button>
                  ))}
                </div>
              )}
              <div className="goal-type-grid">
                {GOAL_TYPES.map((gt) => (
                  <button
                    key={gt.value}
                    type="button"
                    className={`goal-type-card ${
                      activeGoal.type === gt.value ? "active" : ""
                    }`}
                    onClick={() =>
                      onUpdateGoal({ ...activeGoal, type: gt.value })
                    }
                  >
                    <strong>{gt.label}</strong>
                    <span>{gt.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* TYPE-SPECIFIC CONFIGURATOR */}
            {activeGoal.type === "characters" && (
              <div className="goal-config-panel">
                <div className="goal-config-head">
                  <span className="goal-section-label">
                    <Users size={14} /> Selecciona personajes (
                    {activeGoal.characters.length})
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() =>
                        onUpdateGoal({
                          ...activeGoal,
                          characters: [...activeBrandCoreChars],
                        })
                      }
                    >
                      Solo destacados
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() =>
                        onUpdateGoal({ ...activeGoal, characters: [] })
                      }
                    >
                      Limpiar
                    </button>
                  </div>
                </div>
                <div className="goal-chip-picker">
                  {scopedCharacters.map((c) => {
                    const selected = activeGoal.characters.includes(c);
                    const st = charStats.get(c) || { total: 0, owned: 0 };
                    return (
                      <button
                        key={c}
                        type="button"
                        className={`chip ${selected ? "active" : ""}`}
                        style={
                          {
                            "--chip-accent": getCharColor(c),
                          } as React.CSSProperties
                        }
                        onClick={() => toggleCharacter(c)}
                      >
                        <span className="chip-dot" />
                        {c}
                        <span className="chip-count">
                          {st.owned}/{st.total}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeGoal.type === "lines" && (
              <div className="goal-config-panel">
                <div className="goal-config-head">
                  <span className="goal-section-label">
                    <Layers size={14} /> Selecciona líneas (
                    {activeGoal.lines.length})
                  </span>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <div className="goal-inline-search">
                      <Search size={13} />
                      <input
                        type="search"
                        value={lineSearch}
                        onChange={(e) => setLineSearch(e.target.value)}
                        placeholder="Filtrar líneas..."
                      />
                    </div>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => onUpdateGoal({ ...activeGoal, lines: [] })}
                    >
                      Limpiar
                    </button>
                  </div>
                </div>
                <div className="goal-chip-picker">
                  {filteredLines.slice(0, 160).map((line) => {
                    const selected = activeGoal.lines.includes(line);
                    const st = lineStats.get(line) || { total: 0, owned: 0 };
                    return (
                      <button
                        key={line}
                        type="button"
                        className={`chip ${selected ? "active" : ""}`}
                        onClick={() => toggleLine(line)}
                      >
                        {selected && <Check size={12} />}
                        {line}
                        <span className="chip-count">
                          {st.owned}/{st.total}
                        </span>
                      </button>
                    );
                  })}
                  {filteredLines.length > 160 && (
                    <span className="kbd-hint" style={{ width: "100%", padding: "4px 2px" }}>
                      Mostrando 160 de {filteredLines.length} líneas — escribe arriba para filtrar.
                    </span>
                  )}
                </div>
              </div>
            )}

            {activeGoal.type === "custom" && (
              <div className="goal-config-panel">
                <div className="goal-config-head">
                  <span className="goal-section-label">
                    <Crown size={14} /> Muñecas en tu meta manual (
                    {activeGoal.dollIds.length})
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <div className="goal-inline-search">
                      <Search size={13} />
                      <input
                        type="search"
                        value={dollSearch}
                        onChange={(e) => setDollSearch(e.target.value)}
                        placeholder="Buscar muñeca..."
                      />
                    </div>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={importWishlistToGoal}
                    >
                      <Heart size={12} /> + Wishlist
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() =>
                        onUpdateGoal({ ...activeGoal, dollIds: [] })
                      }
                    >
                      Vaciar
                    </button>
                  </div>
                </div>
                <div className="goal-custom-doll-list">
                  {filteredDolls.slice(0, 120).map((doll) => {
                    const selected = activeGoal.dollIds.includes(doll.id);
                    const isOwned = Boolean(owned[doll.id]);
                    return (
                      <button
                        key={doll.id}
                        type="button"
                        className={`goal-doll-pick ${selected ? "selected" : ""}`}
                        onClick={() => toggleCustomDoll(doll.id)}
                      >
                        <img
                          src={doll.cover}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                        <div className="goal-doll-pick-info">
                          <strong>{doll.title}</strong>
                          <span>
                            {doll.brand ? `${doll.brand} · ` : ""}
                            {doll.character} · {doll.line}
                          </span>
                        </div>
                        {isOwned && (
                          <span className="pill pill-owned">✓</span>
                        )}
                        <span className="goal-pick-check">
                          {selected ? <Check size={14} /> : <Plus size={14} />}
                        </span>
                      </button>
                    );
                  })}
                  {filteredDolls.length > 120 && (
                    <div className="kbd-hint" style={{ padding: "8px 4px", textAlign: "center" }}>
                      Mostrando 120 de {filteredDolls.length} muñecas — usa el buscador para encontrar cualquier otra.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* BREAKDOWN */}
            {activeProgress.breakdown.length > 0 && (
              <div className="goal-config-panel">
                <span className="goal-section-label">
                  Progreso desglosado por{" "}
                  {activeProgress.breakdownKind === "line"
                    ? "línea"
                    : "personaje"}
                </span>
                <div className="goal-breakdown-grid">
                  {activeProgress.breakdown.slice(0, 12).map((row) => (
                    <div key={row.label} className="goal-breakdown-row">
                      <div className="goal-breakdown-head">
                        <span>{row.label}</span>
                        <span>
                          {row.owned}/{row.total} ({row.percent}%)
                        </span>
                      </div>
                      <div className="goal-mini-bar">
                        <div
                          style={{
                            width: `${row.percent}%`,
                            background: `color-mix(in srgb, ${row.color} 74%, #181513)`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* NEXT MISSING DOLLS PREVIEW */}
            {missingDolls.length > 0 && (
              <div className="goal-config-panel">
                <span className="goal-section-label">
                  Pendientes en este objetivo ({missingDolls.length})
                </span>
                <div className="goal-missing-strip">
                  {missingDolls.slice(0, 14).map((doll) => (
                    <button
                      key={doll.id}
                      type="button"
                      className="goal-missing-chip"
                      onClick={() => {
                        onClose();
                        onOpenDoll(doll.id);
                      }}
                      title={`Abrir ${doll.title}`}
                    >
                      <img
                        src={doll.cover}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                      <span>{doll.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
