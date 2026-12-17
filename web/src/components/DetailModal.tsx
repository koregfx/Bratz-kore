"use client";

import type { MonthlyPurchaseRecord } from "@/types";
import { formatCurrency as purchaseAmount, formatShortPurchaseDate, getPurchaseConditionLabel } from "@/utils/purchases";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  Heart,
  ImageOff,
  ImagePlus,
  Layers,
  Nfc,
  Package,
  Pencil,
  RotateCcw,
  Search,
  ShoppingBag,
  Star,
  Store,
  Target,
  Trash2,
  X,
} from "lucide-react";
import type {
  BackdropMode,
  CollectionGoal,
  DisplayStatus,
  DollItem,
  DollRotationStats,
  WishlistItemMeta,
  WishlistPriority,
} from "../types";
import { getExternalLinkLabel } from "../utils/catalog";
import { triggerLightHaptic } from "../utils/haptics";
import { getProviderShortLabel } from "../utils/overrides";
import {
  computeStorageWaitInfo,
  formatPoints,
  formatShortDateEs,
  formatStorageWaitLabel,
} from "../utils/shop";

interface DetailModalProps {
  item: DollItem | null;
  initialPhotoIndex: number;
  isAdmin?: boolean;
  owned: boolean;
  wish: boolean;
  fav: boolean;
  inActiveGoal: boolean;
  activeGoal: CollectionGoal;
  customCoverPhotoId: string | null;
  defaultBackdrop?: BackdropMode;
  note: string;
  shopEnabled?: boolean;
  displayStatus?: DisplayStatus;
  shopPrice?: number;
  defaultDollPrice?: number;
  pointsBalance?: number;
  rotationStats?: DollRotationStats;
  wishlistMeta?: WishlistItemMeta;
  suspended?: boolean;
  onClose: () => void;
  onOpenDoll?: (dollId: string) => void;
  onAdminEdit?: (dollId: string) => void;
  onOpenImageFinder?: (item: DollItem) => void;
  onStepDoll: (delta: number) => void;
  onToggleOwned: (id: string) => void;
  onToggleWish: (id: string) => void;
  onToggleFav: (id: string) => void;
  onToggleCustomGoal: (id: string) => void;
  onChangeNote: (id: string, note: string) => void;
  onChangeDisplayStatus?: (dollId: string, status: DisplayStatus) => void;
  onChangeShopPrice?: (dollId: string, price: number | null) => void;
  onBuyInShop?: (dollId: string) => void;
  onReturnToStorage?: (dollId: string) => void;
  onUpdateWishlistMeta?: (dollId: string, patch: Partial<WishlistItemMeta>) => void;
  purchases: MonthlyPurchaseRecord[];
  onPurchaseDetails: (doll: DollItem, record?: MonthlyPurchaseRecord) => void;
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
  inActiveGoal,
  activeGoal,
  customCoverPhotoId,
  defaultBackdrop = "white",
  note,
  shopEnabled = false,
  displayStatus = "displayed",
  shopPrice,
  defaultDollPrice = 300,
  pointsBalance = 0,
  rotationStats,
  wishlistMeta,
  suspended = false,
  onClose,
  onOpenDoll,
  onAdminEdit,
  onOpenImageFinder,
  onStepDoll,
  onToggleOwned,
  onToggleWish,
  onToggleFav,
  onToggleCustomGoal,
  onChangeNote,
  onChangeDisplayStatus,
  onChangeShopPrice,
  onBuyInShop,
  onReturnToStorage,
  onUpdateWishlistMeta,
  purchases,
  onPurchaseDetails,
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
  const [editingPhotos, setEditingPhotos] = useState(false);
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
  const [imgLoadError, setImgLoadError] = useState(false);

  useEffect(() => {
    setBackdrop(defaultBackdrop);
  }, [defaultBackdrop]);
  const dragOrigin = useRef({ x: 0, y: 0 });
  const touchSwipeRef = useRef<{ x: number; y: number; moved: boolean } | null>(
    null,
  );
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastTouchEndTimeRef = useRef<number>(0);
  const movedRef = useRef(false);
  const filmstripRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setEditingPhotos(false);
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

  const activeImages = useMemo(() => {
    if (!item) return [];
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
    return displayedImages.length ? displayedImages : item.images;
  }, [item, selectedVariantId, selectedProvider]);

  // Clamp photoIdx when activeImages shrinks (e.g. filter change or photo deletion)
  useEffect(() => {
    if (!item || activeImages.length === 0) return;
    if (photoIdx >= activeImages.length) {
      setPhotoIdx(activeImages.length - 1);
    }
  }, [item, activeImages.length, photoIdx]);

  useEffect(() => {
    if (!item || suspended || editingPhotos) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (!activeImages.length) return;
        setPhotoIdx((i) => (i - 1 + activeImages.length) % activeImages.length);
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (!activeImages.length) return;
        setPhotoIdx((i) => (i + 1) % activeImages.length);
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
  }, [item, suspended, editingPhotos, activeImages.length, onStepDoll]);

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

  const safeIdx = Math.max(
    0,
    Math.min(photoIdx, Math.max(0, activeImages.length - 1)),
  );
  const currentImg = activeImages[safeIdx] || activeImages[0];
  const currentImgSrc = currentImg?.src || "";

  useEffect(() => {
    setImgLoadError(false);
  }, [item?.id, safeIdx, currentImgSrc]);

  if (!item) return null;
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

  if (editingPhotos) {
    return (
      <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Gestionar mis fotos">
        <section style={{ width: "100%", height: "100%", overflowY: "auto", background: "var(--bg, white)", padding: "clamp(16px, 4vw, 56px)" }}>
          <div style={{ maxWidth: 1120, margin: "auto" }}>
            <button type="button" className="btn btn-ghost" onClick={() => setEditingPhotos(false)}>← Volver a la ficha</button>
            <h2>{item.title}</h2>
            <p>Mis fotos ({userPhotoCount})</p>
            <button type="button" className="btn btn-pink" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
              <Camera size={16} /> {uploading ? "Subiendo…" : "Añadir fotos"}
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" multiple hidden onChange={(event) => {
              const files = Array.from(event.target.files || []);
              event.target.value = "";
              void handleFiles(files);
            }} />
            {!userPhotoCount && <p>Añade fotos de tu muñeca para elegir una portada y escribir pies de foto.</p>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 20, marginTop: 24 }}>
              {item.images.map((photo) => {
                const id = photo.userPhotoId;
                if (!photo.isUserPhoto || !id) return null;
                const cover = id === customCoverPhotoId;
                return (
                  <article key={id} style={{ display: "grid", gap: 12, minWidth: 0 }}>
                    <img src={photo.src} alt={photo.caption || item.title} style={{ width: "100%", height: "38vh", objectFit: "contain", borderRadius: 16, background: "#8881" }} />
                    <input className="ctrl" aria-label="Pie de foto" placeholder="Añade un pie de foto" value={photo.caption || ""}
                      onChange={(event) => onUpdateUserPhotoCaption(id, event.target.value)} />
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button type="button" className={cover ? "mini-btn active" : "mini-btn"} onClick={() => onSetCustomCover(item.id, cover ? null : id)}>
                        {cover ? "★ Quitar portada" : "Usar como portada"}
                      </button>
                      <button type="button" className="mini-btn" onClick={() => { if (window.confirm("¿Eliminar esta foto?")) onDeleteUserPhoto(id); }}>Eliminar</button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    );
  }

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
              <button
                type="button"
                className="close-modal mobile-only-close"
                aria-label="Cerrar ficha"
                onClick={onClose}
              >
                <X size={18} />
              </button>
              <span style={{ fontWeight: 700, fontSize: "0.86rem" }}>
                {activeImages.length > 0
                  ? `${safeIdx + 1} / ${activeImages.length}`
                  : "Sin fotos"}
              </span>
              {currentImg?.provider && !isCurrentUserPhoto && (
                <span className="pill pill-provider-viewer">
                  {getProviderShortLabel(currentImg.provider)}
                </span>
              )}
              {currentImg?.variantLabel &&
              item.variants &&
              item.variants.length > 1 ? (
                <span className="pill pill-variant">
                  {currentImg.variantLabel}
                </span>
              ) : (
                item.isVariantCard &&
                item.variantLabel && (
                  <span className="pill pill-variant">
                    {item.variantLabel}
                  </span>
                )
              )}
              {isCurrentUserPhoto && (
                <span className="pill pill-user-photo">
                  <Camera size={11} /> Mi foto
                </span>
              )}
              {resText && <span className="kbd-hint desktop-only-hint">{resText}</span>}
            </div>

            <div className="viewer-controls viewer-desktop-tools">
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
            </div>

            <div className="viewer-controls viewer-mobile-tools">
              {zoom > 1.05 && (
                <button
                  type="button"
                  className="mini-btn active"
                  title="Reiniciar zoom"
                  onClick={resetZoom}
                >
                  {Math.round(zoom * 100)}% ✕
                </button>
              )}
              <button
                type="button"
                className="mini-btn viewer-backdrop-toggle"
                title="Cambiar fondo del visor"
                aria-label={`Cambiar fondo del visor. Actual: ${backdrop === "white" ? "blanco" : backdrop === "dark" ? "oscuro" : "transparente"}`}
                onClick={() => {
                  const order: BackdropMode[] = ["white", "dark", "check"];
                  const nextIdx = (order.indexOf(backdrop) + 1) % order.length;
                  setBackdrop(order[nextIdx]);
                }}
              >
                {backdrop === "white"
                  ? "Fondo: Blanco"
                  : backdrop === "dark"
                    ? "Fondo: Oscuro"
                    : "Fondo: PNG"}
              </button>
              {currentImg && (
                <a
                  className="mini-btn"
                  href={currentImg.src}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Abrir imagen original"
                  style={{ textDecoration: "none" }}
                >
                  <ExternalLink size={13} />
                </a>
              )}
            </div>
          </div>

          {/* VARIANT, SIBLING & PROVIDER SUB-BAR */}
          {((item.variants && item.variants.length > 1) ||
            (item.siblingVariants && item.siblingVariants.length > 1) ||
            imageProviders.length > 1) && (
            <div className="viewer-subbar">
              {item.siblingVariants && item.siblingVariants.length > 1 && (
                <div
                  className="subbar-group"
                  role="navigation"
                  aria-label="Variantes relacionadas"
                >
                  <span className="subbar-label">
                    <Layers size={12} /> Variantes relacionadas:
                  </span>
                  {item.siblingVariants.map((sib) => (
                    <button
                      key={sib.id}
                      type="button"
                      className={`mini-btn ${sib.isCurrent ? "active" : ""}`}
                      onClick={() => {
                        if (!sib.isCurrent) onOpenDoll?.(sib.id);
                      }}
                    >
                      {sib.label}
                      {sib.year ? ` (${sib.year})` : ""}
                    </button>
                  ))}
                </div>
              )}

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
              if (e.touches.length === 2) {
                const dist = Math.hypot(
                  e.touches[0].clientX - e.touches[1].clientX,
                  e.touches[0].clientY - e.touches[1].clientY,
                );
                pinchRef.current = { dist: Math.max(10, dist), startZoom: zoom };
                touchSwipeRef.current = null;
                setDragging(false);
                return;
              }
              if (e.touches.length === 1) {
                pinchRef.current = null;
                touchSwipeRef.current = {
                  x: e.touches[0].clientX,
                  y: e.touches[0].clientY,
                  moved: false,
                };
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchRef.current) {
                const newDist = Math.hypot(
                  e.touches[0].clientX - e.touches[1].clientX,
                  e.touches[0].clientY - e.touches[1].clientY,
                );
                const ratio = newDist / pinchRef.current.dist;
                const nextZoom = Math.max(
                  1,
                  Math.min(4.5, +(pinchRef.current.startZoom * ratio).toFixed(2)),
                );
                setZoom(nextZoom);
                if (nextZoom <= 1.02) {
                  setPan({ x: 0, y: 0 });
                }
                return;
              }
              if (e.touches.length === 1 && touchSwipeRef.current) {
                const dx = e.touches[0].clientX - touchSwipeRef.current.x;
                const dy = e.touches[0].clientY - touchSwipeRef.current.y;
                if (Math.hypot(dx, dy) > 10) {
                  touchSwipeRef.current.moved = true;
                }
              }
            }}
            onTouchEnd={(e) => {
              lastTouchEndTimeRef.current = Date.now();
              if (pinchRef.current) {
                if (e.touches.length < 2) {
                  pinchRef.current = null;
                  if (zoom <= 1.04) {
                    resetZoom();
                  }
                }
                return;
              }
              if (!touchSwipeRef.current || !e.changedTouches.length) {
                touchSwipeRef.current = null;
                return;
              }
              const endTouch = e.changedTouches[0];
              const dx = endTouch.clientX - touchSwipeRef.current.x;
              const dy = endTouch.clientY - touchSwipeRef.current.y;
              const wasTap = !touchSwipeRef.current.moved && Math.hypot(dx, dy) < 20;
              touchSwipeRef.current = null;

              if (
                zoom <= 1.05 &&
                Math.abs(dx) > 45 &&
                Math.abs(dx) > Math.abs(dy) * 1.25 &&
                activeImages.length > 1
              ) {
                triggerLightHaptic(5);
                selectPhoto(dx < 0 ? photoIdx + 1 : photoIdx - 1);
                lastTapRef.current = null;
                return;
              }

              if (wasTap && (e.target as HTMLElement).tagName === "IMG") {
                const now = Date.now();
                const prev = lastTapRef.current;
                if (
                  prev &&
                  now - prev.time < 280 &&
                  Math.hypot(endTouch.clientX - prev.x, endTouch.clientY - prev.y) < 32
                ) {
                  lastTapRef.current = null;
                  if (zoom <= 1.05) {
                    setZoom(2.2);
                  } else {
                    resetZoom();
                  }
                } else {
                  lastTapRef.current = {
                    time: now,
                    x: endTouch.clientX,
                    y: endTouch.clientY,
                  };
                }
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
              if (
                zoom <= 1.01 ||
                pinchRef.current ||
                (e.target as HTMLElement).tagName !== "IMG"
              ) {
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
              if (!dragging || pinchRef.current) return;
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
            {currentImg && !imgLoadError ? (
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
                onError={() => setImgLoadError(true)}
                onClick={() => {
                  if (Date.now() - lastTouchEndTimeRef.current < 450) {
                    return;
                  }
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
            ) : (
              <div className="stage-empty">
                <ImageOff size={34} />
                <strong>
                  {imgLoadError
                    ? "No se pudo cargar esta imagen"
                    : "Esta muñeca aún no tiene fotos"}
                </strong>
                <span>
                  Busca imágenes en Google, redes sociales o wikis, o sube una
                  foto propia.
                </span>
                <div className="stage-empty-actions">
                  {onOpenImageFinder && (
                    <button
                      type="button"
                      className="btn btn-pink btn-sm"
                      onClick={() => onOpenImageFinder(item)}
                    >
                      <Search size={14} /> Buscar imágenes en Google y redes
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus size={14} /> Subir foto
                  </button>
                </div>
              </div>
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
            {onOpenImageFinder && (
              <button
                type="button"
                className="filmstrip-add"
                title="Buscar fotos en Google, redes sociales o wikis"
                onClick={() => onOpenImageFinder(item)}
              >
                <Search size={20} />
                <span>Buscar</span>
              </button>
            )}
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
                {item.releaseDate ? "Publicación: " + item.releaseDate.split("-").reverse().join("/") : "Año: " + item.year}
              </span>
            )}
            <span className="tag-link" style={{ cursor: "default" }}>
              {item.type}
            </span>
            {item.isVariantCard && item.variantLabel && (
              <span className="pill pill-variant">
                Variante: {item.variantLabel}
              </span>
            )}
            {item.badges.map((b) => (
              <span key={b} className="pill pill-collector">
                {b}
              </span>
            ))}
          </div>

          <div className="status-grid">
            <button
              type="button"
              className={`status-toggle ${owned ? "active-owned" : ""}`}
              aria-pressed={owned}
              onClick={() => onToggleOwned(item.id)}
            >
              <Check size={15} /> La tengo
            </button>
            <button
              type="button"
              className={`status-toggle ${wish ? "active-wish" : ""}`}
              aria-pressed={wish}
              onClick={() => onToggleWish(item.id)}
            >
              <Heart size={15} /> Wishlist
            </button>
            <button
              type="button"
              className={`status-toggle ${fav ? "active-fav" : ""}`}
              aria-pressed={fav}
              onClick={() => onToggleFav(item.id)}
            >
              <Star size={15} /> Favorita
            </button>
          </div>

          {owned && (
            <section className="purchase-details" style={{ display: "grid", gap: 10 }}>
              <strong><ShoppingBag size={14} /> Datos de compra</strong>
              {purchases.filter((record) => record.dollId === item.id).map((record) => (
                <div key={record.id}>
                  <strong>{purchaseAmount(record.price, record.currency)}</strong>
                  {" · "}{formatShortPurchaseDate(record.purchaseDate)}
                  <div>{[record.store, record.condition && getPurchaseConditionLabel(record.condition)].filter(Boolean).join(" · ")}</div>
                  {record.note && <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{record.note}</p>}
                  <button type="button" className="mini-btn" onClick={() => {
                    onClose();
                    onPurchaseDetails(item, record);
                  }}>Editar datos</button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost" onClick={() => {
                onClose();
                onPurchaseDetails(item);
              }}>
                {purchases.some((record) => record.dollId === item.id) ? "Añadir otra compra" : "Añadir datos de compra"}
              </button>
            </section>
          )}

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
                <span>Añade fotos de tu muñeca o busca imágenes online.</span>
              </div>
            </div>
            <div className="detail-upload-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingPhotos(true)}>
                Gestionar mis fotos
              </button>
              {onOpenImageFinder && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm detail-find-images"
                  onClick={() => onOpenImageFinder(item)}
                >
                  <Search size={14} /> Buscar imágenes
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm mobile-camera-btn"
                disabled={uploading}
                onClick={() => cameraInputRef.current?.click()}
              >
                <Camera size={14} /> Cámara
              </button>
              <button
                type="button"
                className="btn btn-pink btn-sm detail-upload-primary"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={14} /> {uploading ? "Subiendo..." : "Subir fotos"}
              </button>
            </div>
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFiles(e.target.files);
                }
                e.target.value = "";
              }}
            />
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

          {shopEnabled && owned && (
            <div className="detail-shop-card">
              <div className="detail-shop-head">
                <span>
                  <Store size={14} /> Mi Tienda Propia
                </span>
                <div className="segmented">
                  <button
                    type="button"
                    title="Cambio manual silencioso (no registra fecha de rotación)"
                    className={displayStatus === "displayed" ? "active" : ""}
                    onClick={() => onChangeDisplayStatus?.(item.id, "displayed")}
                  >
                    <Eye size={12} /> Expuesta
                  </button>
                  <button
                    type="button"
                    title="Cambio manual silencioso (no registra fecha de rotación)"
                    className={displayStatus === "stored" ? "active" : ""}
                    onClick={() => onChangeDisplayStatus?.(item.id, "stored")}
                  >
                    <Package size={12} /> Guardada
                  </button>
                </div>
              </div>

              <div className="detail-shop-price-row">
                <label htmlFor="detailShopPrice">Precio en tienda</label>
                <div className="detail-shop-price-input">
                  <input
                    id="detailShopPrice"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1000000}
                    value={typeof shopPrice === "number" ? shopPrice : ""}
                    placeholder={String(defaultDollPrice)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") {
                        onChangeShopPrice?.(item.id, null);
                      } else {
                        onChangeShopPrice?.(
                          item.id,
                          Math.max(0, Math.min(1_000_000, Math.round(Number(raw) || 0))),
                        );
                      }
                    }}
                  />
                  <span>pts</span>
                </div>
              </div>

              {(() => {
                const waitInfo = computeStorageWaitInfo(
                  item.id,
                  rotationStats ? { [item.id]: rotationStats } : {},
                );
                return (
                  <div className="detail-rotation-meta">
                    {displayStatus === "stored" && (
                      <span
                        className={`shop-wait-badge ${
                          waitInfo.referenceSource === "never"
                            ? "is-never"
                            : "is-waiting"
                        }`}
                      >
                        <Clock size={10} /> {formatStorageWaitLabel(waitInfo)}
                      </span>
                    )}
                    <span>
                      Última compra:{" "}
                      {waitInfo.lastPurchasedAt
                        ? `${formatShortDateEs(waitInfo.lastPurchasedAt)} (${waitInfo.purchaseCount}×)`
                        : "Sin compras registradas"}
                    </span>
                    <span>
                      Última devolución:{" "}
                      {waitInfo.lastReturnedAt
                        ? `${formatShortDateEs(waitInfo.lastReturnedAt)} (${waitInfo.returnCount}×)`
                        : "Sin devoluciones registradas"}
                    </span>
                  </div>
                );
              })()}

              {displayStatus === "stored" ? (() => {
                const effectivePrice =
                  typeof shopPrice === "number" ? shopPrice : defaultDollPrice;
                const canAfford = pointsBalance >= effectivePrice;
                return (
                  <button
                    type="button"
                    className={`btn ${canAfford ? "btn-pink" : "btn-ghost"} btn-sm`}
                    style={{ width: "100%", justifyContent: "center" }}
                    disabled={!canAfford}
                    onClick={() => onBuyInShop?.(item.id)}
                  >
                    <Nfc size={14} />{" "}
                    {canAfford
                      ? `Comprar con tarjeta RFID · ${formatPoints(effectivePrice)}`
                      : `Te faltan ${formatPoints(effectivePrice - pointsBalance)}`}
                  </button>
                );
              })() : onReturnToStorage ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ width: "100%", justifyContent: "center" }}
                  onClick={() => onReturnToStorage(item.id)}
                >
                  <RotateCcw size={14} /> Devolver al almacén (registrar fecha)
                </button>
              ) : null}
            </div>
          )}

          {wish && (
            <div className="detail-wish-card">
              <div className="detail-shop-head">
                <span>
                  <Heart size={14} /> En tu Wishlist visual
                  {wishlistMeta?.addedAt && ` desde el ${new Date(wishlistMeta.addedAt).toLocaleDateString("es-ES")}`}
                </span>
                <div className="wl-inline-prio">
                  {(
                    [
                      ["grail", "Grial"],
                      ["high", "Alta"],
                      ["medium", "Media"],
                      ["low", "Baja"],
                    ] as [WishlistPriority, string][]
                  ).map(([prioId, prioLabel]) => (
                    <button
                      key={prioId}
                      type="button"
                      className={`mini-btn ${
                        (wishlistMeta?.priority || "medium") === prioId
                          ? "active"
                          : ""
                      }`}
                      onClick={() =>
                        onUpdateWishlistMeta?.(item.id, { priority: prioId })
                      }
                    >
                      {prioId === "grail" && <Crown size={11} />}
                      {prioLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="wl-inline-inputs">
                <label>
                  <span>Precio objetivo (€)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={
                      typeof wishlistMeta?.targetPrice === "number"
                        ? wishlistMeta.targetPrice
                        : ""
                    }
                    placeholder="Ej. 45"
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") {
                        onUpdateWishlistMeta?.(item.id, { targetPrice: null });
                      } else {
                        const parsed = Math.max(
                          0,
                          Math.round(Number(raw) * 100) / 100,
                        );
                        if (Number.isFinite(parsed)) {
                          onUpdateWishlistMeta?.(item.id, {
                            targetPrice: parsed,
                          });
                        }
                      }
                    }}
                  />
                </label>
                <label>
                  <span>Enlace de compra / anuncio</span>
                  <input
                    type="url"
                    value={wishlistMeta?.link || ""}
                    placeholder="https://..."
                    onChange={(e) =>
                      onUpdateWishlistMeta?.(item.id, { link: e.target.value })
                    }
                  />
                </label>
              </div>
            </div>
          )}

          <div className="note-box">
            <label htmlFor="dollNote">
              Notas personales
            </label>
            <textarea
              id="dollNote"
              value={note}
              onChange={(e) => onChangeNote(item.id, e.target.value)}
              placeholder="Ej. Comprada en caja, me falta el peine, edición especial..."
            />
          </div>

          <details className="detail-tech-disclosure">
            <summary>
              Detalles técnicos del archivo ({item.count}{" "}
              {item.count === 1 ? "foto" : "fotos"})
            </summary>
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
              {item.attributes &&
                Object.entries(item.attributes).map(([attrKey, attrVal]) => (
                  <div key={attrKey} className="meta-row">
                    <span className="meta-key">{attrKey}</span>
                    <span className="meta-val">{attrVal}</span>
                  </div>
                ))}
            </div>
          </details>

          <div className="details-links">
            {isAdmin && onAdminEdit && !item.isCustomDoll && (
              <button
                type="button"
                className="btn btn-cyan"
                onClick={() => {
                  onClose();
                  onAdminEdit(item.variantGroupId || item.id);
                }}
              >
                <Pencil size={14} /> Administrar ficha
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
                className="btn btn-ghost detail-source-link"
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
            <div className="doll-nav-row detail-mobile-sticky-nav">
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
            <div className="kbd-hint desktop-only-hint" style={{ textAlign: "center" }}>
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
