"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Heart,
  ImagePlus,
  Layers,
  Pencil,
  Star,
  Target,
  Trash2,
  X,
} from "lucide-react";
import type { BackdropMode, CollectionGoal, DollItem } from "../types";
import { getExternalLinkLabel } from "../utils/catalog";
import { getProviderShortLabel } from "../utils/overrides";

interface DetailModalProps {
  item: DollItem | null;
  initialPhotoIndex: number;
  isAdmin?: boolean;
  owned: boolean;
  wish: boolean;
  fav: boolean;
  comparing: boolean;
  inActiveGoal: boolean;
  activeGoal: CollectionGoal;
  customCoverPhotoId: string | null;
  defaultBackdrop?: BackdropMode;
  note: string;
  onClose: () => void;
  onAdminEdit?: (dollId: string) => void;
  onStepDoll: (delta: number) => void;
  onToggleOwned: (id: string) => void;
  onToggleWish: (id: string) => void;
  onToggleFav: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onToggleCustomGoal: (id: string) => void;
  onChangeNote: (id: string, note: string) => void;
  onUploadPhotos: (
    dollId: string,
    files: FileList | File[],
    options?: { markOwned?: boolean; setAsCover?: boolean },
  ) => Promise<number>;
  onDeleteUserPhoto: (photoId: string) => void;
  onUpdateUserPhotoCaption: (photoId: string, caption: string) => void;
  onSetCustomCover: (dollId: string, photoId: string | null) => void;
  onDeleteCustomDoll: (dollId: string) => void;
  onJumpCharacter: (character: string) => void;
  onJumpLine: (line: string) => void;
  onOpenGoalModal: () => void;
  onCopyFolder: (folder: string) => void;
}

export const DetailModal: React.FC<DetailModalProps> = ({
  item,
  initialPhotoIndex,
  isAdmin = false,
  owned,
  wish,
  fav,
  comparing,
  inActiveGoal,
  activeGoal,
  customCoverPhotoId,
  defaultBackdrop = "white",
  note,
  onClose,
  onAdminEdit,
  onStepDoll,
  onToggleOwned,
  onToggleWish,
  onToggleFav,
  onToggleCompare,
  onToggleCustomGoal,
  onChangeNote,
  onUploadPhotos,
  onDeleteUserPhoto,
  onUpdateUserPhotoCaption,
  onSetCustomCover,
  onDeleteCustomDoll,
  onJumpCharacter,
  onJumpLine,
  onOpenGoalModal,
  onCopyFolder,
}) => {
  const [photoIdx, setPhotoIdx] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string>("all");
  const [selectedProvider, setSelectedProvider] = useState<string>("all");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [backdrop, setBackdrop] = useState<BackdropMode>(defaultBackdrop);
  const [resText, setResText] = useState("");

  useEffect(() => {
    setBackdrop(defaultBackdrop);
  }, [defaultBackdrop]);
  const dragOrigin = useRef({ x: 0, y: 0 });
  const touchSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const movedRef = useRef(false);
  const filmstripRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!item) return;
    const clamped = Math.max(
      0,
      Math.min(initialPhotoIndex, Math.max(0, item.images.length - 1)),
    );
    setPhotoIdx(clamped);
    setSelectedVariantId("all");
    setSelectedProvider("all");
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setResText("");
  }, [item?.id, initialPhotoIndex]);

  // Clamp photoIdx if a user photo gets deleted
  useEffect(() => {
    if (!item) return;
    if (photoIdx >= item.images.length && item.images.length > 0) {
      setPhotoIdx(item.images.length - 1);
    }
  }, [item, photoIdx]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPhotoIdx((i) => (i - 1 + item.images.length) % item.images.length);
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setPhotoIdx((i) => (i + 1) % item.images.length);
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (e.key === "[") {
        e.preventDefault();
        onStepDoll(-1);
      } else if (e.key === "]") {
        e.preventDefault();
        onStepDoll(1);
      } else if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        setZoom((z) => {
          if (z <= 1.05) return 2.2;
          setPan({ x: 0, y: 0 });
          return 1;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onStepDoll]);

  useEffect(() => {
    const strip = filmstripRef.current;
    if (!strip) return;
    const activeBtn = strip.querySelector<HTMLElement>(
      `[data-photo-idx="${photoIdx}"]`,
    );
    activeBtn?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [photoIdx, item]);

  if (!item) return null;

  const displayedImages = item.images.filter((img) => {
    if (selectedVariantId !== "all") {
      const vId = img.variantId || "base";
      if (vId !== selectedVariantId && !img.isUserPhoto) return false;
    }
    if (selectedProvider !== "all") {
      if ((img.provider || "") !== selectedProvider) return false;
    }
    return true;
  });
  const activeImages = displayedImages.length ? displayedImages : item.images;
  const safeIdx = Math.max(
    0,
    Math.min(photoIdx, Math.max(0, activeImages.length - 1)),
  );
  const currentImg = activeImages[safeIdx] || activeImages[0];
  const activeVariantObj =
    selectedVariantId !== "all"
      ? item.variants?.find((v) => v.id === selectedVariantId) || null
      : null;

  const imageProviders = Array.from(
    new Set(
      item.images
        .map((img) => img.provider)
        .filter((p): p is string => Boolean(p)),
    ),
  );

  const userPhotoCount = item.images.filter((i) => i.isUserPhoto).length;
  const isCurrentUserPhoto = Boolean(
    currentImg?.isUserPhoto && currentImg.userPhotoId,
  );
  const isCurrentCover = Boolean(
    isCurrentUserPhoto && customCoverPhotoId === currentImg.userPhotoId,
  );

  const resetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const selectPhoto = (idx: number) => {
    if (!activeImages.length) return;
    setPhotoIdx((idx + activeImages.length) % activeImages.length);
    resetZoom();
    setResText("");
  };

  const handleFiles = async (files: FileList | File[]) => {
    if (!files.length) return;
    setUploading(true);
    const prevLen = item.images.length;
    try {
      const added = await onUploadPhotos(item.id, files, { markOwned: true });
      if (added > 0) {
        setPhotoIdx(prevLen);
        resetZoom();
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`modal-shell ${dropActive ? "drop-highlight" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDropActive(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDropActive(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDropActive(false);
          if (e.dataTransfer.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
      >
        <div className="viewer-pane">
          <div className="viewer-topbar">
            <div className="viewer-controls">
              <span style={{ fontWeight: 700, fontSize: "0.86rem" }}>
                {safeIdx + 1} / {activeImages.length}
              </span>
              {currentImg?.provider && !isCurrentUserPhoto && (
                <span className="pill pill-provider-viewer">
                  {getProviderShortLabel(currentImg.provider)}
                </span>
              )}
              {currentImg?.variantLabel &&
                item.variants &&
                item.variants.length > 1 && (
                  <span className="pill pill-variant">
                    {currentImg.variantLabel}
                  </span>
                )}
              {isCurrentUserPhoto && (
                <span className="pill pill-user-photo">
                  <Camera size={11} /> Mi foto
                </span>
              )}
              {resText && <span className="kbd-hint">{resText}</span>}
            </div>
            <div className="viewer-controls">
              <button
                type="button"
                className="mini-btn"
                title="Alejar"
                onClick={() => {
                  const next = Math.max(1, +(zoom - 0.5).toFixed(2));
                  setZoom(next);
                  if (next <= 1) setPan({ x: 0, y: 0 });
                }}
              >
                −
              </button>
              <button
                type="button"
                className="mini-btn"
                title="Reiniciar zoom (Z)"
                onClick={resetZoom}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                className="mini-btn"
                title="Acercar"
                onClick={() => setZoom(Math.min(4.5, +(zoom + 0.5).toFixed(2)))}
              >
                +
              </button>
              {(["white", "dark", "check"] as BackdropMode[]).map((bg) => (
                <button
                  key={bg}
                  type="button"
                  className={`mini-btn ${backdrop === bg ? "active" : ""}`}
                  onClick={() => setBackdrop(bg)}
                >
                  {bg === "white" ? "Blanco" : bg === "dark" ? "Oscuro" : "PNG"}
                </button>
              ))}
              {currentImg && (
                <a
                  className="mini-btn"
                  href={currentImg.src}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ textDecoration: "none" }}
                >
                  Original ↗
                </a>
              )}
              <button
                type="button"
                className="close-modal mobile-only-close"
                aria-label="Cerrar ficha"
                onClick={onClose}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* VARIANT & PROVIDER SUB-BAR */}
          {((item.variants && item.variants.length > 1) ||
            imageProviders.length > 1) && (
            <div className="viewer-subbar">
              {item.variants && item.variants.length > 1 && (
                <div className="subbar-group" role="tablist" aria-label="Variantes">
                  <span className="subbar-label">
                    <Layers size={12} /> Variantes:
                  </span>
                  <button
                    type="button"
                    className={`mini-btn ${
                      selectedVariantId === "all" ? "active" : ""
                    }`}
                    onClick={() => {
                      setSelectedVariantId("all");
                      setPhotoIdx(0);
                      resetZoom();
                    }}
                  >
                    Todas ({item.images.length})
                  </button>
                  {item.variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      className={`mini-btn ${
                        selectedVariantId === v.id ? "active" : ""
                      }`}
                      onClick={() => {
                        setSelectedVariantId(v.id);
                        setPhotoIdx(0);
                        resetZoom();
                      }}
                    >
                      {v.label} ({v.images.length})
                    </button>
                  ))}
                </div>
              )}

              {imageProviders.length > 1 && (
                <div
                  className="subbar-group"
                  aria-label="Filtrar fotos por proveedor"
                >
                  <span className="subbar-label">Proveedor:</span>
                  <button
                    type="button"
                    className={`mini-btn ${
                      selectedProvider === "all" ? "active" : ""
                    }`}
                    onClick={() => {
                      setSelectedProvider("all");
                      setPhotoIdx(0);
                      resetZoom();
                    }}
                  >
                    Todos
                  </button>
                  {imageProviders.map((prov) => (
                    <button
                      key={prov}
                      type="button"
                      className={`mini-btn ${
                        selectedProvider === prov ? "active" : ""
                      }`}
                      onClick={() => {
                        setSelectedProvider(prov);
                        setPhotoIdx(0);
                        resetZoom();
                      }}
                    >
                      {getProviderShortLabel(prov)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div
            className={`stage bg-${backdrop} ${zoom > 1.01 ? "zoomed" : ""} ${
              dragging ? "dragging" : ""
            }`}
            onTouchStart={(e) => {
              if (zoom > 1.05 || e.touches.length !== 1) return;
              touchSwipeRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            }}
            onTouchEnd={(e) => {
              if (zoom > 1.05 || !touchSwipeRef.current || !e.changedTouches.length) {
                touchSwipeRef.current = null;
                return;
              }
              const dx = e.changedTouches[0].clientX - touchSwipeRef.current.x;
              const dy = e.changedTouches[0].clientY - touchSwipeRef.current.y;
              touchSwipeRef.current = null;
              if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3 && item.images.length > 1) {
                selectPhoto(dx < 0 ? photoIdx + 1 : photoIdx - 1);
              }
            }}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.25 : -0.25;
              const next = Math.max(1, Math.min(4.5, +(zoom + delta).toFixed(2)));
              setZoom(next);
              if (next <= 1) setPan({ x: 0, y: 0 });
            }}
            onPointerDown={(e) => {
              if (zoom <= 1.01 || (e.target as HTMLElement).tagName !== "IMG") {
                return;
              }
              setDragging(true);
              movedRef.current = false;
              dragOrigin.current = {
                x: e.clientX - pan.x,
                y: e.clientY - pan.y,
              };
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!dragging) return;
              movedRef.current = true;
              setPan({
                x: e.clientX - dragOrigin.current.x,
                y: e.clientY - dragOrigin.current.y,
              });
            }}
            onPointerUp={() => setDragging(false)}
          >
            {activeImages.length > 1 && (
              <button
                type="button"
                className="stage-nav prev"
                aria-label="Foto anterior"
                onClick={() => selectPhoto(safeIdx - 1)}
              >
                <ChevronLeft size={22} />
              </button>
            )}
            {currentImg && (
              <img
                src={currentImg.src}
                alt={`${item.title} (${safeIdx + 1}/${activeImages.length})`}
                draggable={false}
                referrerPolicy="no-referrer"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                }}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    setResText(`${img.naturalWidth} × ${img.naturalHeight} px`);
                  }
                }}
                onClick={() => {
                  if (movedRef.current) {
                    movedRef.current = false;
                    return;
                  }
                  if (zoom <= 1.05) {
                    setZoom(2.2);
                  } else {
                    resetZoom();
                  }
                }}
              />
            )}
            {activeImages.length > 1 && (
              <button
                type="button"
                className="stage-nav next"
                aria-label="Foto siguiente"
                onClick={() => selectPhoto(safeIdx + 1)}
              >
                <ChevronRight size={22} />
              </button>
            )}

            {dropActive && (
              <div className="drop-overlay">
                <ImagePlus size={36} />
                <strong>Suelta tus fotos aquí para subirlas a {item.title}</strong>
              </div>
            )}
          </div>

          {/* USER PHOTO ACTIONS BAR */}
          {isCurrentUserPhoto && currentImg.userPhotoId && (
            <div className="user-photo-bar">
              <input
                type="text"
                className="caption-input"
                value={currentImg.caption || ""}
                onChange={(e) =>
                  onUpdateUserPhotoCaption(
                    currentImg.userPhotoId!,
                    e.target.value,
                  )
                }
                placeholder="Añade un pie de foto (ej. En mi estantería, restyle...)"
              />
              <button
                type="button"
                className={`mini-btn ${isCurrentCover ? "active" : ""}`}
                onClick={() =>
                  onSetCustomCover(
                    item.id,
                    isCurrentCover ? null : currentImg.userPhotoId!,
                  )
                }
              >
                <Star size={13} />{" "}
                {isCurrentCover ? "Quitar portada" : "Usar como portada"}
              </button>
              <button
                type="button"
                className="mini-btn btn-danger-mini"
                onClick={() => onDeleteUserPhoto(currentImg.userPhotoId!)}
              >
                <Trash2 size={13} /> Eliminar
              </button>
            </div>
          )}

          <div className="filmstrip" ref={filmstripRef}>
            {activeImages.map((img, i) => (
              <button
                key={`${img.userPhotoId || img.src}-${i}`}
                type="button"
                data-photo-idx={i}
                className={`filmstrip-item ${i === safeIdx ? "active" : ""} ${
                  img.isUserPhoto ? "is-user-thumb" : ""
                }`}
                title={
                  img.caption ||
                  `${img.name}${img.provider ? ` · ${img.provider}` : ""}`
                }
                onClick={() => selectPhoto(i)}
              >
                <img
                  src={img.thumb || img.src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
                {img.isUserPhoto && <span className="user-thumb-dot">★</span>}
              </button>
            ))}
            <button
              type="button"
              className="filmstrip-add"
              title="Subir mis fotos de esta muñeca"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={20} />
              <span>{uploading ? "..." : "Subir"}</span>
            </button>
          </div>
        </div>

        <aside className="details-pane">
          <div className="details-header">
            <h2 className="details-title">{item.title}</h2>
            <button
              type="button"
              className="close-modal"
              aria-label="Cerrar"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>

          <div className="clickable-tags">
            {item.brand && (
              <span className="tag-link" style={{ cursor: "default" }}>
                {item.brand}
              </span>
            )}
            <button
              type="button"
              className="tag-link"
              onClick={() => onJumpCharacter(item.character)}
            >
              Personaje: {item.character}
            </button>
            <button
              type="button"
              className="tag-link"
              onClick={() => onJumpLine(item.line)}
            >
              Línea: {item.line}
            </button>
            {item.generation && (
              <span className="tag-link" style={{ cursor: "default" }}>
                {item.generation}
              </span>
            )}
            {item.year && (
              <span className="tag-link" style={{ cursor: "default" }}>
                Año: {item.year}
              </span>
            )}
            <span className="tag-link" style={{ cursor: "default" }}>
              {item.type}
            </span>
            {item.badges.map((b) => (
              <span key={b} className="pill pill-collector">
                {b}
              </span>
            ))}
          </div>

          {(item.adminNotes || activeVariantObj?.notes) && (
            <div className="admin-editorial-note">
              <strong>
                {activeVariantObj?.notes
                  ? `Variante ${activeVariantObj.label}`
                  : "Nota del archivo"}
              </strong>
              <p>{activeVariantObj?.notes || item.adminNotes}</p>
            </div>
          )}

          {/* PERSONAL PHOTO UPLOAD BOX */}
          <div className="detail-upload-card">
            <div className="detail-goal-info">
              <Camera size={16} />
              <div>
                <strong>Mis fotos ({userPhotoCount})</strong>
                <span>Sube o arrastra fotos reales de tu muñeca</span>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-pink btn-sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={14} /> {uploading ? "Subiendo..." : "Subir"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFiles(e.target.files);
                }
                e.target.value = "";
              }}
            />
          </div>

          {/* ACTIVE GOAL BANNER */}
          <div className={`detail-goal-card ${inActiveGoal ? "included" : ""}`}>
            <div className="detail-goal-info">
              <Target size={15} />
              <div>
                <strong>{activeGoal.name}</strong>
                <span>
                  {inActiveGoal
                    ? "Forma parte de tu objetivo activo"
                    : "No está en tu objetivo activo"}
                </span>
              </div>
            </div>
            {activeGoal.type === "custom" ? (
              <button
                type="button"
                className={`mini-btn ${inActiveGoal ? "active" : ""}`}
                onClick={() => onToggleCustomGoal(item.id)}
              >
                {inActiveGoal ? "Quitar" : "+ Añadir"}
              </button>
            ) : (
              <button
                type="button"
                className="mini-btn"
                onClick={() => {
                  onClose();
                  onOpenGoalModal();
                }}
              >
                Editar
              </button>
            )}
          </div>

          <div className="status-grid">
            <button
              type="button"
              className={`status-toggle ${owned ? "active-owned" : ""}`}
              onClick={() => onToggleOwned(item.id)}
            >
              <Check size={15} /> La tengo
            </button>
            <button
              type="button"
              className={`status-toggle ${wish ? "active-wish" : ""}`}
              onClick={() => onToggleWish(item.id)}
            >
              <Heart size={15} /> Wishlist
            </button>
            <button
              type="button"
              className={`status-toggle ${fav ? "active-fav" : ""}`}
              onClick={() => onToggleFav(item.id)}
            >
              <Star size={15} /> Favorita
            </button>
            <button
              type="button"
              className={`status-toggle ${comparing ? "active-cmp" : ""}`}
              onClick={() => onToggleCompare(item.id)}
            >
              <ArrowLeftRight size={15} /> Comparar
            </button>
          </div>

          <div className="note-box">
            <label htmlFor="dollNote">
              Notas personales (se guardan en este navegador)
            </label>
            <textarea
              id="dollNote"
              value={note}
              onChange={(e) => onChangeNote(item.id, e.target.value)}
              placeholder="Ej. Comprada en caja, me falta el peine, edición especial..."
            />
          </div>

          <div className="meta-table">
            <div className="meta-row">
              <span className="meta-key">Fotos totales</span>
              <span className="meta-val">
                {item.count}
                {userPhotoCount > 0 ? ` (${userPhotoCount} mías)` : ""}
              </span>
            </div>
            {currentImg?.provider && (
              <div className="meta-row">
                <span className="meta-key">Proveedor imagen</span>
                <span className="meta-val">{currentImg.provider}</span>
              </div>
            )}
            {item.source && (
              <div className="meta-row">
                <span className="meta-key">Fuente(s)</span>
                <span className="meta-val">{item.source}</span>
              </div>
            )}
            {item.folder && (
              <div className="meta-row">
                <span className="meta-key">Carpeta</span>
                <span className="meta-val">{item.folder}</span>
              </div>
            )}
            {currentImg && (
              <div className="meta-row">
                <span className="meta-key">Imagen actual</span>
                <span className="meta-val">{currentImg.name}</span>
              </div>
            )}
          </div>

          <div className="details-links">
            {isAdmin && onAdminEdit && !item.isCustomDoll && (
              <button
                type="button"
                className="btn btn-cyan"
                onClick={() => {
                  onClose();
                  onAdminEdit(item.id);
                }}
              >
                <Pencil size={14} /> Editar / Agrupar / Variantes (Admin)
              </button>
            )}
            {item.folder && (
              <button
                type="button"
                className="btn"
                onClick={() => onCopyFolder(item.folder)}
              >
                <Copy size={14} /> Copiar ruta de carpeta
              </button>
            )}
            {item.url && (
              <a
                className="btn btn-pink"
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={14} /> {getExternalLinkLabel(item.url, item.source)}
              </a>
            )}
            {item.isCustomDoll && (
              <button
                type="button"
                className="btn btn-danger-outline"
                onClick={() => {
                  onDeleteCustomDoll(item.id);
                  onClose();
                }}
              >
                <Trash2 size={14} /> Eliminar muñeca propia
              </button>
            )}
            <div className="doll-nav-row">
              <button
                type="button"
                className="btn btn-ghost"
                title="Muñeca anterior ([)"
                onClick={() => onStepDoll(-1)}
              >
                ← Anterior
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                title="Siguiente muñeca (])"
                onClick={() => onStepDoll(1)}
              >
                Siguiente →
              </button>
            </div>
            <div className="kbd-hint" style={{ textAlign: "center" }}>
              Atajos: <kbd>←</kbd>
              <kbd>→</kbd> foto · <kbd>[</kbd>
              <kbd>]</kbd> muñeca · <kbd>Z</kbd> zoom · <kbd>Esc</kbd> cerrar
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
