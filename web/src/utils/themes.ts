import type { ThemeAccent } from "../types";

export type ThemeMode = "light" | "dark";

export interface ThemeDefinition {
  id: ThemeAccent;
  name: string;
  shortName: string;
  tagline: string;
  styleLabel: string;
  fontLabel: string;
  previewFont: string;
  previewRadius: string;
  previewPillRadius: string;
  previewBorder: string;
  previewShadow: string;
  mode: ThemeMode;
  bgPage: string;
  bgSurface: string;
  bgCard: string;
  ink: string;
  accent: string;
  accentSoft: string;
}

export const DEFAULT_THEME_ID: ThemeAccent = "crimson";

const orbitStyle = {
  styleLabel: "Vitrina · Satinado",
  fontLabel: "Bricolage + DM Sans",
  previewFont: "var(--font-bricolage), sans-serif",
  previewRadius: "18px",
  previewPillRadius: "999px",
  previewBorder: "1px solid",
  previewShadow: "0 6px 18px rgba(145, 39, 101, 0.15)",
};

export const APP_THEMES: ThemeDefinition[] = [
  {
    ...orbitStyle,
    id: "orbit",
    name: "Órbita Rosa",
    shortName: "Órbita Rosa",
    tagline: "Rosa perla, ciruela y reflejos de cristal",
    mode: "light",
    bgPage: "#fff5fa",
    bgSurface: "#fffbfd",
    bgCard: "#ffffff",
    ink: "#32152b",
    accent: "#ad175e",
    accentSoft: "#ffe0f0",
  },
  {
    ...orbitStyle,
    id: "orbit-night",
    name: "Órbita Noche",
    shortName: "Órbita Noche",
    tagline: "Berenjena, rosa luminoso y cristal ahumado",
    mode: "dark",
    bgPage: "#130e18",
    bgSurface: "#201625",
    bgCard: "#2b1d30",
    ink: "#fff1fa",
    accent: "#fb96ca",
    accentSoft: "#49243d",
  },
  {
    id: "crimson",
    name: "Carmesí Editorial",
    shortName: "Carmesí",
    tagline: "Revista clásica crema, serif y filetes finos",
    styleLabel: "Editorial · 1px",
    fontLabel: "Newsreader + DM Sans",
    previewFont: "var(--font-newsreader), Georgia, serif",
    previewRadius: "6px",
    previewPillRadius: "3px",
    previewBorder: "1px solid",
    previewShadow: "0 2px 6px rgba(24, 21, 19, 0.08)",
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
    tagline: "Sticker pop 2000s, bordes 2px, píldoras y sombra rosa",
    styleLabel: "Pop Y2K · Burbuja 2px",
    fontLabel: "Fredoka + Quicksand",
    previewFont: "var(--font-fredoka), sans-serif",
    previewRadius: "13px",
    previewPillRadius: "999px",
    previewBorder: "2px solid",
    previewShadow: "0 3px 0 rgba(225, 29, 116, 0.35)",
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
    tagline: "Halo pastel difuminado, bordes redondeados y cristal suave",
    styleLabel: "Cristal · Suave",
    fontLabel: "Bricolage + Quicksand",
    previewFont: "var(--font-bricolage), sans-serif",
    previewRadius: "12px",
    previewPillRadius: "999px",
    previewBorder: "1.5px solid",
    previewShadow: "0 4px 12px rgba(124, 58, 237, 0.16)",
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
    tagline: "Cuadrícula de estudio, trazos técnicos y acento superior",
    styleLabel: "Blueprint · Técnico",
    fontLabel: "Space Grotesk + JetBrains",
    previewFont: "var(--font-space-grotesk), sans-serif",
    previewRadius: "4px",
    previewPillRadius: "2px",
    previewBorder: "1.5px solid",
    previewShadow: "0 2px 8px rgba(15, 111, 138, 0.12)",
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
    tagline: "Cuaderno botánico orgánico, curvas suaves y guiones",
    styleLabel: "Artesanal · Punteado",
    fontLabel: "Fraunces + DM Sans",
    previewFont: "var(--font-fraunces), Georgia, serif",
    previewRadius: "10px",
    previewPillRadius: "999px",
    previewBorder: "1.5px dashed",
    previewShadow: "0 3px 10px rgba(47, 111, 78, 0.12)",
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
    tagline: "Catálogo de archivo 70s, cuerpo serif y sombra offset",
    styleLabel: "Retro · Doble 2px",
    fontLabel: "Fraunces + Newsreader",
    previewFont: "var(--font-fraunces), Georgia, serif",
    previewRadius: "3px",
    previewPillRadius: "2px",
    previewBorder: "2px solid",
    previewShadow: "2.5px 2.5px 0 rgba(180, 83, 9, 0.32)",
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
    tagline: "Esquinas rectas 0px, bordes 2px y sombra arquitectónica",
    styleLabel: "Suizo · 0px Brutal",
    fontLabel: "Space Grotesk + Mono",
    previewFont: "var(--font-space-grotesk), sans-serif",
    previewRadius: "0px",
    previewPillRadius: "0px",
    previewBorder: "2px solid",
    previewShadow: "3px 3px 0 rgba(17, 24, 39, 0.85)",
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
    tagline: "Vitrina oscura de lujo, filete oro champán y serif fino",
    styleLabel: "Galería · Alta Costura",
    fontLabel: "Cormorant + DM Sans",
    previewFont: "var(--font-cormorant), Georgia, serif",
    previewRadius: "2px",
    previewPillRadius: "2px",
    previewBorder: "1px solid",
    previewShadow: "0 4px 14px rgba(0, 0, 0, 0.55)",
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
    tagline: "Títulos góticos, marco 2px y brillo fucsia eléctrico",
    styleLabel: "Gótico · Glow 2px",
    fontLabel: "Cinzel + Quicksand",
    previewFont: "var(--font-cinzel), Georgia, serif",
    previewRadius: "10px",
    previewPillRadius: "999px",
    previewBorder: "2px solid",
    previewShadow: "0 0 12px rgba(255, 46, 147, 0.35)",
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
    tagline: "Interfaz holográfica angular, rejilla cyber y borde neón",
    styleLabel: "HUD · Sci-Fi Cian",
    fontLabel: "Chakra Petch + JetBrains",
    previewFont: "var(--font-chakra-petch), sans-serif",
    previewRadius: "2px",
    previewPillRadius: "2px",
    previewBorder: "1.5px solid",
    previewShadow: "0 0 12px rgba(34, 211, 238, 0.32)",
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
