"use client";

import React from "react";
import {
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  FolderPlus,
  Heart,
  HelpCircle,
  LogIn,
  Package,
  Sparkles,
  Star,
  Store,
  Target,
  X,
} from "lucide-react";
import type { AppSection } from "@/types";

interface OnboardingBannerProps {
  ownedCount: number;
  wishCount: number;
  hasAccount: boolean;
  shopEnabled: boolean;
  onDismiss: () => void;
  onOpenHelp: () => void;
  onOpenAuth: () => void;
  onSelectSection: (section: AppSection) => void;
}

export const OnboardingBanner: React.FC<OnboardingBannerProps> = ({
  ownedCount,
  wishCount,
  hasAccount,
  shopEnabled,
  onDismiss,
  onOpenHelp,
  onOpenAuth,
  onSelectSection,
}) => {
  return (
    <section
      className="onboarding-guide"
      aria-label="Guía rápida para empezar"
    >
      <div className="onboarding-head">
        <div>
          <span className="onboarding-eyebrow">
            <Sparkles size={12} /> PRIMEROS PASOS
          </span>
          <h2>¡Hola! Así funciona tu archivo en 3 pasos</h2>
        </div>
        <button
          type="button"
          className="mini-btn"
          onClick={onDismiss}
          title="Ocultar esta guía"
        >
          <X size={13} /> Ocultar
        </button>
      </div>

      <div className="onboarding-steps">
        <div className="onboarding-step-card">
          <span className="onboarding-step-icon is-owned">
            <Check size={16} />
          </span>
          <div>
            <strong>1. Marca las que ya tienes</strong>
            <p>
              Pulsa el botón verde <b>✓</b> en cualquier muñeca de abajo. Se
              guardará automáticamente en{" "}
              <button
                type="button"
                className="onboarding-inline-link"
                onClick={() => onSelectSection("collection")}
              >
                Mi Colección ({ownedCount})
              </button>
              .
            </p>
          </div>
        </div>

        <div className="onboarding-step-card">
          <span className="onboarding-step-icon is-wish">
            <Heart size={16} />
          </span>
          <div>
            <strong>2. Guarda tus deseos</strong>
            <p>
              Pulsa el corazón <b>♡</b> en las que quieres conseguir para crear
              tu{" "}
              <button
                type="button"
                className="onboarding-inline-link"
                onClick={() => onSelectSection("wishlist")}
              >
                Wishlist ({wishCount})
              </button>
              .
            </p>
          </div>
        </div>

        <div className="onboarding-step-card">
          <span className="onboarding-step-icon is-shop">
            {shopEnabled ? <Store size={16} /> : <CalendarDays size={16} />}
          </span>
          <div>
            <strong>3. Controla gastos o usa Mi Tienda</strong>
            <p>
              Anota lo que gastas en € en{" "}
              <button
                type="button"
                className="onboarding-inline-link"
                onClick={() => onSelectSection("purchases")}
              >
                Compras
              </button>
              , o activa{" "}
              <button
                type="button"
                className="onboarding-inline-link"
                onClick={() => onSelectSection("shop")}
              >
                Mi Tienda
              </button>{" "}
              para rotar muñecas con puntos diarios.
            </p>
          </div>
        </div>
      </div>

      <div className="onboarding-foot">
        <button
          type="button"
          className="mini-btn active"
          onClick={onOpenHelp}
        >
          <HelpCircle size={13} /> Ver guía completa
        </button>
        {!hasAccount && (
          <button
            type="button"
            className="mini-btn"
            onClick={onOpenAuth}
          >
            <LogIn size={13} /> Crear cuenta gratis (nube)
          </button>
        )}
      </div>
    </section>
  );
};

interface QuickHelpModalProps {
  open: boolean;
  shopEnabled: boolean;
  onClose: () => void;
  onSelectSection: (section: AppSection) => void;
  onOpenUploadPhotos: () => void;
  onOpenGoalModal: () => void;
  onOpenCollections: () => void;
}

export const QuickHelpModal: React.FC<QuickHelpModalProps> = ({
  open,
  shopEnabled,
  onClose,
  onSelectSection,
  onOpenUploadPhotos,
  onOpenGoalModal,
  onOpenCollections,
}) => {
  if (!open) return null;

  const goTo = (target: AppSection) => {
    onClose();
    onSelectSection(target);
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Cómo funciona la aplicación"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="help-modal-shell">
        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <HelpCircle size={18} />
            </span>
            <div>
              <h2>Cómo funciona Collector Archive</h2>
              <p>Guía rápida de botones, secciones y herramientas</p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar guía rápida"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="help-modal-body">
          <section className="help-block">
            <h3>1. ¿Qué hace cada botón en las tarjetas?</h3>
            <div className="help-legend-grid">
              <div className="help-legend-card">
                <span className="help-badge-demo is-owned">
                  <Check size={15} />
                </span>
                <div>
                  <strong>Ya la tengo</strong>
                  <p>Añade la muñeca a <b>Mi Colección</b>.</p>
                </div>
              </div>
              <div className="help-legend-card">
                <span className="help-badge-demo is-wish">
                  <Heart size={15} />
                </span>
                <div>
                  <strong>La quiero</strong>
                  <p>La guarda en tu <b>Wishlist</b> visual.</p>
                </div>
              </div>
              <div className="help-legend-card">
                <span className="help-badge-demo is-fav">
                  <Star size={15} />
                </span>
                <div>
                  <strong>Tocar la foto / Ficha</strong>
                  <p>Abre fotos grandes, notas personales, favorita ★ y fotos reales.</p>
                </div>
              </div>
            </div>
          </section>

          <section className="help-block">
            <h3>2. ¿Para qué sirve cada sección? (Toca para ir)</h3>
            <div className="help-sections-grid">
              <button
                type="button"
                className="help-section-card"
                onClick={() => goTo("catalog")}
              >
                <Compass size={17} />
                <div>
                  <strong>Explorar</strong>
                  <span>Catálogo completo para buscar muñecas y marcar ✓ o ♡.</span>
                </div>
              </button>

              <button
                type="button"
                className="help-section-card"
                onClick={() => goTo("collection")}
              >
                <CheckCircle2 size={17} />
                <div>
                  <strong>Mi Colección</strong>
                  <span>Solo tus muñecas conseguidas, favoritas y notas.</span>
                </div>
              </button>

              <button
                type="button"
                className="help-section-card"
                onClick={() => goTo("wishlist")}
              >
                <Heart size={17} />
                <div>
                  <strong>Wishlist</strong>
                  <span>Lista de deseos con griales, prioridad y precio objetivo.</span>
                </div>
              </button>

              <button
                type="button"
                className="help-section-card"
                onClick={() => goTo("purchases")}
              >
                <CalendarDays size={17} />
                <div>
                  <strong>Compras (€)</strong>
                  <span>Diario de gastos reales en euros mes a mes y presupuesto.</span>
                </div>
              </button>

              <button
                type="button"
                className="help-section-card"
                onClick={() => goTo("shop")}
              >
                <Store size={17} />
                <div>
                  <strong>Mi Tienda (puntos)</strong>
                  <span>
                    Juego opcional para sacar muñecas del almacén usando puntos diarios y tarjeta RFID.
                  </span>
                </div>
              </button>

              {shopEnabled && (
                <button
                  type="button"
                  className="help-section-card"
                  onClick={() => goTo("storage")}
                >
                  <Package size={17} />
                  <div>
                    <strong>Almacén y Rotación</strong>
                    <span>
                      Stock en almacén o vitrina, precios, devoluciones y ruleta ponderada.
                    </span>
                  </div>
                </button>
              )}
            </div>
          </section>

          <section className="help-block">
            <h3>3. Herramientas adicionales</h3>
            <div className="help-tools-row">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  onClose();
                  onOpenGoalModal();
                }}
              >
                <Target size={14} /> Configurar objetivos
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  onClose();
                  onOpenUploadPhotos();
                }}
              >
                <Camera size={14} /> Subir mis fotos / pieza propia
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  onClose();
                  onOpenCollections();
                }}
              >
                <FolderPlus size={14} /> Añadir colecciones / IA
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
