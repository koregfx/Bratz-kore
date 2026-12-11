"use client";

import React from "react";
import { Wifi } from "lucide-react";
import type { LinkedRfidCard, RfidCardStyle } from "@/types";
import { formatPoints, maskRfidUid } from "@/utils/shop";

interface RfidCardVisualProps {
  styleVariant?: RfidCardStyle;
  label?: string;
  holderName?: string;
  linkedCard?: LinkedRfidCard | null;
  pointsBalance?: number;
  shopName?: string;
  interactive?: boolean;
  holdingProgress?: number;
  lifted?: boolean;
  dragOffsetY?: number;
  hintText?: string;
  onPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerCancel?: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export const RfidCardVisual: React.FC<RfidCardVisualProps> = ({
  styleVariant,
  label,
  holderName,
  linkedCard,
  pointsBalance,
  shopName,
  interactive = false,
  holdingProgress = 0,
  lifted = false,
  dragOffsetY = 0,
  hintText,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}) => {
  const variant = styleVariant || linkedCard?.style || "obsidian";
  const cardLabel = label || linkedCard?.label || "Collector Pass RFID";
  const uidText = linkedCard?.uid
    ? `RFID ${maskRfidUid(linkedCard.uid)}`
    : "CONTACTLESS PASS";

  const clampedDrag = Math.max(-96, Math.min(20, dragOffsetY));
  const liftScale = lifted || holdingProgress > 0 ? 1.02 + holdingProgress * 0.03 : 1;

  return (
    <div
      className={`rfid-card-visual rfid-style-${variant} ${
        interactive ? "is-interactive" : ""
      } ${lifted || holdingProgress > 0 ? "is-lifting" : ""}`}
      style={
        interactive
          ? {
              transform: `translateY(${clampedDrag}px) scale(${liftScale})`,
              touchAction: "none",
            }
          : undefined
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `Acercar tarjeta ${cardLabel} al datáfono` : undefined}
    >
      <div className="rfid-card-sheen" aria-hidden="true" />
      {holdingProgress > 0 && (
        <div
          className="rfid-card-hold-bar"
          style={{ width: `${Math.round(holdingProgress * 100)}%` }}
          aria-hidden="true"
        />
      )}

      <div className="rfid-card-top">
        <div className="rfid-card-brand-group">
          <span className="rfid-card-brand">
            {shopName || "Collector Archive"}
          </span>
          <span className="rfid-card-name">{cardLabel}</span>
        </div>
        <span className="rfid-waves-badge" title="Contactless NFC / RFID">
          <Wifi size={18} style={{ transform: "rotate(90deg)" }} />
        </span>
      </div>

      <div className="rfid-card-mid">
        <svg
          className="rfid-emv-chip"
          viewBox="0 0 46 34"
          width="42"
          height="31"
          aria-hidden="true"
        >
          <rect
            x="1"
            y="1"
            width="44"
            height="32"
            rx="5"
            fill="url(#chipGrad)"
            stroke="rgba(255,255,255,0.35)"
            strokeWidth="1"
          />
          <defs>
            <linearGradient id="chipGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f3dfb6" />
              <stop offset="50%" stopColor="#d4af64" />
              <stop offset="100%" stopColor="#a77d2d" />
            </linearGradient>
          </defs>
          <path
            d="M15 1v32M31 1v32M1 12h14M1 22h14M31 12h14M31 22h14M15 17h16"
            stroke="rgba(40,28,10,0.45)"
            strokeWidth="1.2"
            fill="none"
          />
        </svg>

        {typeof pointsBalance === "number" && (
          <span className="rfid-card-balance">{formatPoints(pointsBalance)}</span>
        )}
      </div>

      <div className="rfid-card-bottom">
        <div>
          <span className="rfid-card-meta-label">TITULAR</span>
          <strong className="rfid-card-holder">
            {(holderName || "COLECCIONISTA").toUpperCase()}
          </strong>
        </div>
        <div style={{ textAlign: "right" }}>
          <span className="rfid-card-meta-label">CREDENCIAL</span>
          <span className="rfid-card-uid">{uidText}</span>
        </div>
      </div>

      {hintText && <div className="rfid-card-hint">{hintText}</div>}
    </div>
  );
};
