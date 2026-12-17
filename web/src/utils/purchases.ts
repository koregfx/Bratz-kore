import type {
  MonthlyPurchaseRecord,
  PurchaseCondition,
  WishlistItemMeta,
  WishlistPriority,
} from "../types";
import { getLocalDateKey } from "./shop";

export const MONTH_NAMES_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export const MONTH_SHORT_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

export const STORE_PRESETS = [
  "Vinted",
  "Wallapop",
  "Amazon",
  "eBay",
  "Tienda física",
  "Mattel / MGA",
  "Regalo",
];

const VALID_PRIORITIES: WishlistPriority[] = ["grail", "high", "medium", "low"];
const VALID_CONDITIONS: PurchaseCondition[] = [
  "new_box",
  "complete",
  "loose",
  "custom",
  "other",
];

function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

export function sanitizeWishlistLink(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 500);
  if (trimmed.startsWith("www.")) return `https://${trimmed}`.slice(0, 500);
  return trimmed.slice(0, 500);
}

export function sanitizeWishlistMetaEntry(raw: unknown): WishlistItemMeta | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const priority = VALID_PRIORITIES.includes(obj.priority as WishlistPriority)
    ? (obj.priority as WishlistPriority)
    : "medium";
  const rawPrice =
    obj.targetPrice === null || obj.targetPrice === undefined || obj.targetPrice === ""
      ? null
      : Number(obj.targetPrice);
  const targetPrice =
    rawPrice !== null && Number.isFinite(rawPrice) && rawPrice >= 0
      ? Math.min(1_000_000, roundMoney(rawPrice))
      : null;
  const link = sanitizeWishlistLink(obj.link);
  const addedAt =
    typeof obj.addedAt === "string" && obj.addedAt.trim()
      ? obj.addedAt.trim()
      : undefined;

  return {
    priority,
    targetPrice,
    link: link || undefined,
    addedAt,
  };
}

export function sanitizeWishlistMetaMap(
  raw: unknown,
): Record<string, WishlistItemMeta> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, WishlistItemMeta> = {};
  for (const [dollId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!dollId) continue;
    const entry = sanitizeWishlistMetaEntry(val);
    if (entry) out[dollId] = entry;
  }
  return out;
}

export function isValidIsoDateKey(str: unknown): str is string {
  return typeof str === "string" && /^\d{4}-\d{2}-\d{2}$/.test(str.trim());
}

export function sanitizePurchaseRecord(
  raw: unknown,
  idx = 0,
): MonthlyPurchaseRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const title = typeof p.title === "string" ? p.title.trim() : "";
  if (!title) return null;

  const rawPrice = Number(p.price);
  const price =
    Number.isFinite(rawPrice) && rawPrice >= 0
      ? Math.min(1_000_000, roundMoney(rawPrice))
      : 0;

  const purchaseDate = isValidIsoDateKey(p.purchaseDate)
    ? p.purchaseDate.trim()
    : getLocalDateKey();

  const condition = VALID_CONDITIONS.includes(p.condition as PurchaseCondition)
    ? (p.condition as PurchaseCondition)
    : "complete";

  const currency =
    typeof p.currency === "string" && p.currency.trim()
      ? p.currency.trim().toUpperCase().slice(0, 5)
      : "EUR";

  return {
    id:
      typeof p.id === "string" && p.id.trim()
        ? p.id.trim()
        : `pur-${Date.now()}-${idx}`,
    dollId:
      typeof p.dollId === "string" && p.dollId.trim()
        ? p.dollId.trim()
        : undefined,
    title: title.slice(0, 140),
    brand:
      typeof p.brand === "string" && p.brand.trim()
        ? p.brand.trim()
        : undefined,
    character:
      typeof p.character === "string" && p.character.trim()
        ? p.character.trim()
        : undefined,
    line:
      typeof p.line === "string" && p.line.trim()
        ? p.line.trim()
        : undefined,
    cover:
      typeof p.cover === "string" && p.cover.trim()
        ? p.cover.trim()
        : undefined,
    price,
    currency,
    purchaseDate,
    store:
      typeof p.store === "string" && p.store.trim()
        ? p.store.trim().slice(0, 60)
        : undefined,
    condition,
    note:
      typeof p.note === "string" && p.note.trim()
        ? p.note.trim().slice(0, 400)
        : undefined,
    createdAt:
      typeof p.createdAt === "string" && p.createdAt.trim()
        ? p.createdAt.trim()
        : new Date().toISOString(),
  };
}

export function sortPurchasesNewestFirst(
  list: MonthlyPurchaseRecord[],
): MonthlyPurchaseRecord[] {
  return [...list].sort(
    (a, b) =>
      b.purchaseDate.localeCompare(a.purchaseDate) ||
      b.createdAt.localeCompare(a.createdAt) ||
      a.title.localeCompare(b.title, "es"),
  );
}

export function sanitizePurchasesList(raw: unknown): MonthlyPurchaseRecord[] {
  if (!Array.isArray(raw)) return [];
  const deduped = new Map<string, MonthlyPurchaseRecord>();
  raw.forEach((entry, i) => {
    const clean = sanitizePurchaseRecord(entry, i);
    if (clean) deduped.set(clean.id, clean);
  });
  return sortPurchasesNewestFirst([...deduped.values()]);
}

export function sanitizeMonthlyBudget(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(1_000_000, roundMoney(n));
}

export function formatCurrency(amount: number, currency = "EUR"): string {
  const safe = Number.isFinite(amount) ? roundMoney(amount) : 0;
  const hasDecimals = Math.abs(safe - Math.round(safe)) > 0.001;
  const formattedNumber = safe.toLocaleString("es-ES", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
  switch (currency.toUpperCase()) {
    case "USD":
      return `$${formattedNumber}`;
    case "GBP":
      return `£${formattedNumber}`;
    default:
      return `${formattedNumber} €`;
  }
}

export function getMonthKeyFromDate(dateStr: string): string {
  if (isValidIsoDateKey(dateStr)) return dateStr.slice(0, 7);
  return getLocalDateKey().slice(0, 7);
}

export function getYearFromDate(dateStr: string): number {
  if (isValidIsoDateKey(dateStr)) return Number(dateStr.slice(0, 4));
  return new Date().getFullYear();
}

export function getMonthIndexFromDate(dateStr: string): number {
  if (isValidIsoDateKey(dateStr)) {
    const m = Number(dateStr.slice(5, 7));
    if (m >= 1 && m <= 12) return m - 1;
  }
  return new Date().getMonth();
}

export function formatShortPurchaseDate(dateStr: string): string {
  if (!isValidIsoDateKey(dateStr)) return dateStr;
  const day = Number(dateStr.slice(8, 10));
  const monthIdx = Math.max(0, Math.min(11, Number(dateStr.slice(5, 7)) - 1));
  return `${day} ${MONTH_SHORT_ES[monthIdx].toLowerCase()}`;
}

export function getAvailablePurchaseYears(
  purchases: MonthlyPurchaseRecord[],
  currentYear = new Date().getFullYear(),
): number[] {
  const years = new Set<number>([currentYear]);
  for (const p of purchases) {
    years.add(getYearFromDate(p.purchaseDate));
  }
  return [...years].sort((a, b) => b - a);
}

export interface MonthlyPurchaseBucket {
  monthIndex: number;
  monthNum: number;
  monthKey: string;
  label: string;
  shortLabel: string;
  count: number;
  totalSpent: number;
  items: MonthlyPurchaseRecord[];
}

export interface YearlyPurchaseSummary {
  year: number;
  months: MonthlyPurchaseBucket[];
  yearTotal: number;
  yearCount: number;
  avgPrice: number;
  maxMonthSpend: number;
  topStores: { store: string; count: number; total: number }[];
}

export function computeYearlyPurchaseSummary(
  purchases: MonthlyPurchaseRecord[],
  year: number,
): YearlyPurchaseSummary {
  const months: MonthlyPurchaseBucket[] = MONTH_NAMES_ES.map((label, idx) => ({
    monthIndex: idx,
    monthNum: idx + 1,
    monthKey: `${year}-${String(idx + 1).padStart(2, "0")}`,
    label,
    shortLabel: MONTH_SHORT_ES[idx],
    count: 0,
    totalSpent: 0,
    items: [],
  }));

  const storeMap = new Map<string, { count: number; total: number }>();
  let yearTotal = 0;
  let yearCount = 0;

  for (const p of purchases) {
    if (getYearFromDate(p.purchaseDate) !== year) continue;
    const mIdx = getMonthIndexFromDate(p.purchaseDate);
    const bucket = months[mIdx];
    bucket.items.push(p);
    bucket.count += 1;
    bucket.totalSpent = roundMoney(bucket.totalSpent + p.price);

    yearCount += 1;
    yearTotal = roundMoney(yearTotal + p.price);

    if (p.store) {
      const cur = storeMap.get(p.store) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total = roundMoney(cur.total + p.price);
      storeMap.set(p.store, cur);
    }
  }

  for (const bucket of months) {
    bucket.items = sortPurchasesNewestFirst(bucket.items);
  }

  const maxMonthSpend = months.reduce(
    (max, b) => (b.totalSpent > max ? b.totalSpent : max),
    0,
  );
  const avgPrice = yearCount > 0 ? roundMoney(yearTotal / yearCount) : 0;

  const topStores = [...storeMap.entries()]
    .map(([store, stats]) => ({ store, count: stats.count, total: stats.total }))
    .sort((a, b) => b.total - a.total || b.count - a.count);

  return {
    year,
    months,
    yearTotal,
    yearCount,
    avgPrice,
    maxMonthSpend,
    topStores,
  };
}

export function getWishlistPriorityMeta(priority?: WishlistPriority): {
  id: WishlistPriority;
  label: string;
  rank: number;
  tone: string;
} {
  switch (priority) {
    case "grail":
      return { id: "grail", label: "Grial", rank: 0, tone: "grail" };
    case "high":
      return { id: "high", label: "Alta", rank: 1, tone: "high" };
    case "low":
      return { id: "low", label: "Baja", rank: 3, tone: "low" };
    default:
      return { id: "medium", label: "Media", rank: 2, tone: "medium" };
  }
}

export function getPurchaseConditionLabel(condition?: PurchaseCondition): string {
  switch (condition) {
    case "new_box":
      return "En caja (NIB)";
    case "loose":
      return "Suelta";
    case "custom":
      return "Custom / Restyle";
    case "other":
      return "Otro";
    default:
      return "Completa";
  }
}

export function parsePurchasePriceInput(raw: string): number | null {
  let cleaned = (raw || "").trim().replace(/[\s€$£]/g, "");
  if (!cleaned) return null;

  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    const commaCount = (cleaned.match(/,/g) || []).length;
    if (commaCount === 1) {
      cleaned = cleaned.replace(",", ".");
    } else {
      cleaned = `${cleaned.slice(0, lastComma).replace(/,/g, "")}.${cleaned.slice(lastComma + 1)}`;
    }
  } else if (lastDot !== -1) {
    const dotCount = (cleaned.match(/\./g) || []).length;
    if (dotCount > 1) {
      cleaned = `${cleaned.slice(0, lastDot).replace(/\./g, "")}.${cleaned.slice(lastDot + 1)}`;
    }
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.min(1_000_000, roundMoney(parsed));
}

export function getRelativeDateKey(
  daysOffset = 0,
  baseDate = new Date(),
): string {
  const target = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + daysOffset,
  );
  return getLocalDateKey(target);
}

export function getMergedStoreOptions(
  purchases: MonthlyPurchaseRecord[],
  presets: string[] = STORE_PRESETS,
  maxCustom = 4,
): string[] {
  const out = [...presets];
  const seen = new Set(presets.map((p) => p.trim().toLowerCase()));
  const customCounts = new Map<
    string,
    { label: string; count: number; lastDate: string }
  >();

  for (const p of purchases) {
    const storeName = (p.store || "").trim();
    if (!storeName) continue;
    const key = storeName.toLowerCase();
    if (seen.has(key)) continue;
    const existing = customCounts.get(key);
    if (existing) {
      existing.count += 1;
      if (p.purchaseDate > existing.lastDate) {
        existing.lastDate = p.purchaseDate;
        existing.label = storeName;
      }
    } else {
      customCounts.set(key, {
        label: storeName,
        count: 1,
        lastDate: p.purchaseDate || "",
      });
    }
  }

  const sortedCustom = [...customCounts.values()]
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.lastDate.localeCompare(a.lastDate) ||
        a.label.localeCompare(b.label, "es"),
    )
    .slice(0, Math.max(0, maxCustom))
    .map((entry) => entry.label);

  return [...out, ...sortedCustom];
}
