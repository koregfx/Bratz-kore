"use client";

import React from "react";
import { Check, Moon, Sun } from "lucide-react";
import type { ThemeAccent } from "@/types";
import {
  DARK_THEMES,
  LIGHT_THEMES,
  type ThemeDefinition,
} from "@/utils/themes";

interface ThemeSelectorProps {
  value: ThemeAccent;
  compact?: boolean;
  onSelect: (id: ThemeAccent) => void;
}

const THEME_GROUPS: {
  key: string;
  label: string;
  compactLabel: string;
  Icon: typeof Sun;
  themes: ThemeDefinition[];
}[] = [
  {
    key: "light",
    label: "Temas claros",
    compactLabel: "Claros",
    Icon: Sun,
    themes: LIGHT_THEMES,
  },
  {
    key: "dark",
    label: "Temas oscuros",
    compactLabel: "Oscuros",
    Icon: Moon,
    themes: DARK_THEMES,
  },
];

export const ThemeSelector: React.FC<ThemeSelectorProps> = ({
  value,
  compact = false,
  onSelect,
}) => {
  return (
    <div className="theme-groups-stack">
      {THEME_GROUPS.map(({ key, label, compactLabel, Icon, themes }) => (
        <div key={key} className="theme-group">
          <span className="theme-group-label">
            <Icon size={12} /> {compact ? compactLabel : label} ({themes.length})
          </span>
          <div className={`theme-card-grid ${compact ? "is-compact" : ""}`}>
            {themes.map((t) => {
              const active = value === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  title={`${t.name} (${t.fontLabel}) — ${t.tagline}`}
                  className={`theme-preview-card ${active ? "active" : ""}`}
                  style={
                    {
                      "--t-bg": t.bgPage,
                      "--t-card": t.bgCard,
                      "--t-ink": t.ink,
                      "--t-accent": t.accent,
                      "--t-font": t.previewFont,
                      "--t-radius": t.previewRadius,
                      "--t-pill-radius": t.previewPillRadius,
                      "--t-border": t.previewBorder,
                      "--t-shadow": t.previewShadow,
                    } as React.CSSProperties
                  }
                  onClick={() => onSelect(t.id)}
                >
                  <div className="theme-mini-canvas" aria-hidden="true">
                    <div className="theme-mini-header">
                      <span className="theme-mini-dots">
                        <span className="theme-mini-dot is-accent" />
                        <span className="theme-mini-aa">Aa</span>
                      </span>
                      <span className="theme-mini-pill" />
                    </div>
                    <div className="theme-mini-body">
                      <div className="theme-mini-tile">
                        <span className="theme-mini-line" />
                        <span className="theme-mini-line is-short" />
                      </div>
                      <div className="theme-mini-tile">
                        <span className="theme-mini-line is-soft" />
                        <span className="theme-mini-line is-short" />
                      </div>
                    </div>
                  </div>

                  <div className="theme-preview-meta">
                    <div className="theme-preview-name-row">
                      <strong>{compact ? t.shortName : t.name}</strong>
                      {active && (
                        <span className="theme-check-badge">
                          <Check size={10} />
                        </span>
                      )}
                    </div>
                    <span className="theme-style-chip">{t.styleLabel}</span>
                    {!compact && (
                      <span className="theme-preview-tagline">{t.tagline}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};
