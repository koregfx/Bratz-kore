"use client";

import React, { useEffect, useRef } from "react";
import {
  Download,
  PlusSquare,
  RefreshCw,
  Share,
  Smartphone,
  WifiOff,
  X,
} from "lucide-react";

interface PwaStatusBarsProps {
  isOnline: boolean;
  shouldShowBanner: boolean;
  canPromptInstall: boolean;
  onPromptInstall: () => void;
  onDismissBanner: () => void;
}

export const PwaStatusBars: React.FC<PwaStatusBarsProps> = ({
  isOnline,
  shouldShowBanner,
  canPromptInstall,
  onPromptInstall,
  onDismissBanner,
}) => {
  if (isOnline && !shouldShowBanner) return null;

  return (
    <div className="pwa-banners-wrap">
      {!isOnline && (
        <div className="pwa-offline-bar" role="status" aria-live="polite">
          <WifiOff size={15} />
          <span>
            Sin conexión. La sincronización requiere internet.
          </span>
        </div>
      )}

      {shouldShowBanner && (
        <div
          className="pwa-install-banner"
          role="region"
          aria-label="Instalar aplicación"
        >
          <img
            src="/icons/orbit-192.png"
            alt=""
            className="pwa-install-icon"
            width={44}
            height={44}
          />
          <div className="pwa-install-copy">
            <strong>Instala Collector Archive</strong>
            <span>
              Ábrela desde la pantalla de inicio
            </span>
          </div>
          <div className="pwa-install-actions">
            <button
              type="button"
              className="btn btn-pink btn-sm"
              onClick={onPromptInstall}
            >
              {canPromptInstall ? (
                <>
                  <Download size={14} /> Instalar
                </>
              ) : (
                <>
                  <Smartphone size={14} /> Cómo instalar
                </>
              )}
            </button>
            <button
              type="button"
              className="pwa-banner-close"
              aria-label="Ocultar aviso de instalación"
              onClick={onDismissBanner}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface PwaOverlaysProps {
  hasUpdate: boolean;
  iosGuideOpen: boolean;
  onApplyUpdate: () => void;
  onCloseIosGuide: () => void;
}

export const PwaOverlays: React.FC<PwaOverlaysProps> = ({
  hasUpdate,
  iosGuideOpen,
  onApplyUpdate,
  onCloseIosGuide,
}) => {
  const guideRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const guide = guideRef.current;
    if (!iosGuideOpen || !guide) return;
    guide.showModal();
    return () => guide.close();
  }, [iosGuideOpen]);

  return (
    <>
      {hasUpdate && (
        <div className="pwa-update-pill" role="status" aria-live="polite">
          <span>Nueva versión lista</span>
          <button
            type="button"
            className="btn btn-pink btn-sm"
            onClick={onApplyUpdate}
          >
            <RefreshCw size={13} /> Actualizar
          </button>
        </div>
      )}

      {iosGuideOpen && (
        <dialog
          ref={guideRef}
          className="pwa-ios-dialog"
          aria-label="Instalar en iPhone o iPad"
          onCancel={(event) => {
            event.preventDefault();
            onCloseIosGuide();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) onCloseIosGuide();
          }}
        >
          <div className="account-modal-shell pwa-ios-modal-shell">
            <div className="goal-modal-header">
              <div className="goal-modal-title-wrap">
                <span className="goal-icon-badge">
                  <Smartphone size={19} />
                </span>
                <div>
                  <h2>Instalar en iPhone / iPad</h2>
                </div>
              </div>
              <button
                type="button"
                className="close-modal"
                aria-label="Cerrar guía de instalación"
                onClick={onCloseIosGuide}
              >
                <X size={18} />
              </button>
            </div>

            <div className="account-modal-body">
              <ol className="pwa-ios-steps">
                <li>
                  <span className="pwa-step-num">1</span>
                  <div className="pwa-step-copy">
                    <strong>
                      Toca el botón Compartir <Share size={15} />
                    </strong>
                    <span>
                      Si no aparece «Compartir», abre el menú de la página en Safari.
                    </span>
                  </div>
                </li>
                <li>
                  <span className="pwa-step-num">2</span>
                  <div className="pwa-step-copy">
                    <strong>
                      Pulsa «Añadir a pantalla de inicio»{" "}
                      <PlusSquare size={15} />
                    </strong>
                    <span>
                      Si aparece «Abrir como app web», actívalo y pulsa «Añadir». Si tu navegador no ofrece esta opción, abre Collector Archive en Safari.
                    </span>
                  </div>
                </li>
              </ol>

              <button
                type="button"
                className="btn btn-pink"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={onCloseIosGuide}
              >
                Entendido
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
};
