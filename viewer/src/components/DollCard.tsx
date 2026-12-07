import React, { useEffect, useState } from "react";
import { ArrowLeftRight, Camera, Check, Heart, ImageOff, Star, Target } from "lucide-react";
import type { DollItem } from "../types";
import {
  formatReleaseDate,
  formatReleaseDateShort,
  getBrandColor,
  getCharColor,
  isCollectorItem,
} from "../utils/catalog";

interface DollCardProps {
  item: DollItem;
  showBrand?: boolean;
  owned: boolean;
  wish: boolean;
  fav: boolean;
  comparing: boolean;
  inActiveGoal: boolean;
  isCustomGoal: boolean;
  showGoalBadge: boolean;
  userPhotoCount: number;
  note: string;
  onOpen: (id: string) => void;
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
    owned,
    wish,
    fav,
    comparing,
    inActiveGoal,
    isCustomGoal,
    showGoalBadge,
    userPhotoCount,
    note,
    onOpen,
    onToggleOwned,
    onToggleWish,
    onToggleFav,
    onToggleCompare,
    onToggleCustomGoal,
  }) => {
    const collector = isCollectorItem(item);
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

    const shortDate = formatReleaseDateShort(item.releaseDate, item.year);
    const fullDate = formatReleaseDate(item.releaseDate, item.year);
    const metaBadge = item.generation
      ? shortDate
        ? `${item.generation} · ${shortDate}`
        : item.generation
      : shortDate;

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
                      "--brand-color": getBrandColor(item.brand),
                    } as React.CSSProperties
                  }
                >
                  {item.brand === "Monster High" ? "MH" : item.brand}
                </span>
              )}
              {metaBadge && (
                <span
                  className="pill pill-year"
                  title={fullDate ? `Publicación: ${fullDate}` : undefined}
                >
                  {metaBadge}
                </span>
              )}
              {item.isCustomDoll && (
                <span className="pill pill-custom">Mi muñeca</span>
              )}
              {collector && <span className="pill pill-collector">Collector</span>}
              {owned && <span className="pill pill-owned">Mía</span>}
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
              className={`icon-btn ${fav ? "active-fav" : ""}`}
              title="Favorita"
              onClick={() => onToggleFav(item.id)}
            >
              <Star size={14} />
            </button>
            <button
              type="button"
              className={`icon-btn ${comparing ? "active-cmp" : ""}`}
              title="Comparar lado a lado"
              onClick={() => onToggleCompare(item.id)}
            >
              <ArrowLeftRight size={14} />
            </button>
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
