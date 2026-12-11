import type { ThemeAccent } from "../types";

export type ThemeMode = "light" | "dark";

export interface ThemeDefinition {
  id: ThemeAccent;
  name: string;
  shortName: string;
  tagline: string;
  mode: ThemeMode;
  bgPage: string;
  bgSurface: string;
  bgCard: string;
  ink: string;
  accent: string;
  accentSoft: string;
}

export const DEFAULT_THEME_ID: ThemeAccent = "crimson";

export const APP_THEMES: ThemeDefinition[] = [
  {
    id: "crimson",
    name: "Carmesí Editorial",
    shortName: "Carmesí",
    tagline: "Crema cálido y carmesí clásico",
    mode: "light",
    bgPage: "#f6f3ee",
    bgSurface: "#fbf9f5",
    bgCard: "#ffffff",
    ink: "#181513",
    accent: "#b81d5b",
    accentSoft: "#f7e6ed",
  },
  {
    id: "y2k-pink",
    name: "Bratz Y2K",
    shortName: "Bratz Y2K",
    tagline: "Rosa gloss perlado y bordes suaves",
    mode: "light",
    bgPage: "#fdf2f8",
    bgSurface: "#fff7fb",
    bgCard: "#ffffff",
    ink: "#2a1220",
    accent: "#e11d74",
    accentSoft: "#fce7f3",
  },
  {
    id: "violet",
    name: "Lavanda Pastel",
    shortName: "Lavanda",
    tagline: "Bruma lila suave y acento iris",
    mode: "light",
    bgPage: "#f4f1fc",
    bgSurface: "#faf8ff",
    bgCard: "#ffffff",
    ink: "#1e1633",
    accent: "#7c3aed",
    accentSoft: "#ede9fe",
  },
  {
    id: "teal",
    name: "Turquesa Estudio",
    shortName: "Turquesa",
    tagline: "Porcelana aguamarina y contraste marino",
    mode: "light",
    bgPage: "#eef6f8",
    bgSurface: "#f7fbfc",
    bgCard: "#ffffff",
    ink: "#10232b",
    accent: "#0f6f8a",
    accentSoft: "#e0f2f7",
  },
  {
    id: "matcha",
    name: "Botánica Matcha",
    shortName: "Matcha",
    tagline: "Lino salvia y verde bosque",
    mode: "light",
    bgPage: "#f0f4ee",
    bgSurface: "#f8faf6",
    bgCard: "#ffffff",
    ink: "#15221a",
    accent: "#2f6f4e",
    accentSoft: "#e6f2eb",
  },
  {
    id: "amber",
    name: "Ámbar Vintage",
    shortName: "Ámbar",
    tagline: "Papel antiguo miel y sepia cálido",
    mode: "light",
    bgPage: "#f7f1e3",
    bgSurface: "#fdfaf2",
    bgCard: "#ffffff",
    ink: "#23180c",
    accent: "#b45309",
    accentSoft: "#fef3c7",
  },
  {
    id: "slate",
    name: "Grafito Minimal",
    shortName: "Grafito",
    tagline: "Gris arquitectónico limpio y neutro",
    mode: "light",
    bgPage: "#f1f3f6",
    bgSurface: "#f9fafb",
    bgCard: "#ffffff",
    ink: "#111827",
    accent: "#334155",
    accentSoft: "#e2e8f0",
  },
  {
    id: "obsidian",
    name: "Obsidiana Noir",
    shortName: "Obsidiana",
    tagline: "Modo oscuro galería con oro champán",
    mode: "dark",
    bgPage: "#0f0f13",
    bgSurface: "#16161c",
    bgCard: "#1e1e26",
    ink: "#f3f1ed",
    accent: "#e5a94c",
    accentSoft: "#2d2415",
  },
  {
    id: "monster-night",
    name: "Noche Monster",
    shortName: "Monster",
    tagline: "Ciruela medianoche y fucsia eléctrico",
    mode: "dark",
    bgPage: "#120c1b",
    bgSurface: "#1b1228",
    bgCard: "#231834",
    ink: "#f5effc",
    accent: "#ff2e93",
    accentSoft: "#381533",
  },
  {
    id: "cyber-teal",
    name: "Ciber Neón",
    shortName: "Ciber Neón",
    tagline: "Pizarra abisal y cian luminoso",
    mode: "dark",
    bgPage: "#09131a",
    bgSurface: "#0f1e28",
    bgCard: "#152836",
    ink: "#edf6fa",
    accent: "#22d3ee",
    accentSoft: "#10323f",
  },
];

export const LIGHT_THEMES: ThemeDefinition[] = APP_THEMES.filter(
  (t) => t.mode === "light",
);

export const DARK_THEMES: ThemeDefinition[] = APP_THEMES.filter(
  (t) => t.mode === "dark",
);

// Legacy theme ID migration aliases preserved for existing Supabase profiles / localStorage
export const LEGACY_THEME_MAP: Record<string, ThemeAccent> = {
  bratz: "crimson",
  monster: "violet",
  neon: "teal",
};

const VALID_THEME_IDS = new Set<ThemeAccent>(APP_THEMES.map((t) => t.id));
const THEME_BY_ID = new Map<ThemeAccent, ThemeDefinition>(
  APP_THEMES.map((t) => [t.id, t]),
);

export function normalizeThemeAccent(raw: unknown): ThemeAccent {
  if (typeof raw !== "string") return DEFAULT_THEME_ID;
  const trimmed = raw.trim().toLowerCase();
  const mapped = LEGACY_THEME_MAP[trimmed] || trimmed;
  if (VALID_THEME_IDS.has(mapped as ThemeAccent)) {
    return mapped as ThemeAccent;
  }
  return DEFAULT_THEME_ID;
}

export function getThemeDefinition(id: ThemeAccent): ThemeDefinition {
  return THEME_BY_ID.get(id) || APP_THEMES[0];
}
