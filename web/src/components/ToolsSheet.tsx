"use client";

import React, { useRef, useState } from "react";
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  CloudUpload,
  CreditCard,
  Download,
  FolderPlus,
  HelpCircle,
  LogIn,
  LogOut,
  Package,
  Pencil,
  Search,
  Settings,
  Shield,
  Shuffle,
  Smartphone,
  Store,
  Target,
  Upload,
  User,
  WifiOff,
  X,
} from "lucide-react";
import type { CollectionsTab } from "@/components/CollectionsModal";
import type {
  AppSection,
  AuthUserSummary,
  OwnShopState,
  ThemeAccent,
  UserPreferences,
  VariantDisplayMode,
} from "@/types";
import { formatCurrency } from "@/utils/purchases";
import { formatPoints } from "@/utils/shop";
import { ThemeSelector } from "@/components/ThemeSelector";

function RenameAccount({ name, save }: {
  name: string;
  save: (name: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (draft === null) {
    return (
      <button type="button" className="mini-btn" onClick={() => {
        setDraft(name);
        setFailed(false);
      }}>
        <Pencil size={12} /> Cambiar nombre
      </button>
    );
  }

  const clean = draft.trim();
  return (
    <form className="account-rename" onSubmit={async (event) => {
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
    }}>
      <label htmlFor="account-name">Nombre visible</label>
      <input id="account-name" className="ctrl" autoFocus autoComplete="nickname"
        value={draft} maxLength={60} required disabled={busy}
        onChange={(event) => setDraft(event.target.value)} />
      {failed && <small role="alert">No se pudo guardar el nombre. Vuelve a intentarlo.</small>}
      <button type="submit" className="btn btn-pink btn-sm" disabled={busy || !clean || clean === name}>
        {busy ? "Guardando…" : "Guardar nombre"}
      </button>
      <button type="button" className="mini-btn" disabled={busy} onClick={() => setDraft(null)}>Cancelar</button>
    </form>
  );
}

interface ToolsSheetProps {
  open: boolean;
  user: AuthUserSummary | null;
  greetingName: string;
  onRename: (name: string) => Promise<boolean>;
  syncState: "local" | "syncing" | "synced" | "error";
  isAdmin: boolean;
  overridesCount: number;
  activeCollectionsCount: number;
  activeGoalName: string;
  goalPercent: number;
  preferences: UserPreferences;
  cardMin: number;
  section?: AppSection;
  storedCount?: number;
  monthPurchasesCount?: number;
  monthPurchasesTotal?: number;
  shop?: OwnShopState;
  dailyClaimAvailable?: boolean;
  isPwaStandalone?: boolean;
  canShowInstallUi?: boolean;
  isIOS?: boolean;
  isOnline?: boolean;
  onInstallPwa?: () => void;
  onClose: () => void;
  onSelectSection?: (section: AppSection) => void;
  onOpenHelp?: () => void;
  onOpenShopSettings?: () => void;
  onOpenAuth: () => void;
  onOpenPreferences: () => void;
  onOpenGoalModal: () => void;
  onOpenCollections: (tab?: CollectionsTab) => void;
  onOpenAdmin: () => void;
  onOpenUploadPhotos: () => void;
  onOpenImageFinder?: () => void;
  onRandomItem: () => void;
  onExportBackup: () => void;
  onTriggerImportBackup: () => void;
  onQuickThemeChange: (accent: ThemeAccent) => void;
  onChangeVariantDisplayMode: (mode: VariantDisplayMode) => void;
  onChangeCardMin: (size: number) => void;
  onForceSyncToCloud: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const ToolsSheet: React.FC<ToolsSheetProps> = ({
  open,
  user,
  greetingName,
  onRename,
  syncState,
  isAdmin,
  overridesCount,
  activeCollectionsCount,
  activeGoalName,
  goalPercent,
  preferences,
  cardMin,
  section = "catalog",
  storedCount = 0,
  monthPurchasesCount = 0,
  monthPurchasesTotal = 0,
  shop,
  dailyClaimAvailable = false,
  isPwaStandalone = false,
  canShowInstallUi = false,
  isIOS = false,
  isOnline = true,
  onInstallPwa,
  onClose,
  onSelectSection,
  onOpenHelp,
  onOpenShopSettings,
  onOpenAuth,
  onOpenPreferences,
  onOpenGoalModal,
  onOpenCollections,
  onOpenAdmin,
  onOpenUploadPhotos,
  onOpenImageFinder,
  onRandomItem,
  onExportBackup,
  onTriggerImportBackup,
  onQuickThemeChange,
  onChangeVariantDisplayMode,
  onChangeCardMin,
  onForceSyncToCloud,
  onSignOut,
}) => {
  const [sections, setSections] = useState({
    tools: true,
    appearance: true,
    backup: false,
  });
  const touchStartYRef = useRef<number | null>(null);

  if (!open) return null;

  const toggleSection = (key: keyof typeof sections) =>
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleHeaderTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartYRef.current = e.touches[0].clientY;
    }
  };

  const handleHeaderTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current !== null && e.changedTouches.length) {
      const dy = e.changedTouches[0].clientY - touchStartYRef.current;
      if (dy > 75) onClose();
    }
    touchStartYRef.current = null;
  };

  return (
    <div
      className="sheet-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Menú y configuración"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="side-sheet side-sheet-narrow">
        <div
          className="sheet-drag-handle"
          aria-hidden="true"
          onTouchStart={handleHeaderTouchStart}
          onTouchEnd={handleHeaderTouchEnd}
        />
        <div
          className="side-sheet-header"
          onTouchStart={handleHeaderTouchStart}
          onTouchEnd={handleHeaderTouchEnd}
        >
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <User size={17} />
            </span>
            <div>
              <h2>Menú y ajustes</h2>
              <p>Cuenta, herramientas y apariencia</p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar menú"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="side-sheet-body">
          {/* 1. ACCOUNT & CLOUD CARD */}
          <div className="tools-account-card">
            <div className="tools-account-top">
              <div style={{ minWidth: 0 }}>
                <strong>
                  {user
                    ? greetingName || user.email.split("@")[0]
                    : "Modo invitado (local)"}
                </strong>
                <div className="kbd-hint">
                  {user
                    ? user.email
                    : "Inicia sesión para guardar en Supabase"}
                </div>
              </div>
              <span className={`sync-pill sync-${syncState}`}>
                {syncState === "synced" ? (
                  <>
                    <Cloud size={12} /> Sincronizado
                  </>
                ) : syncState === "syncing" ? (
                  <>
                    <Cloud size={12} /> Guardando...
                  </>
                ) : syncState === "error" ? (
                  <>
                    <CloudOff size={12} /> Error
                  </>
                ) : (
                  <>
                    <CloudOff size={12} /> Local
                  </>
                )}
              </span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {user ? (
                <>
                  <RenameAccount key={user.id} name={greetingName} save={onRename} />
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => void onForceSyncToCloud()}
                  >
                    <CloudUpload size={12} /> Forzar subida
                  </button>
                  <button
                    type="button"
                    className="mini-btn btn-danger-mini"
                    onClick={() => {
                      void onSignOut();
                      onClose();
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
                    onClose();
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

          {/* 2. MOBILE EXTRA SECTIONS */}
          {onSelectSection && (
            <div className="tools-mobile-sections">
              <span className="sheet-accordion-title">Más secciones</span>
              <div className="tools-action-list">
                <button
                  type="button"
                  className={`tools-action-btn ${
                    section === "purchases" ? "tools-action-highlight" : ""
                  }`}
                  onClick={() => {
                    onClose();
                    onSelectSection("purchases");
                  }}
                >
                  <CalendarDays size={15} />
                  <div>
                    <strong>
                      Compras (€)
                      {monthPurchasesCount > 0
                        ? ` · ${formatCurrency(monthPurchasesTotal)}`
                        : ""}
                    </strong>
                    <span>Gastos reales por mes y presupuesto</span>
                  </div>
                </button>

                <button
                  type="button"
                  className={`tools-action-btn ${
                    section === "shop" || dailyClaimAvailable
                      ? "tools-action-highlight"
                      : ""
                  }`}
                  onClick={() => {
                    onClose();
                    onSelectSection("shop");
                  }}
                >
                  <Store size={15} />
                  <div>
                    <strong>
                      {shop?.enabled
                        ? `${shop.shopName} (${formatPoints(shop.pointsBalance)})`
                        : "Mi Tienda Propia"}
                    </strong>
                    <span>
                      {shop?.enabled
                        ? dailyClaimAvailable
                          ? "¡Tienes puntos diarios por cobrar!"
                          : "Escaparate y compras con puntos"
                        : "Juego opcional con puntos diarios"}
                    </span>
                  </div>
                </button>

                {shop?.enabled && (
                  <button
                    type="button"
                    className={`tools-action-btn ${
                      section === "storage" ? "tools-action-highlight" : ""
                    }`}
                    onClick={() => {
                      onClose();
                      onSelectSection("storage");
                    }}
                  >
                    <Package size={15} />
                    <div>
                      <strong>Almacén y Rotación ({storedCount})</strong>
                      <span>Stock en almacén o vitrina, precios y aleatoria</span>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 3. TOOLS (OPEN BY DEFAULT) */}
          <section className="sheet-accordion">
            <button
              type="button"
              className="sheet-accordion-trigger"
              aria-expanded={sections.tools}
              onClick={() => toggleSection("tools")}
            >
              <span className="sheet-accordion-title">Herramientas</span>
              {sections.tools ? (
                <ChevronDown size={15} />
              ) : (
                <ChevronRight size={15} />
              )}
            </button>
            {sections.tools && (
              <div className="sheet-accordion-body">
                <div className="tools-action-list">
                  {onOpenHelp && (
                    <button
                      type="button"
                      className="tools-action-btn tools-action-highlight"
                      onClick={() => {
                        onClose();
                        onOpenHelp();
                      }}
                    >
                      <HelpCircle size={15} />
                      <div>
                        <strong>Cómo funciona (Guía rápida)</strong>
                        <span>Botones, secciones y consejos para empezar</span>
                      </div>
                    </button>
                  )}

                  <button
                    type="button"
                    className="tools-action-btn"
                    onClick={() => {
                      onClose();
                      onOpenGoalModal();
                    }}
                  >
                    <Target size={15} />
                    <div>
                      <strong>Objetivos de colección ({goalPercent}%)</strong>
                      <span>{activeGoalName}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="tools-action-btn"
                    onClick={() => {
                      onClose();
                      onOpenUploadPhotos();
                    }}
                  >
                    <Camera size={15} />
                    <div>
                      <strong>Subir mis fotos / pieza propia</strong>
                      <span>Añadir fotos reales o crear una muñeca propia</span>
                    </div>
                  </button>

                  {onOpenImageFinder && (
                    <button
                      type="button"
                      className="tools-action-btn"
                      onClick={() => {
                        onClose();
                        onOpenImageFinder();
                      }}
                    >
                      <Search size={15} />
                      <div>
                        <strong>Buscador de imágenes</strong>
                        <span>Busca fotos en Google, redes sociales y wikis</span>
                      </div>
                    </button>
                  )}

                  <button
                    type="button"
                    className="tools-action-btn"
                    onClick={() => {
                      onClose();
                      onOpenCollections("library");
                    }}
                  >
                    <FolderPlus size={15} />
                    <div>
                      <strong>
                        Colecciones y generador IA ({activeCollectionsCount})
                      </strong>
                      <span>Activar catálogos, importar JSON o crear con IA</span>
                    </div>
                  </button>

                  {shop?.enabled && onOpenShopSettings && (
                    <button
                      type="button"
                      className="tools-action-btn"
                      onClick={() => {
                        onClose();
                        onOpenShopSettings();
                      }}
                    >
                      <CreditCard size={15} />
                      <div>
                        <strong>Ajustes de tienda y RFID</strong>
                        <span>Vincular tarjeta NFC, precio base y puntos</span>
                      </div>
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      className="tools-action-btn"
                      onClick={() => {
                        onClose();
                        onOpenAdmin();
                      }}
                    >
                      <Shield size={15} />
                      <div>
                        <strong>Administrar catálogo ({overridesCount})</strong>
                        <span>Crear muñecas, editar fichas y gestionar versiones</span>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 4. QUICK APPEARANCE */}
          <section className="sheet-accordion">
            <button
              type="button"
              className="sheet-accordion-trigger"
              aria-expanded={sections.appearance}
              onClick={() => toggleSection("appearance")}
            >
              <span className="sheet-accordion-title">Apariencia rápida</span>
              {sections.appearance ? (
                <ChevronDown size={15} />
              ) : (
                <ChevronRight size={15} />
              )}
            </button>
            {sections.appearance && (
              <div className="sheet-accordion-body">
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
                        preferences.variantDisplayMode === "grouped"
                          ? "active"
                          : ""
                      }
                      onClick={() => onChangeVariantDisplayMode("grouped")}
                    >
                      Juntas
                    </button>
                    <button
                      type="button"
                      className={
                        preferences.variantDisplayMode === "separated"
                          ? "active"
                          : ""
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

                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ width: "100%", justifyContent: "center" }}
                  onClick={() => {
                    onClose();
                    onOpenPreferences();
                  }}
                >
                  <Settings size={14} /> Todas las preferencias…
                </button>
              </div>
            )}
          </section>

          {/* 5. BACKUP & UTILITIES */}
          <section className="sheet-accordion">
            <button
              type="button"
              className="sheet-accordion-trigger"
              aria-expanded={sections.backup}
              onClick={() => toggleSection("backup")}
            >
              <span className="sheet-accordion-title">Respaldo y utilidades</span>
              {sections.backup ? (
                <ChevronDown size={15} />
              ) : (
                <ChevronRight size={15} />
              )}
            </button>
            {sections.backup && (
              <div className="sheet-accordion-body">
                <div className="tools-action-list">
                  <button
                    type="button"
                    className="tools-action-btn"
                    onClick={() => {
                      onClose();
                      onRandomItem();
                    }}
                  >
                    <Shuffle size={15} />
                    <div>
                      <strong>Sorpréndeme</strong>
                      <span>Abrir un artículo al azar del filtro actual</span>
                    </div>
                  </button>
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
                      onClose();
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
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
};
