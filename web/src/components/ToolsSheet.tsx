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
  Heart,
  LogIn,
  LogOut,
  Search,
  Settings,
  Shield,
  Shuffle,
  Smartphone,
  Sparkles,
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

interface ToolsSheetProps {
  open: boolean;
  user: AuthUserSummary | null;
  greetingName: string;
  syncState: "local" | "syncing" | "synced" | "error";
  isAdmin: boolean;
  overridesCount: number;
  activeCollectionsCount: number;
  activeGoalName: string;
  goalPercent: number;
  preferences: UserPreferences;
  cardMin: number;
  section?: AppSection;
  ownedCount?: number;
  wishCount?: number;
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
  onOpenShopSettings?: () => void;
  onToggleShopMode?: (enabled: boolean) => void;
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

const THEME_SWATCHES: { id: ThemeAccent; label: string; color: string }[] = [
  { id: "crimson", label: "Carmesí", color: "#b81d5b" },
  { id: "violet", label: "Violeta", color: "#6e27a8" },
  { id: "teal", label: "Turquesa", color: "#0f6f8a" },
  { id: "amber", label: "Ámbar", color: "#b45309" },
  { id: "slate", label: "Grafito", color: "#334155" },
];

export const ToolsSheet: React.FC<ToolsSheetProps> = ({
  open,
  user,
  greetingName,
  syncState,
  isAdmin,
  overridesCount,
  activeCollectionsCount,
  activeGoalName,
  goalPercent,
  preferences,
  cardMin,
  section = "catalog",
  ownedCount = 0,
  wishCount = 0,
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
  onOpenShopSettings,
  onToggleShopMode,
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
    appearance: true,
    catalog: true,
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
              <p>Cuenta, apariencia rápida y herramientas del archivo</p>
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
          {/* ACCOUNT & CLOUD CARD */}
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

          {/* ACCORDION 1: QUICK APPEARANCE */}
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
                  <label>Color de acento</label>
                  <div className="color-swatch-row">
                    {THEME_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        className={`theme-chip-mini ${
                          preferences.themeAccent === sw.id ? "active" : ""
                        }`}
                        style={{ "--swatch": sw.color } as React.CSSProperties}
                        onClick={() => onQuickThemeChange(sw.id)}
                      >
                        <span className="theme-dot" />
                        <span>{sw.label}</span>
                      </button>
                    ))}
                  </div>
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

          {/* ACCORDION 2: COLLECTIONS & CATALOG TOOLS */}
          <section className="sheet-accordion">
            <button
              type="button"
              className="sheet-accordion-trigger"
              aria-expanded={sections.catalog}
              onClick={() => toggleSection("catalog")}
            >
              <span className="sheet-accordion-title">
                Catálogo y colecciones
              </span>
              {sections.catalog ? (
                <ChevronDown size={15} />
              ) : (
                <ChevronRight size={15} />
              )}
            </button>
            {sections.catalog && (
              <div className="sheet-accordion-body">
                <div className="tools-action-list">
                  {onSelectSection && (
                    <button
                      type="button"
                      className={`tools-action-btn ${section === "collection" ? "tools-action-highlight" : ""}`}
                      onClick={() => {
                        onClose();
                        onSelectSection("collection");
                      }}
                    >
                      <Heart size={15} />
                      <div>
                        <strong>Mi Colección ({ownedCount})</strong>
                        <span>Gestionar expuestas, guardadas y precios</span>
                      </div>
                    </button>
                  )}

                  {onSelectSection && (
                    <button
                      type="button"
                      className={`tools-action-btn ${section === "wishlist" ? "tools-action-highlight" : ""}`}
                      onClick={() => {
                        onClose();
                        onSelectSection("wishlist");
                      }}
                    >
                      <Sparkles size={15} />
                      <div>
                        <strong>Wishlist visual ({wishCount})</strong>
                        <span>Muro de deseos, griales y precios objetivo</span>
                      </div>
                    </button>
                  )}

                  {onSelectSection && (
                    <button
                      type="button"
                      className={`tools-action-btn ${section === "purchases" ? "tools-action-highlight" : ""}`}
                      onClick={() => {
                        onClose();
                        onSelectSection("purchases");
                      }}
                    >
                      <CalendarDays size={15} />
                      <div>
                        <strong>
                          Compras por mes
                          {monthPurchasesCount > 0
                            ? ` (${formatCurrency(monthPurchasesTotal)})`
                            : ""}
                        </strong>
                        <span>Historial mensual, gráfica y presupuesto</span>
                      </div>
                    </button>
                  )}

                  {shop && onSelectSection && (
                    <button
                      type="button"
                      className={`tools-action-btn ${
                        section === "shop" || dailyClaimAvailable
                          ? "tools-action-highlight"
                          : ""
                      }`}
                      onClick={() => {
                        onClose();
                        if (!shop.enabled && onToggleShopMode) {
                          onToggleShopMode(true);
                        }
                        onSelectSection("shop");
                      }}
                    >
                      <Store size={15} />
                      <div>
                        <strong>
                          {shop.enabled
                            ? `${shop.shopName} (${formatPoints(shop.pointsBalance)})`
                            : "Activar Modo Tienda Propia"}
                        </strong>
                        <span>
                          {shop.enabled
                            ? dailyClaimAvailable
                              ? "¡Tienes puntos diarios por cobrar!"
                              : "Explorar muñecas guardadas y comprar"
                            : "Explora tus muñecas guardadas como tienda"}
                        </span>
                      </div>
                    </button>
                  )}

                  {onOpenShopSettings && (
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
                        <strong>Tarjeta RFID y ajustes de tienda</strong>
                        <span>Vincular tarjeta NFC, precio base y puntos</span>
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
                      <strong>Colecciones ({activeCollectionsCount})</strong>
                      <span>Activar, subir JSON/CSV o exportar</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="tools-action-btn tools-action-highlight"
                    onClick={() => {
                      onClose();
                      onOpenCollections("ai-prompt");
                    }}
                  >
                    <Sparkles size={15} />
                    <div>
                      <strong>Generar colección con IA</strong>
                      <span>Prompt oficial + fandom listo para copiar</span>
                    </div>
                  </button>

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
                      <strong>Objetivos ({goalPercent}%)</strong>
                      <span>{activeGoalName}</span>
                    </div>
                  </button>

                  {onOpenImageFinder && (
                    <button
                      type="button"
                      className="tools-action-btn tools-action-highlight"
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
                      onOpenUploadPhotos();
                    }}
                  >
                    <Camera size={15} />
                    <div>
                      <strong>Subir mis fotos</strong>
                      <span>Añadir fotos reales o piezas propias</span>
                    </div>
                  </button>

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
                        <strong>
                          Panel Admin ({overridesCount})
                        </strong>
                        <span>Unir fichas, variantes y proveedores</span>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* ACCORDION 3: BACKUP & UTILITIES */}
          <section className="sheet-accordion">
            <button
              type="button"
              className="sheet-accordion-trigger"
              aria-expanded={sections.backup}
              onClick={() => toggleSection("backup")}
            >
              <span className="sheet-accordion-title">
                Utilidades y respaldo
              </span>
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
