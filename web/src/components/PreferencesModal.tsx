"use client";

import React, { useEffect, useState } from "react";
import {
  CloudUpload,
  LogOut,
  Palette,
  Save,
  Settings,
  User,
  X,
} from "lucide-react";
import type {
  AuthUserSummary,
  BackdropMode,
  SortMode,
  ThemeAccent,
  UserPreferences,
  VariantDisplayMode,
  ViewMode,
} from "@/types";

interface PreferencesModalProps {
  open: boolean;
  user: AuthUserSummary | null;
  preferences: UserPreferences;
  availableBrands: string[];
  saving: boolean;
  onClose: () => void;
  onSave: (prefs: UserPreferences) => Promise<void>;
  onSyncLocalToCloud: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenAuth: () => void;
}

const THEMES: { id: ThemeAccent; label: string; swatch: string }[] = [
  { id: "crimson", label: "Carmesí Editorial", swatch: "#b81d5b" },
  { id: "violet", label: "Violeta Archivo", swatch: "#6e27a8" },
  { id: "teal", label: "Turquesa Archivo", swatch: "#0f6f8a" },
  { id: "amber", label: "Ámbar Vintage", swatch: "#b45309" },
  { id: "slate", label: "Grafito", swatch: "#334155" },
];

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  open,
  user,
  preferences,
  availableBrands,
  saving,
  onClose,
  onSave,
  onSyncLocalToCloud,
  onSignOut,
  onOpenAuth,
}) => {
  const [draft, setDraft] = useState<UserPreferences>(preferences);

  useEffect(() => {
    if (open) setDraft(preferences);
  }, [open, preferences]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(draft);
    onClose();
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Perfil y preferencias"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="account-modal-shell prefs-modal-shell">
        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <Settings size={19} />
            </span>
            <div>
              <h2>Perfil y Preferencias</h2>
              <p>
                {user
                  ? `Conectado como ${user.email} · Guardado en Supabase`
                  : "Modo local (inicia sesión para sincronizar entre dispositivos)"}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar preferencias"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form
          className="account-modal-body"
          onSubmit={(e) => void handleSubmit(e)}
        >
          <div className="auth-field">
            <label htmlFor="prefDisplayName">
              <User size={13} style={{ verticalAlign: "-2px" }} /> Nombre visible
            </label>
            <input
              id="prefDisplayName"
              type="text"
              className="goal-name-input"
              style={{ fontSize: "0.94rem" }}
              value={draft.displayName}
              onChange={(e) =>
                setDraft((p) => ({ ...p, displayName: e.target.value }))
              }
              placeholder="Ej. Mi Archivo"
            />
          </div>

          <div className="auth-field">
            <label>
              <Palette size={13} style={{ verticalAlign: "-2px" }} /> Tema visual
            </label>
            <div className="theme-picker-grid">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`theme-option ${
                    draft.themeAccent === t.id ? "active" : ""
                  }`}
                  style={{ "--swatch": t.swatch } as React.CSSProperties}
                  onClick={() =>
                    setDraft((p) => ({ ...p, themeAccent: t.id }))
                  }
                >
                  <span className="theme-dot" />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="prefs-two-cols">
            <div className="auth-field">
              <label htmlFor="prefBrand">Colección al abrir</label>
              <select
                id="prefBrand"
                className="ctrl"
                value={draft.favoriteBrand}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, favoriteBrand: e.target.value }))
                }
              >
                <option value="all">Todas las colecciones</option>
                {availableBrands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="auth-field">
              <label htmlFor="prefView">Vista por defecto</label>
              <select
                id="prefView"
                className="ctrl"
                value={draft.defaultView}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    defaultView: e.target.value as ViewMode,
                  }))
                }
              >
                <option value="grid">Cuadrícula</option>
                <option value="character">Por Personaje</option>
                <option value="line">Por Línea</option>
                <option value="year">Por Año</option>
              </select>
            </div>

            <div className="auth-field">
              <label htmlFor="prefSort">Orden por defecto</label>
              <select
                id="prefSort"
                className="ctrl"
                value={draft.defaultSort}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    defaultSort: e.target.value as SortMode,
                  }))
                }
              >
                <option value="title-asc">A → Z</option>
                <option value="title-desc">Z → A</option>
                <option value="year-desc">Año: Más recientes</option>
                <option value="year-asc">Año: Más antiguos</option>
                <option value="photos-desc">Más fotos primero</option>
                <option value="character">Por Personaje</option>
                <option value="line">Por Línea</option>
              </select>
            </div>

            <div className="auth-field">
              <label htmlFor="prefBackdrop">Fondo del visor de fotos</label>
              <select
                id="prefBackdrop"
                className="ctrl"
                value={draft.defaultBackdrop}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    defaultBackdrop: e.target.value as BackdropMode,
                  }))
                }
              >
                <option value="white">Blanco</option>
                <option value="dark">Oscuro</option>
                <option value="check">Transparente (PNG)</option>
              </select>
            </div>
          </div>

          <div className="prefs-two-cols">
            <div className="auth-field">
              <label>Tamaño de tarjetas por defecto</label>
              <div className="segmented" style={{ width: "fit-content" }}>
                {[
                  [185, "Pequeño (S)"],
                  [235, "Medio (M)"],
                  [310, "Grande (L)"],
                ].map(([size, label]) => (
                  <button
                    key={String(size)}
                    type="button"
                    className={draft.cardSize === size ? "active" : ""}
                    onClick={() =>
                      setDraft((p) => ({ ...p, cardSize: Number(size) }))
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="auth-field">
              <label>Variantes en la galería</label>
              <div className="segmented" style={{ width: "fit-content" }}>
                {(
                  [
                    ["grouped", "Agrupadas en la ficha"],
                    ["separated", "Separadas como tarjetas"],
                  ] as [VariantDisplayMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    className={
                      draft.variantDisplayMode === mode ? "active" : ""
                    }
                    onClick={() =>
                      setDraft((p) => ({ ...p, variantDisplayMode: mode }))
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="prefs-footer">
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {user ? (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    title="Sube tu estado actual a Supabase"
                    onClick={() => void onSyncLocalToCloud()}
                  >
                    <CloudUpload size={14} /> Forzar subida a la nube
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => {
                      void onSignOut();
                      onClose();
                    }}
                  >
                    <LogOut size={14} /> Cerrar sesión
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-cyan btn-sm"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                >
                  Iniciar sesión para guardar en la nube
                </button>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-pink"
              disabled={saving}
            >
              <Save size={15} /> {saving ? "Guardando..." : "Guardar preferencias"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
