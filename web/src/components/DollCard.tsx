"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowLeftRight,
  Camera,
  Check,
  Heart,
  ImageOff,
  Layers,
  Pencil,
  Search,
  Star,
  Target,
} from "lucide-react";
import type { CollectionDefinition, DisplayStatus, DollItem } from "../types";
import { getCharColor, isCollectorItem } from "../utils/catalog";
import { getBrandShortLabel, getCollectionAccentColor } from "../utils/collections";
import { getProviderShortLabel } from "../utils/overrides";
import { formatPoints } from "../utils/shop";

interface DollCardProps {
  item: DollItem;
  showBrand?: boolean;
  collectionsByName?: Map<string, CollectionDefinition>;
  isAdmin?: boolean;
  owned: boolean;
  wish: boolean;
  fav: boolean;
  comparing: boolean;
  inActiveGoal: boolean;
  isCustomGoal: boolean;
  showGoalBadge: boolean;
  userPhotoCount: number;
  note: string;
  shopEnabled?: boolean;
  displayStatus?: DisplayStatus;
  shopPrice?: number;
  onOpen: (id: string) => void;
  onFindImages?: (item: DollItem) => void;
  onAdminEdit?: (id: string) => void;
  onToggleOwned: (id: string) => void;
  onToggleWish: (id: string) => void;
  onToggleFav: (id: string) => void;
  onToggleCompare: (id: string) => void;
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
    fav,
    comparing,
    inActiveGoal,
    isCustomGoal,
    showGoalBadge,
    userPhotoCount,
    note,
    shopEnabled = false,
    displayStatus = "displayed",
    shopPrice,
    onOpen,
    onFindImages,
    onAdminEdit,
    onToggleOwned,
    onToggleWish,
    onToggleFav,
    onToggleCompare,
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

    const metaBadge = item.generation
      ? item.year
        ? `${item.generation} · ${item.year}`
        : item.generation
      : item.year
        ? String(item.year)
        : "";

    return (
      <article
        className={`doll-card ${owned ? "is-owned" : ""} ${
          comparing ? "is-comparing" : ""
        } ${inActiveGoal && showGoalBadge ? "is-in-goal" : ""} ${
          item.hover && !imgFailed ? "has-hover" : ""
        }`}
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
              {metaBadge && <span className="pill pill-year">{metaBadge}</span>}
              {item.isVariantCard && item.variantLabel && (
                <span
                  className="pill pill-variant"
                  title={`Variante: ${item.variantLabel}`}
                >
                  <Layers size={10} /> {item.variantLabel}
                </span>
              )}
              {item.variants && item.variants.length > 1 && (
                <span
                  className="pill pill-variant"
                  title={`${item.variants.length} variantes configuradas`}
                >
                  <Layers size={10} /> {item.variants.length} var.
                </span>
              )}
              {item.isCustomDoll && (
                <span className="pill pill-custom">Mi muñeca</span>
              )}
              {collector && <span className="pill pill-collector">Collector</span>}
              {owned && <span className="pill pill-owned">Mía</span>}
              {shopEnabled && owned && (
                displayStatus === "stored" ? (
                  <span className="pill pill-stored">
                    Guardada{typeof shopPrice === "number" ? ` · ${formatPoints(shopPrice)}` : ""}
                  </span>
                ) : (
                  <span className="pill pill-displayed">Expuesta</span>
                )
              )}
              {inActiveGoal && showGoalBadge && (
                <span className="pill pill-goal">Meta</span>
              )}
              {userPhotoCount > 0 && !item.isCustomDoll && (
                <span
                  className="pill pill-user-photo"
                  title={`${userPhotoCount} fotos subidas por ti`}
                >
                  <Camera size={10} /> {userPhotoCount}
                </span>
              )}
            </div>
            <span className="pill pill-photos">
              {item.count} {item.count === 1 ? "foto" : "fotos"}
            </span>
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
                onClick={() => onToggleCustomGoal(item.id)}
              >
                <Target size={14} />
              </button>
            )}
            <button
              type="button"
              className={`icon-btn ${owned ? "active-owned" : ""}`}
              title="Marcar: La tengo"
              onClick={() => onToggleOwned(item.id)}
            >
              <Check size={14} />
            </button>
            <button
              type="button"
              className={`icon-btn ${wish ? "active-wish" : ""}`}
              title="Añadir a Wishlist"
              onClick={() => onToggleWish(item.id)}
            >
              <Heart size={14} />
            </button>
            <button
              type="button"
              className={`icon-btn ${fav ? "active-fav" : "card-action-secondary"}`}
              title="Favorita"
              onClick={() => onToggleFav(item.id)}
            >
              <Star size={14} />
            </button>
            <button
              type="button"
              className={`icon-btn ${comparing ? "active-cmp" : "card-action-secondary"}`}
              title="Comparar lado a lado"
              onClick={() => onToggleCompare(item.id)}
            >
              <ArrowLeftRight size={14} />
            </button>
            {isAdmin && onAdminEdit && !item.isCustomDoll && (
              <button
                type="button"
                className="icon-btn card-action-secondary"
                title="Editar / Unir / Variantes (Admin)"
                onClick={() => onAdminEdit(item.variantGroupId || item.id)}
              >
                <Pencil size={13} />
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
          {item.providers && item.providers.length > 0 && (
            <div className="card-provider-row">
              {item.providers.slice(0, 2).map((prov) => (
                <span key={prov} className="provider-mini-badge">
                  {getProviderShortLabel(prov)}
                </span>
              ))}
              {item.providers.length > 2 && (
                <span className="provider-mini-badge">
                  +{item.providers.length - 2}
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
