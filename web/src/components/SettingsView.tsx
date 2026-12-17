"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Save,
  Download,
  LogIn,
  LogOut,
  Pencil,
  Sun,
  Smartphone,
  Upload,
  WifiOff,
} from "lucide-react";
import type {
  ShelfPreferences,
  AppSection,
  AuthUserSummary,
  ThemeAccent,
  UserPreferences,
  VariantDisplayMode,
} from "@/types";
import { ShelfButtons } from "./DollShelf";
import { ThemeSelector } from "@/components/ThemeSelector";

function RenameAccount({
  name,
  save,
}: {
  name: string;
  save: (name: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (draft === null) {
    return (
      <button
        type="button"
        className="mini-btn"
        onClick={() => {
          setDraft(name);
          setFailed(false);
        }}
      >
        <Pencil size={12} /> Cambiar nombre
      </button>
    );
  }

  const clean = draft.trim();
  return (
    <form
      className="account-rename"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!clean || busy) return;
        setBusy(true);
        setFailed(false);
        try {
          if (await save(clean)) setDraft(null);
          else setFailed(true);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor="account-name">Nombre visible</label>
      <input
        id="account-name"
        className="ctrl"
        autoFocus
        autoComplete="nickname"
        value={draft}
        maxLength={60}
        required
        disabled={busy}
        onChange={(event) => setDraft(event.target.value)}
      />
      {failed && (
        <small role="alert">
          No se pudo guardar el nombre. Vuelve a intentarlo.
        </small>
      )}
      <button
        type="submit"
        className="btn btn-pink btn-sm"
        disabled={busy || !clean || clean === name}
      >
        {busy ? "Guardando…" : "Guardar nombre"}
      </button>
      <button
        type="button"
        className="mini-btn"
        disabled={busy}
        onClick={() => setDraft(null)}
      >
        Cancelar
      </button>
    </form>
  );
}

interface SettingsViewProps {
  user: AuthUserSummary | null;
  greetingName: string;
  onRename: (name: string) => Promise<boolean>;
  syncState: "local" | "syncing" | "synced" | "error";
  preferences: UserPreferences;
  cardMin: number;
  section: AppSection;
  isPwaStandalone?: boolean;
  canShowInstallUi?: boolean;
  isIOS?: boolean;
  isOnline?: boolean;
  onInstallPwa?: () => void;
  onSelectSection: (section: AppSection) => void;
  onOpenAuth: () => void;
  onChangeShelves: (patch: Partial<ShelfPreferences>) => void;
  onExportBackup: () => void;
  onTriggerImportBackup: () => void;
  onQuickThemeChange: (accent: ThemeAccent) => void;
  onChangeVariantDisplayMode: (mode: VariantDisplayMode) => void;
  onChangeCardMin: (size: number) => void;
  onForceSyncToCloud: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  greetingName,
  onRename,
  syncState,
  preferences,
  cardMin,
  section = "catalog",
  isPwaStandalone = false,
  canShowInstallUi = false,
  isIOS = false,
  isOnline = true,
  onInstallPwa,
  onSelectSection,
  onOpenAuth,
  onChangeShelves,
  onExportBackup,
  onTriggerImportBackup,
  onQuickThemeChange,
  onChangeVariantDisplayMode,
  onChangeCardMin,
  onForceSyncToCloud,
  onSignOut,
}) => {
  const { shelves } = preferences;
  return (
    <section className="settings-page" aria-label="Configuración">
      <nav className="settings-links" aria-label="Apartados de configuración">
        {(["settings", "appearance", "backup"] as const).map((page) => (
          <button
            type="button"
            className="btn btn-sm"
            aria-current={section === page ? "page" : undefined}
            key={page}
            onClick={() => onSelectSection(page)}
          >
            {
              {
                settings: "Cuenta",
                appearance: "Apariencia",
                backup: "Copias de seguridad",
              }[page]
            }
          </button>
        ))}
      </nav>
      {section === "settings" && (
        <>
          <div className="tools-account-card">
            <div className="tools-account-top">
              <div style={{ minWidth: 0 }}>
                <strong>
                  {user ? greetingName || user.email.split("@")[0] : "Invitado"}
                </strong>
                <div className="kbd-hint">
                  {user ? user.email : "Inicia sesión para guardar"}
                </div>
              </div>
              {syncState !== "local" && (
                <span className={`sync-pill sync-${syncState}`} role="status">
                  {syncState === "synced"
                    ? "Guardado"
                    : syncState === "syncing"
                      ? "Guardando…"
                      : "Error al guardar"}
                </span>
              )}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {user ? (
                <>
                  <RenameAccount
                    key={user.id}
                    name={greetingName}
                    save={onRename}
                  />
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => void onForceSyncToCloud()}
                  >
                    <Save size={12} /> Guardar ahora
                  </button>
                  <button
                    type="button"
                    className="mini-btn btn-danger-mini"
                    onClick={() => {
                      void onSignOut();
                    }}
                  >
                    <LogOut size={12} /> Cerrar sesión
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-pink btn-sm"
                  style={{ width: "100%", justifyContent: "center" }}
                  onClick={() => {
                    onOpenAuth();
                  }}
                >
                  <LogIn size={14} /> Iniciar sesión / Crear cuenta
                </button>
              )}
            </div>
          </div>

          {/* PWA APP INSTALL & OFFLINE CARD */}
          {(isPwaStandalone || canShowInstallUi || !isOnline) && (
            <div className="tools-pwa-card">
              {!isOnline && (
                <div className="tools-pwa-offline">
                  <WifiOff size={14} />
                  <span>Sin conexión</span>
                </div>
              )}
              {isPwaStandalone ? (
                <div className="tools-pwa-installed">
                  <CheckCircle2 size={15} />
                  <span>App instalada</span>
                </div>
              ) : (
                canShowInstallUi &&
                onInstallPwa && (
                  <button
                    type="button"
                    className="tools-action-btn tools-action-highlight"
                    onClick={onInstallPwa}
                  >
                    <Smartphone size={16} />
                    <div>
                      <strong>
                        {isIOS
                          ? "Cómo instalar en iPhone / iPad"
                          : "Instalar aplicación"}
                      </strong>
                      <span>
                        Icono en pantalla de inicio y uso a pantalla completa
                      </span>
                    </div>
                  </button>
                )
              )}
            </div>
          )}
        </>
      )}
      {section === "appearance" && (
        <div className="sheet-accordion-body">
          <div className="auth-field">
            <label>Vista de Mi colección</label>
            <div
              className="segmented shelf-switch"
              role="group"
              aria-label="Vista de Mi colección"
            >
              <ShelfButtons
                mode={shelves.collection}
                onChange={(collection) => onChangeShelves({ collection })}
              />
              <button
                type="button"
                className={shelves.collection === "list" ? "active" : ""}
                aria-pressed={shelves.collection === "list"}
                onClick={() => onChangeShelves({ collection: "list" })}
              >
                Lista
              </button>
            </div>
          </div>
          <div className="auth-field">
            <label>Vista de Wishlist</label>
            <div
              className="segmented shelf-switch"
              role="group"
              aria-label="Vista de Wishlist"
            >
              <ShelfButtons
                mode={shelves.wishlist}
                onChange={(wishlist) => onChangeShelves({ wishlist })}
              />
              {(["poster", "mosaic"] as const).map((wishlist) => (
                <button
                  key={wishlist}
                  type="button"
                  className={shelves.wishlist === wishlist ? "active" : ""}
                  aria-pressed={shelves.wishlist === wishlist}
                  onClick={() => onChangeShelves({ wishlist })}
                >
                  {wishlist === "poster" ? "Tablero" : "Mosaico"}
                </button>
              ))}
            </div>
          </div>
          <div className="showcase-controls">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-pressed={shelves.lit}
              onClick={() => onChangeShelves({ lit: !shelves.lit })}
            >
              <Sun size={16} /> Iluminación{" "}
              {shelves.lit ? "activada" : "desactivada"}
            </button>
            <label className="shelf-angle">
              Giro al señalar en 3D
              <input
                type="range"
                min="-62"
                max="62"
                value={shelves.angle}
                onChange={(event) =>
                  onChangeShelves({ angle: event.target.valueAsNumber })
                }
              />
              <output>{shelves.angle}°</output>
            </label>
          </div>
          <div className="auth-field">
            <label>Tema visual</label>
            <ThemeSelector
              value={preferences.themeAccent}
              compact
              onSelect={onQuickThemeChange}
            />
          </div>

          <div className="auth-field">
            <label>Variantes en galería</label>
            <div className="segmented sheet-segmented">
              <button
                type="button"
                className={
                  preferences.variantDisplayMode === "grouped" ? "active" : ""
                }
                onClick={() => onChangeVariantDisplayMode("grouped")}
              >
                Juntas
              </button>
              <button
                type="button"
                className={
                  preferences.variantDisplayMode === "separated" ? "active" : ""
                }
                onClick={() => onChangeVariantDisplayMode("separated")}
              >
                Separadas
              </button>
            </div>
          </div>

          <div className="auth-field">
            <label>Tamaño de tarjetas</label>
            <div className="segmented sheet-segmented">
              {[
                [185, "S (Compacta)"],
                [235, "M (Normal)"],
                [310, "L (Grande)"],
              ].map(([size, label]) => (
                <button
                  key={String(size)}
                  type="button"
                  className={cardMin === size ? "active" : ""}
                  onClick={() => onChangeCardMin(Number(size))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {section === "backup" && (
        <div className="tools-action-list">
          {" "}
          <button
            type="button"
            className="tools-action-btn"
            onClick={onExportBackup}
          >
            <Download size={15} />
            <div>
              <strong>Exportar respaldo JSON</strong>
              <span>Descarga checklist, notas, objetivos y fotos</span>
            </div>
          </button>
          <button
            type="button"
            className="tools-action-btn"
            onClick={() => {
              onTriggerImportBackup();
            }}
          >
            <Upload size={15} />
            <div>
              <strong>Importar respaldo JSON</strong>
              <span>Restaurar estado personal guardado</span>
            </div>
          </button>
        </div>
      )}
    </section>
  );
};
