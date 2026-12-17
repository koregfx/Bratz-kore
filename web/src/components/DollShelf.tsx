"use client";

import { useState, type CSSProperties } from "react";
import { Box, Library } from "lucide-react";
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
          {id === "3d" ? <><Box size={14} /> 3D</> : <><Library size={14} /> Estantería</>}
        </button>
      ))}
    </>
  );
}

export function DollShelf({ items, mode, onOpen }: {
  items: DollItem[];
  mode: ShelfMode;
  onOpen: (id: string) => void;
}) {
  const [angle, setAngle] = useState(-24);
  return (
    <div>
      {mode === "3d" && (
        <label className="shelf-angle">
          Giro de las cajas
          <input type="range" min="-55" max="55" value={angle}
            onChange={(event) => setAngle(event.target.valueAsNumber)} />
          <output>{angle}°</output>
        </label>
      )}
      <div className="doll-shelf" data-mode={mode}
        style={{ "--turn": angle + "deg" } as CSSProperties}>
        {items.map((item) => (
          <button type="button" key={item.id} className="shelf-slot"
            title={item.title} onClick={() => onOpen(item.id)}>
            <span className="shelf-box">
              <img src={item.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
              <span className="shelf-label">{item.title}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
