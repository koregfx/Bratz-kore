import type {
  CatalogData,
  CollectionGoal,
  CustomDollRecord,
  DollItem,
  GoalType,
  UserCollectionState,
} from "../types";

export const STORAGE_KEY = "bratz_archive_collection_v1";

export const BRAND_COLORS: Record<string, string> = {
  Bratz: "#b81d5b",
  "Monster High": "#6b4682",
};

export function getBrandColor(brand?: string): string {
  if (!brand) return "#b81d5b";
  return BRAND_COLORS[brand] || "#24537a";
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
  "Elissabat": "#c026d3",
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

const ES_MONTHS_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

export function formatReleaseDate(
  releaseDate?: string | null,
  year?: number | null,
): string {
  const raw = (releaseDate || "").trim();
  const mDay = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (mDay) {
    const y = mDay[1];
    const mo = Number(mDay[2]);
    const d = Number(mDay[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${d} ${ES_MONTHS_SHORT[mo - 1]} ${y}`;
    }
  }
  const mMonth = raw.match(/^(\d{4})-(\d{2})$/);
  if (mMonth) {
    const y = mMonth[1];
    const mo = Number(mMonth[2]);
    if (mo >= 1 && mo <= 12) {
      return `${ES_MONTHS_SHORT[mo - 1]} ${y}`;
    }
  }
  const mYear = raw.match(/^(\d{4})$/);
  if (mYear) {
    return mYear[1];
  }
  return year ? String(year) : "";
}

export function formatReleaseDateShort(
  releaseDate?: string | null,
  year?: number | null,
): string {
  const raw = (releaseDate || "").trim();
  const mFull = raw.match(/^(\d{4})-(\d{2})(?:-\d{2})?/);
  if (mFull) {
    const y = mFull[1];
    const mo = Number(mFull[2]);
    if (mo >= 1 && mo <= 12) {
      return `${ES_MONTHS_SHORT[mo - 1]} ${y}`;
    }
  }
  const mYear = raw.match(/^(\d{4})$/);
  if (mYear) {
    return mYear[1];
  }
  return year ? String(year) : "";
}

export function getItemYear(item: Pick<DollItem, "year" | "releaseDate">): number | null {
  if (typeof item.year === "number" && Number.isFinite(item.year)) {
    return item.year;
  }
  const m = (item.releaseDate || "").match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

export function getReleaseSortKey(
  item: Pick<DollItem, "year" | "releaseDate">,
  direction: "asc" | "desc",
): string {
  const raw = (item.releaseDate || "").trim();
  const pad = direction === "desc" ? "00" : "99";
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  if (/^\d{4}-\d{2}$/.test(raw)) {
    return `${raw}-${pad}`;
  }
  if (/^\d{4}$/.test(raw)) {
    return `${raw}-${pad}-${pad}`;
  }
  if (item.year) {
    return `${String(item.year).padStart(4, "0")}-${pad}-${pad}`;
  }
  return direction === "desc" ? "0000-00-00" : "9999-99-99";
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

export function createFallbackCatalog(): CatalogData {
  return {
    title: "BRATZ ARCHIVE",
    generatedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
    coreCharacters: ["Cloe", "Jade", "Sasha", "Yasmin"],
    totalDolls: 0,
    totalImages: 0,
    items: [],
  };
}

export function normalizeCatalogData(
  parsed: Partial<CatalogData> | null | undefined,
): CatalogData {
  const fallback = createFallbackCatalog();
  if (!parsed || typeof parsed !== "object") {
    return fallback;
  }
  const items = Array.isArray(parsed.items) ? parsed.items : [];
  return {
    title: parsed.title || fallback.title,
    subtitle: parsed.subtitle,
    eyebrow: parsed.eyebrow,
    mode: parsed.mode,
    storageKey: parsed.storageKey,
    brands: Array.isArray(parsed.brands) ? parsed.brands : undefined,
    generatedAt: parsed.generatedAt || fallback.generatedAt,
    coreCharacters: Array.isArray(parsed.coreCharacters)
      ? parsed.coreCharacters
      : fallback.coreCharacters,
    totalDolls: parsed.totalDolls ?? items.length,
    totalImages: parsed.totalImages ?? 0,
    items,
  };
}

export function loadEmbeddedCatalog(): CatalogData | null {
  try {
    const el = document.getElementById("catalog-data");
    const raw = el?.textContent?.trim() || "";
    if (!raw || !raw.startsWith("{")) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<CatalogData>;
    return normalizeCatalogData(parsed);
  } catch {
    return null;
  }
}

export function loadCatalog(): CatalogData {
  return loadEmbeddedCatalog() || createFallbackCatalog();
}

export async function fetchCatalog(
  url = `${import.meta.env.BASE_URL}catalog.json`,
): Promise<CatalogData> {
  const embedded = loadEmbeddedCatalog();
  if (embedded) {
    return embedded;
  }

  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(
      `No se encontró ${url} (HTTP ${response.status}). Copia tu archivo de catálogo en public/catalog.json.`,
    );
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("text/html")) {
    throw new Error(
      `La ruta ${url} devolvió HTML en lugar de JSON. Comprueba que public/catalog.json exista.`,
    );
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new Error(
      `El archivo ${url} no contiene un JSON válido. Revisa su formato.`,
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(
      `El archivo ${url} debe contener un objeto de catálogo con la propiedad "items".`,
    );
  }

  return normalizeCatalogData(parsed as Partial<CatalogData>);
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
    brand: typeof g.brand === "string" && g.brand.trim() ? g.brand.trim() : undefined,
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
  const rawActiveId = typeof obj.activeGoalId === "string" ? obj.activeGoalId : "";
  const activeGoalId = goals.some((g) => g.id === rawActiveId)
    ? rawActiveId
    : goals[0].id;

  const customDolls: CustomDollRecord[] = Array.isArray(obj.customDolls)
    ? obj.customDolls
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === "object"))
        .map((d) => ({
          id: typeof d.id === "string" ? d.id : "",
          title: typeof d.title === "string" ? d.title.trim() : "",
          brand: typeof d.brand === "string" && d.brand.trim() ? d.brand.trim() : undefined,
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
  try {
    const raw = localStorage.getItem(storageKey);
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
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Ignore storage quota or strict file:// privacy restrictions
  }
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
      percent: counts.total > 0 ? Math.round((counts.owned / counts.total) * 100) : 0,
      color:
        breakdownKind === "character" ? getCharColor(label) : "#b81d5b",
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
