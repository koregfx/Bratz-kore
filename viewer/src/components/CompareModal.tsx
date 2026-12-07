import React from "react";
import { ArrowLeftRight, X } from "lucide-react";
import type { DollItem } from "../types";
import { formatReleaseDate, getCharColor } from "../utils/catalog";

interface CompareModalProps {
  open: boolean;
  items: DollItem[];
  photoIndices: Record<string, number>;
  onClose: () => void;
  onRemove: (id: string) => void;
  onStepPhoto: (id: string, delta: number) => void;
  onOpenDoll: (id: string, photoIdx: number) => void;
}

export const CompareModal: React.FC<CompareModalProps> = ({
  open,
  items,
  photoIndices,
  onClose,
  onRemove,
  onStepPhoto,
  onOpenDoll,
}) => {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Comparador de muñecas"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="compare-shell">
        <div className="compare-head">
          <strong style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "1.08rem" }}>
            <ArrowLeftRight size={18} /> Comparador lado a lado
          </strong>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar comparador"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="compare-grid">
          {items.map((item) => {
            const pIdx = photoIndices[item.id] || 0;
            const img = item.images[pIdx] || item.images[0];
            return (
              <div key={item.id} className="compare-col">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 8,
                  }}
                >
                  <div>
                    <span
                      className="char-tag"
                      style={
                        {
                          "--char-color": getCharColor(item.character),
                        } as React.CSSProperties
                      }
                    >
                      {item.character}
                    </span>
                    <h4 style={{ margin: "6px 0 2px", fontSize: "0.95rem" }}>
                      {item.title}
                    </h4>
                    <div className="kbd-hint">
                      {item.line}
                      {formatReleaseDate(item.releaseDate, item.year)
                        ? ` · ${formatReleaseDate(item.releaseDate, item.year)}`
                        : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="mini-btn"
                    title="Quitar"
                    onClick={() => onRemove(item.id)}
                  >
                    ×
                  </button>
                </div>

                <div className="compare-stage">
                  <img
                    src={img.src}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                  />
                </div>

                <div className="compare-pager">
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => onStepPhoto(item.id, -1)}
                  >
                    ‹ Foto
                  </button>
                  <span>
                    {pIdx + 1} / {item.images.length}
                  </span>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => onStepPhoto(item.id, 1)}
                  >
                    Foto ›
                  </button>
                </div>

                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => {
                    onClose();
                    onOpenDoll(item.id, pIdx);
                  }}
                >
                  Abrir visor grande
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
