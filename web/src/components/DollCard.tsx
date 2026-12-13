"use client";

import React, { useEffect, useState } from "react";
import {
  Camera,
  Check,
  Heart,
  ImageOff,
  MoreHorizontal,
  Pencil,
  Search,
  Star,
  Target,
} from "lucide-react";
import type { CollectionDefinition, DisplayStatus, DollItem } from "../types";
import { getCharColor, isCollectorItem } from "../utils/catalog";
import { getBrandShortLabel, getCollectionAccentColor } from "../utils/collections";

interface DollCardProps {
  item: DollItem;
  showBrand?: boolean;
  collectionsByName?: Map<string, CollectionDefinition>;
  isAdmin?: boolean;
  owned: boolean;
  wish: boolean;
  fav?: boolean;
  inActiveGoal: boolean;
  isCustomGoal: boolean;
  showGoalBadge: boolean;
  userPhotoCount: number;
  note: string;
  shopEnabled?: boolean;
  displayStatus?: DisplayStatus;
  onOpen: (id: string) => void;
  onFindImages?: (item: DollItem) => void;
  onAdminEdit?: (id: string) => void;
  onAdminContextMenu?: (item: DollItem, x: number, y: number) => void;
  onToggleOwned: (id: string) => void;
  onToggleWish: (id: string) => void;
  onToggleCustomGoal: (id: string) => void;
}

export const DollCard: React.FC<DollCardProps> = React.memo(
  ({
    item,
    showBrand = false,
    collectionsByName,
    isAdmin = false,
    owned,
    wish,
    fav = false,
    inActiveGoal,
    isCustomGoal,
    showGoalBadge,
    userPhotoCount,
    note,
    shopEnabled = false,
    displayStatus = "displayed",
    onOpen,
    onFindImages,
    onAdminEdit,
    onAdminContextMenu,
    onToggleOwned,
    onToggleWish,
    onToggleCustomGoal,
  }) => {
    const collector = isCollectorItem(item, collectionsByName);
    const charColor = getCharColor(item.character);
    const [coverSrc, setCoverSrc] = useState(item.cover);
    const [imgFailed, setImgFailed] = useState(false);

    useEffect(() => {
      setCoverSrc(item.cover);
      setImgFailed(false);
    }, [item.cover]);

    const handleCoverError = () => {
      const fallback = item.images[0]?.src;
      if (fallback && coverSrc !== fallback) {
        setCoverSrc(fallback);
      } else {
        setImgFailed(true);
      }
    };

    const subMetaParts: string[] = [];
    if (item.year) subMetaParts.push(String(item.year));
    if (collector) subMetaParts.push("Collector");
    if (item.isVariantCard && item.variantLabel) {
      subMetaParts.push(item.variantLabel);
    } else if (item.variants && item.variants.length > 1) {
      subMetaParts.push(`${item.variants.length} var.`);
    }

    return (
      <article
        className={`doll-card ${owned ? "is-owned" : ""} ${
          inActiveGoal && showGoalBadge ? "is-in-goal" : ""
        } ${item.hover && !imgFailed ? "has-hover" : ""}`}
        onContextMenu={(event) => {
          if (!isAdmin || !onAdminContextMenu || item.isCustomDoll) return;
          event.preventDefault(); event.stopPropagation();
          const bounds = event.currentTarget.getBoundingClientRect();
          onAdminContextMenu(item, event.clientX || bounds.left + 16, event.clientY || bounds.top + 16);
        }}
        onClick={() => onOpen(item.id)}
      >
        <div className="card-media">
          <div className="media-top-badges">
            <div className="badge-cluster">
              {showBrand && item.brand && (
                <span
                  className="pill pill-brand"
                  style={
                    {
                      "--brand-color": getCollectionAccentColor(
                        item.brand,
                        collectionsByName,
                      ),
                    } as React.CSSProperties
                  }
                >
                  {getBrandShortLabel(item.brand, collectionsByName)}
                </span>
              )}
              {owned && shopEnabled && displayStatus === "stored" ? (
                <span className="pill pill-stored">En almacén</span>
              ) : owned ? (
                <span className="pill pill-owned">Mía</span>
              ) : item.isCustomDoll ? (
                <span className="pill pill-custom">Propia</span>
              ) : inActiveGoal && showGoalBadge ? (
                <span className="pill pill-goal">Meta</span>
              ) : null}
            </div>
            {item.count > 1 && (
              <span className="pill pill-photos">{item.count} fotos</span>
            )}
          </div>

          {imgFailed || !coverSrc ? (
            <div className="img-fallback">
              <ImageOff size={26} />
              <span>Sin vista previa</span>
              {onFindImages && (
                <button
                  type="button"
                  className="mini-btn img-fallback-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFindImages(item);
                  }}
                >
                  <Search size={12} /> Buscar foto
                </button>
              )}
            </div>
          ) : (
            <img
              className="primary-img"
              src={coverSrc}
              alt={item.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={handleCoverError}
            />
          )}
          {item.hover && !imgFailed && (
            <img
              className="hover-img"
              src={item.hover}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              aria-hidden="true"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          )}

          <div
            className="card-quick-actions"
            onClick={(e) => e.stopPropagation()}
          >
            {isCustomGoal && (
              <button
                type="button"
                className={`icon-btn ${inActiveGoal ? "active-goal" : ""}`}
                title={
                  inActiveGoal
                    ? "Quitar de mi objetivo actual"
                    : "Añadir a mi objetivo actual"
                }
                aria-label={
                  inActiveGoal
                    ? "Quitar de mi objetivo actual"
                    : "Añadir a mi objetivo actual"
                }
                onClick={() => onToggleCustomGoal(item.id)}
              >
                <Target size={14} />
              </button>
            )}
            <button
              type="button"
              className={`icon-btn ${owned ? "active-owned" : ""}`}
              title="Ya la tengo (añadir a Mi Colección)"
              aria-label="Ya la tengo (añadir a Mi Colección)"
              onClick={() => onToggleOwned(item.id)}
            >
              <Check size={14} />
            </button>
            <button
              type="button"
              className={`icon-btn ${wish ? "active-wish" : ""}`}
              title="La quiero (añadir a Wishlist)"
              aria-label="La quiero (añadir a Wishlist)"
              onClick={() => onToggleWish(item.id)}
            >
              <Heart size={14} />
            </button>
            {isAdmin && onAdminEdit && !item.isCustomDoll && (
              <button
                type="button"
                className="icon-btn card-action-secondary"
                title="Acciones de administrador"
                aria-label={`Acciones de administrador para ${item.title}`}
                aria-haspopup="menu"
                onClick={(event) => {
                  if (onAdminContextMenu) {
                    const bounds = event.currentTarget.getBoundingClientRect();
                    onAdminContextMenu(item, bounds.left, bounds.bottom + 4);
                  } else onAdminEdit(item.variantGroupId || item.id);
                }}
              >
                {onAdminContextMenu ? <MoreHorizontal size={15} /> : <Pencil size={13} />}
              </button>
            )}
          </div>
        </div>

        <div className="card-body">
          <div className="card-meta-row">
            <span
              className="char-tag"
              style={{ "--char-color": charColor } as React.CSSProperties}
            >
              {item.character}
            </span>
            <span className="line-tag" title={item.line}>
              {item.line}
            </span>
          </div>
          <h3 className="card-title" title={item.title}>
            {item.title}
          </h3>
          {(subMetaParts.length > 0 || fav || userPhotoCount > 0) && (
            <div className="card-sub-meta">
              {fav && (
                <span className="card-sub-fav" title="Marcada como favorita">
                  <Star size={11} fill="currentColor" /> Favorita
                </span>
              )}
              {subMetaParts.length > 0 && (
                <span>{subMetaParts.join(" · ")}</span>
              )}
              {userPhotoCount > 0 && !item.isCustomDoll && (
                <span className="card-sub-photos" title={`${userPhotoCount} fotos subidas por ti`}>
                  <Camera size={11} /> {userPhotoCount}
                </span>
              )}
            </div>
          )}
          {note && (
            <div className="card-note-preview" title={note}>
              {note}
            </div>
          )}
        </div>
      </article>
    );
  },
);

DollCard.displayName = "DollCard";
