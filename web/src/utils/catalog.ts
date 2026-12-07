import type {
  BackdropMode,
  CollectionGoal,
  CustomDollRecord,
  DollItem,
  GoalType,
  SortMode,
  ThemeAccent,
  UserCollectionState,
  UserPreferences,
  ViewMode,
} from "../types";

export const STORAGE_KEY = "dolls_registry_bratz_mh_v1";
export const PREFS_STORAGE_KEY = "dolls_registry_prefs_v1";

export const DEFAULT_PREFERENCES: UserPreferences = {
  displayName: "",
  favoriteBrand: "all",
  themeAccent: "bratz",
  defaultView: "grid",
  defaultSort: "title-asc",
  cardSize: 235,
  defaultBackdrop: "white",
};

export const BRAND_COLORS: Record<string, string> = {
  Bratz: "#ff2593",
  "Monster High": "#a855f7",
};

export function getBrandColor(brand?: string): string {
  if (!brand) return "#ff2593";
  return BRAND_COLORS[brand] || "#48d1ff";
}

export const CHAR_COLORS: Record<string, string> = {
  // Bratz
  Cloe: "#5ecbff",
  Jade: "#ff4d79",
  Sasha: "#ff9e44",
  Yasmin: "#c06cff",
  Meygan: "#fb7185",
  Dana: "#38bdf8",
  Fianna: "#f59e0b",
  Nevra: "#a855f7",
  Roxxi: "#ef4444",
  Phoebe: "#f472b6",
  Felicia: "#34d399",
  Kumi: "#60a5fa",
  Tiana: "#fb923c",
  "Karol G": "#ff59b4",
  Lisa: "#ffd15c",
  Tyla: "#f59e0b",
  "Alysa Liu": "#7dd3fc",
  "Kylie Jenner": "#ec4899",
  "Packs y Bundles": "#38e8a8",
  "Blind Box": "#f472b6",
  "Accesorios y Mini": "#a78bfa",
  // Monster High
  Draculaura: "#ff4db8",
  "Frankie Stein": "#38e8a8",
  "Clawdeen Wolf": "#a855f7",
  "Lagoona Blue": "#38bdf8",
  "Cleo de Nile": "#ffd15c",
  "Ghoulia Yelps": "#ef4444",
  "Abbey Bominable": "#7dd3fc",
  "Spectra Vondergeist": "#c084fc",
  Twyla: "#6ee7b7",
  "Toralei Stripe": "#fb923c",
  Operetta: "#f43f5e",
  "Rochelle Goyle": "#f9a8d4",
  "Venus McFlytrap": "#4ade80",
  "Deuce Gorgon": "#22c55e",
  "Catty Noir": "#e879f9",
  "Skelita Calaveras": "#facc15",
  "Jinafire Long": "#10b981",
  "Robecca Steam": "#d97706",
  "Nefera de Nile": "#2dd4bf",
  "Howleen Wolf": "#fb7185",
  Elissabat: "#c026d3",
  Skullector: "#ff2593",
};

export function getCharColor(name: string): string {
  return CHAR_COLORS[name] || "#ff3ca4";
}

export function getExternalLinkLabel(url: string, source?: string): string {
  const low = (url || "").toLowerCase();
  const src = (source || "").toLowerCase();
  if (low.includes("lookinbratz.com") || src.includes("lookin")) {
    return "Ver en Lookin' Bratz";
  }
  if (low.includes("mh-merch.com") || src.includes("mh-merch")) {
    return "Ver en MH-Merch";
  }
  if (low.includes("creations.mattel.com") || src.includes("creations")) {
    return "Ver en Mattel Creations";
  }
  if (low.includes("shop.mattel.com") || src.includes("mattel")) {
    return "Ver en Mattel Shop";
  }
  if (low.includes("bratz.com")) {
    return "Ver en Bratz.com";
  }
  return "Ver ficha original";
}

export function norm(str: string): string {
  return (str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function isCollectorItem(item: DollItem): boolean {
  if (
    item.badges.some((b) => {
      const l = b.toLowerCase();
      return l === "collector" || l === "skullector";
    })
  ) {
    return true;
  }
  const gen = (item.generation || "").toLowerCase();
  if (gen === "collector" || gen === "skullector") return true;
  return false;
}

export function isCollabItem(item: DollItem): boolean {
  const line = item.line.toLowerCase();
  const title = item.title.toLowerCase();
  return (
    line.includes("bratz x ") ||
    title.includes("bratz x ") ||
    line.includes(" x bratz") ||
    title.includes(" x bratz") ||
    line.includes("skullector") ||
    title.includes("skullector") ||
    title.includes("monster high x ") ||
    line.includes("monster high x ")
  );
}

export function createDefaultGoals(
  coreCharacters: string[],
  brands?: string[],
): CollectionGoal[] {
  const multiBrand = Boolean(brands && brands.length > 1);
  const goals: CollectionGoal[] = [
    {
      id: "goal-all",
      name: "Colección completa",
      type: "all",
      characters: [],
      lines: [],
      dollIds: [],
    },
  ];

  if (multiBrand) {
    goals.push(
      {
        id: "goal-bratz-core4",
        name: "Bratz Core 4 (Cloe, Jade, Sasha y Yasmin)",
        type: "characters",
        brand: "Bratz",
        characters: ["Cloe", "Jade", "Sasha", "Yasmin"],
        lines: [],
        dollIds: [],
      },
      {
        id: "goal-mh-core",
        name: "Monster High Principales",
        type: "characters",
        brand: "Monster High",
        characters: [
          "Draculaura",
          "Frankie Stein",
          "Clawdeen Wolf",
          "Lagoona Blue",
          "Cleo de Nile",
        ],
        lines: [],
        dollIds: [],
      },
    );
  } else {
    goals.push({
      id: "goal-core4",
      name: "Core 4 (Cloe, Jade, Sasha y Yasmin)",
      type: "characters",
      characters: coreCharacters.length
        ? [...coreCharacters]
        : ["Cloe", "Jade", "Sasha", "Yasmin"],
      lines: [],
      dollIds: [],
    });
  }

  goals.push(
    {
      id: "goal-collector",
      name: "Todas las Collector / Skullector",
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
): UserCollectionState {
  const defaults = createDefaultGoals(coreCharacters, brands);
  const base: UserCollectionState = {
    owned: {},
    wish: {},
    fav: {},
    notes: {},
    goals: defaults,
    activeGoalId: defaults[0].id,
    customCovers: {},
    customDolls: [],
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
            typeof d.type === "string" && d.type.trim() ? d.type.trim() : "Doll",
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
  };
}

export function loadUserState(
  coreCharacters: string[],
  storageKey = STORAGE_KEY,
  brands?: string[],
): UserCollectionState {
  if (typeof window === "undefined") {
    return parseUserState(null, coreCharacters, brands);
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return parseUserState(null, coreCharacters, brands);
    return parseUserState(JSON.parse(raw), coreCharacters, brands);
  } catch {
    return parseUserState(null, coreCharacters, brands);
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
  const validAccents: ThemeAccent[] = ["bratz", "monster", "neon"];
  const validViews: ViewMode[] = ["grid", "character", "line", "year"];
  const validSorts: SortMode[] = [
    "title-asc",
    "title-desc",
    "year-desc",
    "year-asc",
    "photos-desc",
    "character",
    "line",
  ];
  const validBgs: BackdropMode[] = ["white", "dark", "check"];
  const validSizes = [185, 235, 310];

  return {
    displayName:
      typeof obj.displayName === "string" ? obj.displayName.slice(0, 60) : "",
    favoriteBrand:
      typeof obj.favoriteBrand === "string" && obj.favoriteBrand
        ? obj.favoriteBrand
        : "all",
    themeAccent: validAccents.includes(obj.themeAccent as ThemeAccent)
      ? (obj.themeAccent as ThemeAccent)
      : "bratz",
    defaultView: validViews.includes(obj.defaultView as ViewMode)
      ? (obj.defaultView as ViewMode)
      : "grid",
    defaultSort: validSorts.includes(obj.defaultSort as SortMode)
      ? (obj.defaultSort as SortMode)
      : "title-asc",
    cardSize: validSizes.includes(Number(obj.cardSize))
      ? Number(obj.cardSize)
      : 235,
    defaultBackdrop: validBgs.includes(obj.defaultBackdrop as BackdropMode)
      ? (obj.defaultBackdrop as BackdropMode)
      : "white",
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
    state.customDolls.length > 0
  );
}

export function getGoalDolls(
  goal: CollectionGoal,
  items: DollItem[],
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
      return scoped.filter(isCollectorItem);
    case "collabs":
      return scoped.filter(isCollabItem);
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
): GoalProgress {
  const dolls = getGoalDolls(goal, items);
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
        breakdownKind === "character" ? getCharColor(label) : "#ff4db8",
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
