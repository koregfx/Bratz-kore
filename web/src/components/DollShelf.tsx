"use client";

import { DollActions } from "./DollActions";
import { useState, type CSSProperties } from "react";
import { Box, Library, Sun } from "lucide-react";
import type { DollItem } from "@/types";

export type ShelfMode = "shelf" | "3d";

export function ShelfButtons({ mode, onChange }: {
  mode: string;
  onChange: (mode: ShelfMode) => void;
}) {
  return (
    <>
      {(["shelf", "3d"] as const).map((id) => (
        <button key={id} type="button" aria-pressed={mode === id}
          className={mode === id ? "active" : ""} onClick={() => onChange(id)}>
          {id === "3d" ? <><Box size={14} /> 3D</> : <><Library size={14} /> Vitrina</>}
        </button>
      ))}
    </>
  );
}

export function DollShelf({ items, mode, onOpen, owned, wish, onToggleOwned, onToggleWish }: {
  items: DollItem[];
  owned: Record<string, boolean>;
  wish: Record<string, boolean>;
  onToggleOwned: (id: string) => void;
  onToggleWish: (id: string) => void;
  mode: ShelfMode;
  onOpen: (id: string) => void;
}) {
  const [angle, setAngle] = useState(-36);
  const [lit, setLit] = useState(true);
  const spatial = mode === "3d";
  return (
    <div className="showcase" data-lit={lit}>
      <div className="showcase-controls">
        <button type="button" className="btn btn-ghost btn-sm"
          aria-pressed={lit} onClick={() => setLit(!lit)}>
          <Sun size={16} /> Iluminación
        </button>
        {spatial && (
          <label className="shelf-angle">
            Giro al señalar
            <input type="range" min="-62" max="62" value={angle}
              onChange={(event) => setAngle(event.target.valueAsNumber)} />
            <output>{angle}°</output>
          </label>
        )}
      </div>
      <div className="doll-shelf" data-mode={mode}
        style={{ "--turn": spatial ? angle + "deg" : "0deg" } as CSSProperties}>
        {items.map((item) => {
          const name = item.character || item.title;
          const line = [item.line, item.year].filter(Boolean).join(" · ");
          const hue = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
          return (
            <div className="shelf-item" key={item.id}>
              <button type="button" className="shelf-slot" aria-label={item.title}
                title={item.title} onClick={() => onOpen(item.id)}>
                <span className="shelf-box" data-color={hue % 4} aria-hidden="true">
                  {spatial && (
                    <>
                      <span className="box-spine left">✦ <b>{name}</b> ✦</span>
                      <span className="box-spine right">✦ <b>{name}</b> ✦</span>
                      <span className="box-lid" />
                    </>
                  )}
                  <span className="box-front">
                    <span className="box-brand">{item.brand || "Collector"}</span>
                    <span className="box-window">
                      <img src={item.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    </span>
                    <span className="box-name">{name}</span>
                    <span className="box-line">{line || item.title}</span>
                  </span>
                </span>
              </button>
              <DollActions item={item} owned={!!owned[item.id]} wish={!!wish[item.id]}
                onToggleOwned={onToggleOwned} onToggleWish={onToggleWish} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
