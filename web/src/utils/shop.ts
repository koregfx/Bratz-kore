import type {
  DisplayStatus,
  LinkedRfidCard,
  OwnShopState,
  RfidCardStyle,
  RfidPaymentMethod,
  ShopPurchaseItem,
  ShopTransaction,
  UserCollectionState,
} from "../types";

export const DEFAULT_DAILY_POINTS = 100;
export const DEFAULT_DOLL_PRICE = 300;
export const MAX_ACCUMULATED_DAYS = 30;
export const MAX_SHOP_TRANSACTIONS = 100;
export const PENDING_CHECKOUT_STORAGE_KEY = "collector_shop_pending_checkout_v1";

const VALID_CARD_STYLES: RfidCardStyle[] = [
  "obsidian",
  "crimson",
  "champagne",
  "pearl",
];

const VALID_PAYMENT_METHODS: RfidPaymentMethod[] = [
  "nfc_uid",
  "nfc_generic",
  "usb_rfid",
  "ios_tag",
  "virtual_card",
];

export function createDefaultShopState(): OwnShopState {
  return {
    enabled: false,
    shopName: "Mi Tienda Propia",
    pointsBalance: 0,
    dailyPoints: DEFAULT_DAILY_POINTS,
    defaultDollPrice: DEFAULT_DOLL_PRICE,
    lastDailyClaimDate: null,
    streakDays: 0,
    linkedCard: null,
    requireLinkedCard: false,
    requirePhysicalRfid: false,
    acceptNonNdefTap: true,
    soundEnabled: true,
    transactions: [],
  };
}

export function normalizeRfidUid(raw: string): string {
  return (raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
}

export function maskRfidUid(uid: string): string {
  const clean = normalizeRfidUid(uid);
  if (!clean) return "••••";
  const compact = clean.replace(/[^A-Z0-9]/g, "");
  if (compact.length <= 4) return `•••• ${compact}`;
  return `•••• ${compact.slice(-4)}`;
}

export function generateCardToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function sanitizeDisplayStatusMap(
  raw: unknown,
): Record<string, DisplayStatus> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, DisplayStatus> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === "stored") {
      out[k] = "stored";
    }
  }
  return out;
}

export function sanitizeShopPricesMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) {
      out[k] = Math.min(1_000_000, Math.round(n));
    }
  }
  return out;
}

export function sanitizeLinkedCard(raw: unknown): LinkedRfidCard | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const uid = typeof obj.uid === "string" ? normalizeRfidUid(obj.uid) : "";
  if (!uid) return null;
  const style = VALID_CARD_STYLES.includes(obj.style as RfidCardStyle)
    ? (obj.style as RfidCardStyle)
    : "obsidian";
  return {
    uid,
    label:
      typeof obj.label === "string" && obj.label.trim()
        ? obj.label.trim().slice(0, 48)
        : "Tarjeta Collector",
    style,
    linkedAt:
      typeof obj.linkedAt === "string" && obj.linkedAt
        ? obj.linkedAt
        : new Date().toISOString(),
    iosToken:
      typeof obj.iosToken === "string" && obj.iosToken.trim()
        ? obj.iosToken.trim()
        : generateCardToken(),
  };
}

function sanitizeTransaction(raw: unknown, idx: number): ShopTransaction | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const type =
    t.type === "purchase" || t.type === "daily_claim" || t.type === "adjustment"
      ? t.type
      : null;
  if (!type) return null;

  const amount = Number(t.amount);
  const balanceAfter = Number(t.balanceAfter);
  if (!Number.isFinite(amount) || !Number.isFinite(balanceAfter)) return null;

  const items: ShopPurchaseItem[] | undefined = Array.isArray(t.items)
    ? t.items
        .filter((it): it is Record<string, unknown> =>
          Boolean(it && typeof it === "object"),
        )
        .map((it) => ({
          dollId: typeof it.dollId === "string" ? it.dollId : "",
          title: typeof it.title === "string" ? it.title : "Muñeca",
          price: Math.max(0, Math.round(Number(it.price) || 0)),
          cover: typeof it.cover === "string" ? it.cover : undefined,
        }))
        .filter((it) => Boolean(it.dollId))
    : undefined;

  return {
    id: typeof t.id === "string" && t.id ? t.id : `tx-${idx + 1}`,
    type,
    amount: Math.round(amount),
    balanceAfter: Math.max(0, Math.round(balanceAfter)),
    createdAt:
      typeof t.createdAt === "string" && t.createdAt
        ? t.createdAt
        : new Date().toISOString(),
    note: typeof t.note === "string" && t.note ? t.note : undefined,
    items: items && items.length > 0 ? items : undefined,
    paymentMethod: VALID_PAYMENT_METHODS.includes(
      t.paymentMethod as RfidPaymentMethod,
    )
      ? (t.paymentMethod as RfidPaymentMethod)
      : undefined,
    cardUid: typeof t.cardUid === "string" && t.cardUid ? t.cardUid : undefined,
    cardLabel:
      typeof t.cardLabel === "string" && t.cardLabel ? t.cardLabel : undefined,
  };
}

export function sanitizeShopState(raw: unknown): OwnShopState {
  const base = createDefaultShopState();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;

  const rawPoints = Number(obj.pointsBalance);
  const rawDaily = Number(obj.dailyPoints);
  const rawDefaultPrice = Number(obj.defaultDollPrice);
  const rawStreak = Number(obj.streakDays);

  const transactions = Array.isArray(obj.transactions)
    ? obj.transactions
        .map((tx, i) => sanitizeTransaction(tx, i))
        .filter((tx): tx is ShopTransaction => tx !== null)
        .slice(0, MAX_SHOP_TRANSACTIONS)
    : [];

  return {
    enabled: Boolean(obj.enabled),
    shopName:
      typeof obj.shopName === "string" && obj.shopName.trim()
        ? obj.shopName.trim().slice(0, 60)
        : base.shopName,
    pointsBalance:
      Number.isFinite(rawPoints) && rawPoints >= 0
        ? Math.min(10_000_000, Math.round(rawPoints))
        : base.pointsBalance,
    dailyPoints:
      Number.isFinite(rawDaily) && rawDaily >= 1
        ? Math.min(100_000, Math.round(rawDaily))
        : base.dailyPoints,
    defaultDollPrice:
      Number.isFinite(rawDefaultPrice) && rawDefaultPrice >= 0
        ? Math.min(1_000_000, Math.round(rawDefaultPrice))
        : base.defaultDollPrice,
    lastDailyClaimDate:
      typeof obj.lastDailyClaimDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(obj.lastDailyClaimDate)
        ? obj.lastDailyClaimDate
        : null,
    streakDays:
      Number.isFinite(rawStreak) && rawStreak >= 0
        ? Math.round(rawStreak)
        : 0,
    linkedCard: sanitizeLinkedCard(obj.linkedCard),
    requireLinkedCard: Boolean(obj.requireLinkedCard),
    requirePhysicalRfid: Boolean(obj.requirePhysicalRfid),
    acceptNonNdefTap:
      typeof obj.acceptNonNdefTap === "boolean"
        ? obj.acceptNonNdefTap
        : base.acceptNonNdefTap,
    soundEnabled:
      typeof obj.soundEnabled === "boolean"
        ? obj.soundEnabled
        : base.soundEnabled,
    transactions,
  };
}

/**
 * Local calendar YYYY-MM-DD key so daily points align with the user's real midnight, never UTC.
 */
export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Number of calendar days from fromKey to toKey (using noon UTC to avoid DST hour shifts).
 */
export function diffCalendarDays(fromKey: string, toKey: string): number {
  const parseNoonUtc = (key: string): number | null => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    return Date.UTC(y, mo - 1, d, 12, 0, 0, 0);
  };
  const a = parseNoonUtc(fromKey);
  const b = parseNoonUtc(toKey);
  if (a === null || b === null) return 0;
  return Math.round((b - a) / 86_400_000);
}

export interface DailyClaimInfo {
  canClaim: boolean;
  daysPending: number;
  pointsAvailable: number;
  isFirstClaim: boolean;
  nextStreak: number;
  msUntilNextDay: number;
}

export function computeDailyClaimInfo(
  shop: OwnShopState,
  now = new Date(),
): DailyClaimInfo {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0,
  );
  const msUntilNextDay = Math.max(0, nextMidnight.getTime() - now.getTime());

  if (!shop.lastDailyClaimDate) {
    return {
      canClaim: true,
      daysPending: 1,
      pointsAvailable: shop.dailyPoints,
      isFirstClaim: true,
      nextStreak: 1,
      msUntilNextDay,
    };
  }

  const todayKey = getLocalDateKey(now);
  const diff = diffCalendarDays(shop.lastDailyClaimDate, todayKey);

  if (diff <= 0) {
    return {
      canClaim: false,
      daysPending: 0,
      pointsAvailable: 0,
      isFirstClaim: false,
      nextStreak: shop.streakDays,
      msUntilNextDay,
    };
  }

  const daysPending = Math.min(diff, MAX_ACCUMULATED_DAYS);
  const nextStreak = diff === 1 ? shop.streakDays + 1 : 1;

  return {
    canClaim: true,
    daysPending,
    pointsAvailable: daysPending * shop.dailyPoints,
    isFirstClaim: false,
    nextStreak,
    msUntilNextDay,
  };
}

export function applyDailyPointsClaim(
  shop: OwnShopState,
  now = new Date(),
): { shop: OwnShopState; earnedPoints: number; daysClaimed: number } {
  const info = computeDailyClaimInfo(shop, now);
  if (!info.canClaim || info.pointsAvailable <= 0) {
    return { shop, earnedPoints: 0, daysClaimed: 0 };
  }

  const nextBalance = shop.pointsBalance + info.pointsAvailable;
  const todayKey = getLocalDateKey(now);

  const tx: ShopTransaction = {
    id: `claim-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
    type: "daily_claim",
    amount: info.pointsAvailable,
    balanceAfter: nextBalance,
    createdAt: now.toISOString(),
    note: info.isFirstClaim
      ? "Recompensa diaria inicial de Mi Tienda"
      : info.daysPending === 1
        ? `Puntos diarios (racha ${info.nextStreak} días)`
        : `${info.daysPending} días acumulados (+${shop.dailyPoints}/día)`,
  };

  return {
    shop: {
      ...shop,
      pointsBalance: nextBalance,
      lastDailyClaimDate: todayKey,
      streakDays: info.nextStreak,
      transactions: [tx, ...shop.transactions].slice(0, MAX_SHOP_TRANSACTIONS),
    },
    earnedPoints: info.pointsAvailable,
    daysClaimed: info.daysPending,
  };
}

export function getDollDisplayStatus(
  dollId: string,
  displayStatus: Record<string, DisplayStatus>,
): DisplayStatus {
  return displayStatus[dollId] === "stored" ? "stored" : "displayed";
}

export function getEffectiveDollPrice(
  dollId: string,
  shopPrices: Record<string, number>,
  defaultPrice: number,
): number {
  const custom = shopPrices[dollId];
  if (typeof custom === "number" && Number.isFinite(custom) && custom >= 0) {
    return Math.round(custom);
  }
  return Math.max(0, Math.round(defaultPrice));
}

export type PurchaseExecutionResult =
  | {
      ok: true;
      state: UserCollectionState;
      transaction: ShopTransaction;
    }
  | {
      ok: false;
      error: string;
    };

export function executeShopPurchase(
  state: UserCollectionState,
  items: ShopPurchaseItem[],
  payment: {
    method: RfidPaymentMethod;
    cardUid?: string;
    cardLabel?: string;
  },
  now = new Date(),
): PurchaseExecutionResult {
  if (!items.length) {
    return { ok: false, error: "No hay muñecas seleccionadas para comprar." };
  }

  const dedupedMap = new Map<string, ShopPurchaseItem>();
  for (const item of items) {
    if (!item.dollId || dedupedMap.has(item.dollId)) continue;
    if (!state.owned[item.dollId]) {
      return {
        ok: false,
        error: `"${item.title}" ya no pertenece a tu colección.`,
      };
    }
    if (getDollDisplayStatus(item.dollId, state.displayStatus) !== "stored") {
      return {
        ok: false,
        error: `"${item.title}" ya está expuesta fuera de la tienda.`,
      };
    }
    const price = getEffectiveDollPrice(
      item.dollId,
      state.shopPrices,
      state.shop.defaultDollPrice,
    );
    dedupedMap.set(item.dollId, {
      dollId: item.dollId,
      title: item.title,
      price,
      cover: item.cover,
    });
  }

  const cleanItems = [...dedupedMap.values()];
  if (!cleanItems.length) {
    return { ok: false, error: "No hay artículos válidos en la compra." };
  }

  const totalPrice = cleanItems.reduce((sum, item) => sum + item.price, 0);
  if (state.shop.pointsBalance < totalPrice) {
    return {
      ok: false,
      error: `Saldo insuficiente: necesitas ${formatPoints(totalPrice)} y tienes ${formatPoints(state.shop.pointsBalance)}.`,
    };
  }

  const nextDisplayStatus = { ...state.displayStatus };
  for (const item of cleanItems) {
    delete nextDisplayStatus[item.dollId];
  }

  const nextBalance = state.shop.pointsBalance - totalPrice;
  const transaction: ShopTransaction = {
    id: `buy-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
    type: "purchase",
    amount: -totalPrice,
    balanceAfter: nextBalance,
    createdAt: now.toISOString(),
    items: cleanItems,
    paymentMethod: payment.method,
    cardUid: payment.cardUid ? normalizeRfidUid(payment.cardUid) : undefined,
    cardLabel: payment.cardLabel,
    note:
      cleanItems.length === 1
        ? `Compra de ${cleanItems[0].title}`
        : `Compra de ${cleanItems.length} muñecas`,
  };

  return {
    ok: true,
    state: {
      ...state,
      displayStatus: nextDisplayStatus,
      shop: {
        ...state.shop,
        pointsBalance: nextBalance,
        transactions: [transaction, ...state.shop.transactions].slice(
          0,
          MAX_SHOP_TRANSACTIONS,
        ),
      },
    },
    transaction,
  };
}

export function formatPoints(points: number): string {
  const safe = Math.round(Number(points) || 0);
  return `${safe.toLocaleString("es-ES")} pts`;
}

export function formatCountdown(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours <= 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function getPaymentMethodLabel(method?: RfidPaymentMethod): string {
  switch (method) {
    case "nfc_uid":
      return "NFC / RFID Física";
    case "nfc_generic":
      return "Tarjeta Contactless NFC";
    case "usb_rfid":
      return "Lector RFID USB";
    case "ios_tag":
      return "Etiqueta NFC (URL)";
    case "virtual_card":
      return "Tarjeta Virtual Contactless";
    default:
      return "Tarjeta RFID";
  }
}

export interface PendingRfidCheckout {
  dollIds: string[];
  totalPrice: number;
  createdAt: number;
}

const PENDING_CHECKOUT_TTL_MS = 3 * 60 * 1000;

export function savePendingRfidCheckout(
  dollIds: string[],
  totalPrice: number,
): void {
  if (typeof window === "undefined") return;
  try {
    const payload: PendingRfidCheckout = {
      dollIds,
      totalPrice,
      createdAt: Date.now(),
    };
    window.localStorage.setItem(
      PENDING_CHECKOUT_STORAGE_KEY,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore storage errors
  }
}

export function loadPendingRfidCheckout(): PendingRfidCheckout | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingRfidCheckout>;
    if (
      !Array.isArray(parsed.dollIds) ||
      !parsed.dollIds.length ||
      typeof parsed.createdAt !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.createdAt > PENDING_CHECKOUT_TTL_MS) {
      window.localStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
      return null;
    }
    return {
      dollIds: parsed.dollIds.filter((x): x is string => typeof x === "string"),
      totalPrice: Number(parsed.totalPrice || 0),
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

export function clearPendingRfidCheckout(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
