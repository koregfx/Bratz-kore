import type {
  BackdropMode,
  CollectionDefinition,
  CollectionGoal,
  CustomDollRecord,
  DollItem,
  GoalType,
  ThemeAccent,
  UserCollectionState,
  UserPreferences,
  ViewMode,
} from "../types";
import {
  getCollectionAccentColor,
  hashColorFromPalette,
  slugifyId,
} from "./collections";
import {
  createDefaultShopState,
  sanitizeDisplayStatusMap,
  sanitizeDollRotationMap,
  sanitizeShopPricesMap,
  sanitizeShopState,
} from "./shop";
import {
  sanitizeMonthlyBudget,
  sanitizePurchasesList,
  sanitizeWishlistMetaMap,
} from "./purchases";
import { DEFAULT_THEME_ID, normalizeThemeAccent } from "./themes";

export const STORAGE_KEY = "collector_archive_state_v1";
// Backward-compatibility alias for local browser data saved prior to multi-collection refactor
const LEGACY_STORAGE_KEYS = ["dolls_registry_bratz_mh_v1"];

export function hasPersistedUserState(storageKey = STORAGE_KEY): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.localStorage.getItem(storageKey)) return true;
    if (storageKey === STORAGE_KEY) {
      return LEGACY_STORAGE_KEYS.some((k) =>
        Boolean(window.localStorage.getItem(k)),
      );
    }
  } catch {
    // Ignore storage access errors
  }
  return false;
}
export const PREFS_STORAGE_KEY = "dolls_registry_prefs_v1";

export const DEFAULT_PREFERENCES: UserPreferences = {
  displayName: "",
  favoriteBrand: "all",
  themeAccent: DEFAULT_THEME_ID,
  defaultView: "grid",
  defaultSort: "year-desc",
  cardSize: 235,
  defaultBackdrop: "white",
  shelves: { collection: "shelf", wishlist: "shelf", lit: true, angle: -36 },
  variantDisplayMode: "grouped",
};

function compareDates(a: DollItem, b: DollItem, direction: number) {
  const yearA = Number(a.releaseDate?.slice(0, 4)) || a.year;
  const yearB = Number(b.releaseDate?.slice(0, 4)) || b.year;
  if (yearA && yearB && yearA !== yearB) return direction * (yearA - yearB);
  if (!!yearA !== !!yearB) return yearA ? -1 : 1;
  if (a.releaseDate && b.releaseDate) {
    const order = a.releaseDate.localeCompare(b.releaseDate);
    if (order) return direction * order;
  } else if (!!a.releaseDate !== !!b.releaseDate) return a.releaseDate ? -1 : 1;
  return a.title.localeCompare(b.title, "es");
}

export function newestFirst(a: DollItem, b: DollItem): number {
  return compareDates(a, b, -1);
}

export function compareReleaseYear(a: DollItem, b: DollItem): number {
  return compareDates(a, b, 1);
}

export function getBrandColor(
  brand?: string,
  collectionsByName?: Map<string, CollectionDefinition>,
): string {
  return getCollectionAccentColor(brand, collectionsByName);
}

export function getCharColor(name: string): string {
  return hashColorFromPalette(name);
}

export function getExternalLinkLabel(url: string, source?: string): string {
  const cleanSource = (source || "").split("+")[0].trim();
  if (cleanSource) {
    return `Ver en ${cleanSource}`;
  }
  if (url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./i, "");
      if (host) return `Ver en ${host}`;
    } catch {
      // Fall back to generic label
    }
  }
  return "Ver ficha original";
}

export function norm(str: string): string {
  return (str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

// Inputs are already normalized with norm(). Compile once per search, not per doll.
export function dollMatcher(query: string) {
  const terms = query.match(/[\p{L}\p{N}]+/gu) ?? [];
  return (text: string): boolean => {
    if (text.includes(query)) return true;
    if (!terms.length) return false;
    let words: string[] | undefined;
    for (const term of terms) {
      if (text.includes(term)) continue;
      if (term.length < 4 || /\d/.test(term)) return false;
      words ??= text.match(/[\p{L}\p{N}]+/gu) ?? [];
      if (!words.some(word => oneTypo(term, word))) return false;
    }
    return true;
  };
}

function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || /\d/.test(b)) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) {
    return a.length > b.length
      ? a.slice(i + 1) === b.slice(i)
      : a.slice(i) === b.slice(i + 1);
  }
  // One substitution or a swapped pair of letters.
  let j = i + 1;
  while (j < a.length && a[j] === b[j]) j++;
  return j === a.length ||
    (a[i] === b[j] && a[j] === b[i] && a.slice(j + 1) === b.slice(j + 1));
}

const DEFAULT_COLLECTOR_TERMS = [
  "collector",
  "limited",
  "exclusive",
  "signature",
  "deluxe",
  "special edition",
  "skullector",
];

export function isCollectorItem(
  item: DollItem,
  collectionsByName?: Map<string, CollectionDefinition>,
): boolean {
  const colTerms =
    (item.brand && collectionsByName?.get(item.brand)?.collectorTerms) || [];
  const terms = colTerms.length
    ? [...DEFAULT_COLLECTOR_TERMS, ...colTerms.map((t) => t.toLowerCase())]
    : DEFAULT_COLLECTOR_TERMS;

  if (
    item.badges.some((b) => {
      const l = b.toLowerCase();
      return terms.some((t) => l.includes(t));
    })
  ) {
    return true;
  }
  const gen = (item.generation || "").toLowerCase();
  if (gen && terms.some((t) => gen.includes(t))) return true;
  return false;
}

const DEFAULT_COLLAB_KEYWORDS = [
  "collab",
  "colaboracion",
  "colaboración",
  "crossover",
  "skullector",
];

export function isCollabItem(
  item: DollItem,
  collectionsByName?: Map<string, CollectionDefinition>,
): boolean {
  const line = item.line.toLowerCase();
  const title = item.title.toLowerCase();
  if (/\s+x\s+/i.test(title) || /\s+x\s+/i.test(line)) {
    return true;
  }
  if (
    item.badges.some((b) =>
      DEFAULT_COLLAB_KEYWORDS.some((kw) => b.toLowerCase().includes(kw)),
    ) ||
    item.tags.some((t) =>
      DEFAULT_COLLAB_KEYWORDS.some((kw) => t.toLowerCase().includes(kw)),
    )
  ) {
    return true;
  }
  if (
    DEFAULT_COLLAB_KEYWORDS.some((kw) => title.includes(kw) || line.includes(kw))
  ) {
    return true;
  }
  const colTerms =
    (item.brand && collectionsByName?.get(item.brand)?.collabTerms) || [];
  for (const rawTerm of colTerms) {
    const term = rawTerm.toLowerCase();
    if (term && (title.includes(term) || line.includes(term))) {
      return true;
    }
  }
  return false;
}

export function createDefaultGoals(
  coreCharacters: string[],
  brands?: string[],
  _items?: DollItem[],
  collections?: CollectionDefinition[],
): CollectionGoal[] {
  const goals: CollectionGoal[] = [
    {
      id: "goal-all",
      name: "Archivo completo",
      type: "all",
      characters: [],
      lines: [],
      dollIds: [],
    },
  ];

  if (collections && collections.length > 1) {
    for (const col of collections.slice(0, 4)) {
      const chars = (col.coreCharacters || []).filter(Boolean);
      if (chars.length > 0) {
        goals.push({
          id: `goal-col-${slugifyId(col.id || col.name)}`,
          name: `${col.name} · Destacados`,
          type: "characters",
          brand: col.name,
          characters: chars,
          lines: [],
          dollIds: [],
        });
      } else {
        goals.push({
          id: `goal-col-${slugifyId(col.id || col.name)}`,
          name: `Colección ${col.name}`,
          type: "all",
          brand: col.name,
          characters: [],
          lines: [],
          dollIds: [],
        });
      }
    }
  } else if (brands && brands.length > 1) {
    for (const b of brands.slice(0, 4)) {
      goals.push({
        id: `goal-col-${slugifyId(b)}`,
        name: `Colección ${b}`,
        type: "all",
        brand: b,
        characters: [],
        lines: [],
        dollIds: [],
      });
    }
  } else if (coreCharacters.length > 0) {
    goals.push({
      id: "goal-core",
      name: "Personajes destacados",
      type: "characters",
      characters: coreCharacters.slice(0, 6),
      lines: [],
      dollIds: [],
    });
  }

  goals.push(
    {
      id: "goal-collector",
      name: "Ediciones Collector",
      type: "collector",
      characters: [],
      lines: [],
      dollIds: [],
    },
    {
      id: "goal-custom",
      name: "Mi Meta Personal",
      type: "custom",
      characters: [],
      lines: [],
      dollIds: [],
    },
  );
  return goals;
}

function sanitizeGoal(raw: unknown, idx: number): CollectionGoal | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as Record<string, unknown>;
  const validTypes: GoalType[] = [
    "all",
    "characters",
    "lines",
    "collector",
    "collabs",
    "custom",
  ];
  const type = validTypes.includes(g.type as GoalType)
    ? (g.type as GoalType)
    : "all";
  return {
    id: typeof g.id === "string" && g.id ? g.id : `goal-${idx + 1}`,
    name:
      typeof g.name === "string" && g.name.trim()
        ? g.name.trim()
        : "Mi objetivo",
    type,
    brand:
      typeof g.brand === "string" && g.brand.trim()
        ? g.brand.trim()
        : undefined,
    characters: Array.isArray(g.characters)
      ? g.characters.filter((x): x is string => typeof x === "string")
      : [],
    lines: Array.isArray(g.lines)
      ? g.lines.filter((x): x is string => typeof x === "string")
      : [],
    dollIds: Array.isArray(g.dollIds)
      ? g.dollIds.filter((x): x is string => typeof x === "string")
      : [],
  };
}

export function parseUserState(
  raw: unknown,
  coreCharacters: string[],
  brands?: string[],
  collections?: CollectionDefinition[],
): UserCollectionState {
  const defaults = createDefaultGoals(
    coreCharacters,
    brands,
    undefined,
    collections,
  );
  const base: UserCollectionState = {
    owned: {},
    wish: {},
    fav: {},
    notes: {},
    goals: defaults,
    activeGoalId: defaults[0].id,
    customCovers: {},
    customDolls: [],
    displayStatus: {},
    shopPrices: {},
    dollRotation: {},
    shop: createDefaultShopState(),
    wishlistMeta: {},
    purchases: [],
    monthlyBudget: null,
  };
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;

  const toBoolMap = (val: unknown): Record<string, boolean> => {
    if (!val || typeof val !== "object") return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v) out[k] = true;
    }
    return out;
  };

  const toStringMap = (val: unknown): Record<string, string> => {
    if (!val || typeof val !== "object") return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) out[k] = v;
    }
    return out;
  };

  const parsedGoals = Array.isArray(obj.goals)
    ? obj.goals
        .map((g, i) => sanitizeGoal(g, i))
        .filter((g): g is CollectionGoal => g !== null)
    : [];

  const goals = parsedGoals.length ? parsedGoals : defaults;
  const rawActiveId =
    typeof obj.activeGoalId === "string" ? obj.activeGoalId : "";
  const activeGoalId = goals.some((g) => g.id === rawActiveId)
    ? rawActiveId
    : goals[0].id;

  const customDolls: CustomDollRecord[] = Array.isArray(obj.customDolls)
    ? obj.customDolls
        .filter((d): d is Record<string, unknown> =>
          Boolean(d && typeof d === "object"),
        )
        .map((d) => ({
          id: typeof d.id === "string" ? d.id : "",
          title: typeof d.title === "string" ? d.title.trim() : "",
          brand:
            typeof d.brand === "string" && d.brand.trim()
              ? d.brand.trim()
              : undefined,
          character:
            typeof d.character === "string" && d.character.trim()
              ? d.character.trim()
              : "Otros",
          line:
            typeof d.line === "string" && d.line.trim()
              ? d.line.trim()
              : "Mi Colección",
          type:
            typeof d.type === "string" && d.type.trim()
              ? d.type.trim()
              : "Pieza Propia",
          createdAt:
            typeof d.createdAt === "string"
              ? d.createdAt
              : new Date().toISOString(),
        }))
        .filter((d) => Boolean(d.id && d.title))
    : [];

  return {
    owned: toBoolMap(obj.owned),
    wish: toBoolMap(obj.wish),
    fav: toBoolMap(obj.fav),
    notes: toStringMap(obj.notes),
    goals,
    activeGoalId,
    customCovers: toStringMap(obj.customCovers),
    customDolls,
    displayStatus: sanitizeDisplayStatusMap(obj.displayStatus),
    shopPrices: sanitizeShopPricesMap(obj.shopPrices),
    dollRotation: sanitizeDollRotationMap(obj.dollRotation),
    shop: sanitizeShopState(obj.shop),
    wishlistMeta: sanitizeWishlistMetaMap(obj.wishlistMeta),
    purchases: sanitizePurchasesList(obj.purchases),
    monthlyBudget: sanitizeMonthlyBudget(obj.monthlyBudget),
  };
}

export function loadUserState(
  coreCharacters: string[],
  storageKey = STORAGE_KEY,
  brands?: string[],
  collections?: CollectionDefinition[],
): UserCollectionState {
  if (typeof window === "undefined") {
    return parseUserState(null, coreCharacters, brands, collections);
  }
  try {
    let raw = window.localStorage.getItem(storageKey);
    if (!raw && storageKey === STORAGE_KEY) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        raw = window.localStorage.getItem(legacyKey);
        if (raw) break;
      }
    }
    if (!raw) return parseUserState(null, coreCharacters, brands, collections);
    return parseUserState(
      JSON.parse(raw),
      coreCharacters,
      brands,
      collections,
    );
  } catch {
    return parseUserState(null, coreCharacters, brands, collections);
  }
}

export function saveUserState(
  state: UserCollectionState,
  storageKey = STORAGE_KEY,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function sanitizePreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PREFERENCES };
  const obj = raw as Record<string, unknown>;
  const validViews: ViewMode[] = ["grid", "character", "line", "year"];
  const validBgs: BackdropMode[] = ["white", "dark", "check"];
  const validSizes = [185, 235, 310];
  const shelves = (obj.shelves ?? {}) as Record<string, unknown>;

  return {
    displayName:
      typeof obj.displayName === "string" ? obj.displayName.slice(0, 60) : "",
    favoriteBrand:
      typeof obj.favoriteBrand === "string" && obj.favoriteBrand
        ? obj.favoriteBrand
        : "all",
    themeAccent: normalizeThemeAccent(obj.themeAccent),
    defaultView: validViews.includes(obj.defaultView as ViewMode)
      ? (obj.defaultView as ViewMode)
      : "grid",
    defaultSort: DEFAULT_PREFERENCES.defaultSort,
    cardSize: validSizes.includes(Number(obj.cardSize))
      ? Number(obj.cardSize)
      : 235,
    defaultBackdrop: validBgs.includes(obj.defaultBackdrop as BackdropMode)
      ? (obj.defaultBackdrop as BackdropMode)
      : "white",
    shelves: {
      collection: shelves.collection === "3d" || shelves.collection === "list" ? shelves.collection : "shelf",
      wishlist: shelves.wishlist === "3d" || shelves.wishlist === "poster" || shelves.wishlist === "mosaic" ? shelves.wishlist : "shelf",
      lit: shelves.lit !== false,
      angle: typeof shelves.angle === "number" && Number.isFinite(shelves.angle)
        ? Math.max(-62, Math.min(62, Math.round(shelves.angle))) : -36,
    },
    variantDisplayMode:
      obj.variantDisplayMode === "separated" ? "separated" : "grouped",
  };
}

export function loadLocalPreferences(): UserPreferences {
  if (typeof window === "undefined") return { ...DEFAULT_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function saveLocalPreferences(prefs: UserPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

export function hasLocalProgress(state: UserCollectionState): boolean {
  return (
    Object.keys(state.owned).length > 0 ||
    Object.keys(state.wish).length > 0 ||
    Object.keys(state.fav).length > 0 ||
    Object.keys(state.notes).length > 0 ||
    state.customDolls.length > 0 ||
    state.shop.enabled ||
    state.shop.pointsBalance > 0 ||
    Object.keys(state.displayStatus).length > 0 ||
    Object.keys(state.shopPrices).length > 0 ||
    Object.keys(state.wishlistMeta).length > 0 ||
    state.purchases.length > 0 ||
    state.monthlyBudget !== null
  );
}

export function getGoalDolls(
  goal: CollectionGoal,
  items: DollItem[],
  collectionsByName?: Map<string, CollectionDefinition>,
): DollItem[] {
  const scoped = goal.brand
    ? items.filter((item) => item.brand === goal.brand)
    : items;
  switch (goal.type) {
    case "all":
      return scoped;
    case "characters": {
      const set = new Set(goal.characters);
      return scoped.filter((item) => set.has(item.character));
    }
    case "lines": {
      const set = new Set(goal.lines);
      return scoped.filter((item) => set.has(item.line));
    }
    case "collector":
      return scoped.filter((item) => isCollectorItem(item, collectionsByName));
    case "collabs":
      return scoped.filter((item) => isCollabItem(item, collectionsByName));
    case "custom": {
      const set = new Set(goal.dollIds);
      return scoped.filter((item) => set.has(item.id));
    }
  }
}

export interface GoalBreakdownRow {
  label: string;
  owned: number;
  total: number;
  percent: number;
  color: string;
}

export interface GoalProgress {
  dolls: DollItem[];
  targetIds: Set<string>;
  total: number;
  ownedCount: number;
  missingCount: number;
  percent: number;
  breakdown: GoalBreakdownRow[];
  breakdownKind: "character" | "line";
}

export function computeGoalProgress(
  goal: CollectionGoal,
  items: DollItem[],
  owned: Record<string, boolean>,
  collectionsByName?: Map<string, CollectionDefinition>,
): GoalProgress {
  const dolls = getGoalDolls(goal, items, collectionsByName);
  const targetIds = new Set(dolls.map((d) => d.id));
  const ownedCount = dolls.filter((d) => Boolean(owned[d.id])).length;
  const total = dolls.length;
  const missingCount = total - ownedCount;
  const percent = total > 0 ? Math.round((ownedCount / total) * 100) : 0;

  const breakdownKind: "character" | "line" =
    goal.type === "lines" || goal.type === "collabs" ? "line" : "character";
  const groupMap = new Map<string, { owned: number; total: number }>();

  for (const d of dolls) {
    const key = breakdownKind === "line" ? d.line : d.character;
    const cur = groupMap.get(key) || { owned: 0, total: 0 };
    cur.total += 1;
    if (owned[d.id]) cur.owned += 1;
    groupMap.set(key, cur);
  }

  const breakdown: GoalBreakdownRow[] = [...groupMap.entries()]
    .map(([label, counts]) => ({
      label,
      owned: counts.owned,
      total: counts.total,
      percent:
        counts.total > 0 ? Math.round((counts.owned / counts.total) * 100) : 0,
      color:
        breakdownKind === "character" ? getCharColor(label) : "#e11d74",
    }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "es"));

  return {
    dolls,
    targetIds,
    total,
    ownedCount,
    missingCount,
    percent,
    breakdown,
    breakdownKind,
  };
}

export function getGoalTypeLabel(type: GoalType): string {
  switch (type) {
    case "all":
      return "Archivo completo";
    case "characters":
      return "Por personajes";
    case "lines":
      return "Por líneas";
    case "collector":
      return "Solo Collector";
    case "collabs":
      return "Colaboraciones";
    case "custom":
      return "Selección manual";
  }
}
