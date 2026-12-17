"use client";

import { DollActions } from "./DollActions";
import { type CSSProperties } from "react";
import { Box, Library } from "lucide-react";
import type { DollItem, ShelfPreferences } from "@/types";

function packagingFor(item: DollItem) {
  for (const value of [item.brand, item.collectionId]) {
    const key = value?.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (key === "bratz" || key === "monsterhigh") return key;
  }
  return "classic";
}

function PackageBadge({ design }: { design: ReturnType<typeof packagingFor> }) {
  if (design === "classic") return null;
  return design === "bratz" ? (
    <svg className="package-badge" viewBox="0 0 52 38" fill="#ec176b">
      <path d="M2 16Q12 13 18 7Q22 4 26 10Q31 4 36 8L50 16Q38 35 26 34Q12 34 2 16Z" stroke="white" strokeWidth="2"/>
      <path d="M5 16Q17 15 26 18Q38 15 47 16Q25 30 5 16Z" fill="#730e51"/>
      <path d="M14 18Q26 20 38 18Q26 25 14 18Z" fill="white"/>
      <path d="M15 26Q20 30 26 29" fill="none" stroke="#ffb5df" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  ) : (
    <svg className="package-badge" viewBox="0 0 48 48">
      <path d="M15 37C-3 32 2 6 24 6S51 32 33 37L32 44H16Z" fill="white" stroke="#110e1c" strokeWidth="3"/>
      <g fill="#110e1c">
        <ellipse cx="15" cy="24" rx="6" ry="7"/><ellipse cx="33" cy="24" rx="6" ry="7"/>
        <path d="M24 29L21 34H27ZM20 39H22V44H20ZM26 39H28V44H26Z"/>
      </g>
      <path d="M32 9L25 2L22 14L32 11L41 17L45 4Z" fill="#ff2386" stroke="#190e23" strokeWidth="2"/>
    </svg>
  );
}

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

export function DollShelf({ shelves: { angle, lit }, items, mode, onOpen, owned, wish, onToggleOwned, onToggleWish }: {
  shelves: ShelfPreferences;
  items: DollItem[];
  owned: Record<string, boolean>;
  wish: Record<string, boolean>;
  onToggleOwned: (id: string) => void;
  onToggleWish: (id: string) => void;
  mode: ShelfMode;
  onOpen: (id: string) => void;
}) {
  const spatial = mode === "3d";
  return (
    <div className="showcase" data-lit={lit}>
      <div className="doll-shelf" data-mode={mode}
        style={{ "--turn": spatial ? angle + "deg" : "0deg" } as CSSProperties}>
        {items.map((item) => {
          const name = item.character || item.title;
          const line = [item.line, item.year].filter(Boolean).join(" · ");
          const design = packagingFor(item);
          const hue = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
          return (
            <div className="shelf-item" key={item.id}>
              <button type="button" className="shelf-slot" aria-label={item.title}
                title={item.title} onClick={() => onOpen(item.id)}>
                <span className="shelf-box" data-design={design} data-color={hue % 4} aria-hidden="true">
                  {spatial && (
                    <>
                      <span className="box-spine left">✦ <b>{name}</b> ✦</span>
                      <span className="box-spine right">✦ <b>{name}</b> ✦</span>
                      <span className="box-lid" />
                    </>
                  )}
                  <span className="box-front">
                    <span className="box-brand">{design === "bratz" ? "Bratz" : design === "monsterhigh" ? "Monster High" : item.brand || "Collector"}</span>
                    <span className="box-window">
                      <img src={item.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    </span>
                    <PackageBadge design={design} />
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
