import type {
  DisplayStatus,
  DollRotationStats,
  LinkedRfidCard,
  OwnShopState,
  RfidCardStyle,
  RfidPaymentMethod,
  ShopPurchaseItem,
  ShopRotationEvent,
  ShopTransaction,
  UserCollectionState,
} from "../types";

export const DEFAULT_DAILY_POINTS = 100;
export const DEFAULT_DOLL_PRICE = 300;
export const MAX_ACCUMULATED_DAYS = 30;
export const MAX_SHOP_TRANSACTIONS = 250;
export const MAX_ROTATION_LOG = 500;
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
    rotationLog: [],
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

function parseValidIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function sanitizeShopPurchaseItems(raw: unknown): ShopPurchaseItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((it): it is Record<string, unknown> =>
      Boolean(it && typeof it === "object"),
    )
    .map((it) => ({
      dollId: typeof it.dollId === "string" ? it.dollId : "",
      title: typeof it.title === "string" ? it.title : "Muñeca",
      price: Math.max(0, Math.round(Number(it.price) || 0)),
      cover: typeof it.cover === "string" ? it.cover : undefined,
    }))
    .filter((it) => Boolean(it.dollId));
}

function sanitizeTransaction(raw: unknown, idx: number): ShopTransaction | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const type =
    t.type === "purchase" ||
    t.type === "return" ||
    t.type === "daily_claim" ||
    t.type === "adjustment"
      ? t.type
      : null;
  if (!type) return null;

  const amount = Number(t.amount);
  const balanceAfter = Number(t.balanceAfter);
  if (!Number.isFinite(amount) || !Number.isFinite(balanceAfter)) return null;

  const items = sanitizeShopPurchaseItems(t.items);

  return {
    id: typeof t.id === "string" && t.id ? t.id : `tx-${idx + 1}`,
    type,
    amount: Math.round(amount),
    balanceAfter: Math.max(0, Math.round(balanceAfter)),
    createdAt:
      parseValidIsoTimestamp(t.createdAt) || new Date().toISOString(),
    note: typeof t.note === "string" && t.note ? t.note : undefined,
    items: items.length > 0 ? items : undefined,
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

function sanitizeRotationEvent(
  raw: unknown,
  idx: number,
): ShopRotationEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const type =
    obj.type === "purchase" || obj.type === "return" ? obj.type : null;
  if (!type) return null;
  const items = sanitizeShopPurchaseItems(obj.items);
  if (!items.length) return null;
  const createdAt = parseValidIsoTimestamp(obj.createdAt);
  if (!createdAt) return null;
  return {
    id: typeof obj.id === "string" && obj.id ? obj.id : `rot-${idx + 1}`,
    type,
    createdAt,
    items,
    note: typeof obj.note === "string" && obj.note ? obj.note : undefined,
  };
}

export function sanitizeRotationLog(raw: unknown): ShopRotationEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((ev, i) => sanitizeRotationEvent(ev, i))
    .filter((ev): ev is ShopRotationEvent => ev !== null)
    .slice(0, MAX_ROTATION_LOG);
}

export function sanitizeDollRotationEntry(
  raw: unknown,
): DollRotationStats | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const lastPurchasedAt = parseValidIsoTimestamp(obj.lastPurchasedAt);
  const lastReturnedAt = parseValidIsoTimestamp(obj.lastReturnedAt);
  const rawPurchases = Number(obj.purchaseCount);
  const rawReturns = Number(obj.returnCount);
  const purchaseCount =
    Number.isFinite(rawPurchases) && rawPurchases > 0
      ? Math.round(rawPurchases)
      : 0;
  const returnCount =
    Number.isFinite(rawReturns) && rawReturns > 0 ? Math.round(rawReturns) : 0;

  if (
    !lastPurchasedAt &&
    !lastReturnedAt &&
    purchaseCount === 0 &&
    returnCount === 0
  ) {
    return null;
  }

  return {
    lastPurchasedAt,
    lastReturnedAt,
    purchaseCount,
    returnCount,
  };
}

export function sanitizeDollRotationMap(
  raw: unknown,
): Record<string, DollRotationStats> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, DollRotationStats> = {};
  for (const [dollId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!dollId) continue;
    const clean = sanitizeDollRotationEntry(val);
    if (clean) out[dollId] = clean;
  }
  return out;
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

  const rotationLog = sanitizeRotationLog(obj.rotationLog);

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
    rotationLog,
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

  const nowIso = now.toISOString();
  const nextDisplayStatus = { ...state.displayStatus };
  const nextDollRotation = { ...state.dollRotation };
  for (const item of cleanItems) {
    delete nextDisplayStatus[item.dollId];
    const prevRot = nextDollRotation[item.dollId];
    nextDollRotation[item.dollId] = {
      lastPurchasedAt: nowIso,
      lastReturnedAt: prevRot?.lastReturnedAt ?? null,
      purchaseCount: (prevRot?.purchaseCount ?? 0) + 1,
      returnCount: prevRot?.returnCount ?? 0,
    };
  }

  const nextBalance = state.shop.pointsBalance - totalPrice;
  const txId = `buy-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
  const note =
    cleanItems.length === 1
      ? `Compra de ${cleanItems[0].title}`
      : `Compra de ${cleanItems.length} muñecas`;

  const transaction: ShopTransaction = {
    id: txId,
    type: "purchase",
    amount: -totalPrice,
    balanceAfter: nextBalance,
    createdAt: nowIso,
    items: cleanItems,
    paymentMethod: payment.method,
    cardUid: payment.cardUid ? normalizeRfidUid(payment.cardUid) : undefined,
    cardLabel: payment.cardLabel,
    note,
  };

  const rotationEvent: ShopRotationEvent = {
    id: txId,
    type: "purchase",
    createdAt: nowIso,
    items: cleanItems,
    note,
  };

  return {
    ok: true,
    state: {
      ...state,
      displayStatus: nextDisplayStatus,
      dollRotation: nextDollRotation,
      shop: {
        ...state.shop,
        pointsBalance: nextBalance,
        transactions: [transaction, ...state.shop.transactions].slice(
          0,
          MAX_SHOP_TRANSACTIONS,
        ),
        rotationLog: [rotationEvent, ...state.shop.rotationLog].slice(
          0,
          MAX_ROTATION_LOG,
        ),
      },
    },
    transaction,
  };
}

export type ReturnExecutionResult =
  | {
      ok: true;
      state: UserCollectionState;
      transaction: ShopTransaction;
      event: ShopRotationEvent;
      returnedIds: string[];
    }
  | {
      ok: false;
      error: string;
    };

export function executeShopReturn(
  state: UserCollectionState,
  items: ShopPurchaseItem[],
  note?: string,
  now = new Date(),
): ReturnExecutionResult {
  if (!items.length) {
    return {
      ok: false,
      error: "No hay muñecas seleccionadas para devolver al almacén.",
    };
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
    if (getDollDisplayStatus(item.dollId, state.displayStatus) !== "displayed") {
      return {
        ok: false,
        error: `"${item.title}" ya está guardada en el almacén.`,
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
    return { ok: false, error: "No hay artículos válidos para devolver." };
  }

  const nowIso = now.toISOString();
  const nextDisplayStatus = { ...state.displayStatus };
  const nextDollRotation = { ...state.dollRotation };

  for (const item of cleanItems) {
    nextDisplayStatus[item.dollId] = "stored";
    const prevRot = nextDollRotation[item.dollId];
    nextDollRotation[item.dollId] = {
      lastPurchasedAt: prevRot?.lastPurchasedAt ?? null,
      lastReturnedAt: nowIso,
      purchaseCount: prevRot?.purchaseCount ?? 0,
      returnCount: (prevRot?.returnCount ?? 0) + 1,
    };
  }

  const cleanNote =
    note?.trim() ||
    (cleanItems.length === 1
      ? `Devuelta al almacén: ${cleanItems[0].title}`
      : `Devueltas al almacén: ${cleanItems.length} muñecas`);
  const eventId = `ret-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;

  const event: ShopRotationEvent = {
    id: eventId,
    type: "return",
    createdAt: nowIso,
    items: cleanItems,
    note: cleanNote,
  };

  const transaction: ShopTransaction = {
    id: eventId,
    type: "return",
    amount: 0,
    balanceAfter: state.shop.pointsBalance,
    createdAt: nowIso,
    items: cleanItems,
    note: cleanNote,
  };

  return {
    ok: true,
    state: {
      ...state,
      displayStatus: nextDisplayStatus,
      dollRotation: nextDollRotation,
      shop: {
        ...state.shop,
        transactions: [transaction, ...state.shop.transactions].slice(
          0,
          MAX_SHOP_TRANSACTIONS,
        ),
        rotationLog: [event, ...state.shop.rotationLog].slice(
          0,
          MAX_ROTATION_LOG,
        ),
      },
    },
    transaction,
    event,
    returnedIds: cleanItems.map((it) => it.dollId),
  };
}

function parseIsoMs(iso?: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function pickLatestIso(
  a?: string | null,
  b?: string | null,
): string | null {
  const msA = parseIsoMs(a);
  const msB = parseIsoMs(b);
  if (msA === null && msB === null) return null;
  if (msA === null) return new Date(msB!).toISOString();
  if (msB === null) return new Date(msA).toISOString();
  return new Date(Math.max(msA, msB)).toISOString();
}

/**
 * Combines per-doll rotation stats with historical shop rotationLog / transactions
 * so pre-existing purchases also count toward rotation metrics without double-counting.
 */
export function resolveEffectiveDollRotation(
  dollRotation: Record<string, DollRotationStats>,
  shop: Pick<OwnShopState, "transactions" | "rotationLog">,
): Record<string, DollRotationStats> {
  const out: Record<string, DollRotationStats> = {};
  for (const [id, entry] of Object.entries(dollRotation || {})) {
    out[id] = {
      lastPurchasedAt: entry.lastPurchasedAt ?? null,
      lastReturnedAt: entry.lastReturnedAt ?? null,
      purchaseCount: Math.max(0, Math.round(entry.purchaseCount || 0)),
      returnCount: Math.max(0, Math.round(entry.returnCount || 0)),
    };
  }

  const seenEvents = new Set<string>();
  const derived: Record<
    string,
    {
      lastPurchasedAt: string | null;
      lastReturnedAt: string | null;
      purchaseCount: number;
      returnCount: number;
    }
  > = {};

  const ingestEvent = (
    id: string,
    type: "purchase" | "return",
    createdAt: string,
    items?: ShopPurchaseItem[],
  ) => {
    if (!items || !items.length) return;
    const dedupKey = `${type}:${id}:${createdAt}`;
    if (seenEvents.has(dedupKey)) return;
    seenEvents.add(dedupKey);
    const validIso = parseValidIsoTimestamp(createdAt);
    if (!validIso) return;
    for (const item of items) {
      if (!item.dollId) continue;
      if (!derived[item.dollId]) {
        derived[item.dollId] = {
          lastPurchasedAt: null,
          lastReturnedAt: null,
          purchaseCount: 0,
          returnCount: 0,
        };
      }
      if (type === "purchase") {
        derived[item.dollId].lastPurchasedAt = pickLatestIso(
          derived[item.dollId].lastPurchasedAt,
          validIso,
        );
        derived[item.dollId].purchaseCount += 1;
      } else {
        derived[item.dollId].lastReturnedAt = pickLatestIso(
          derived[item.dollId].lastReturnedAt,
          validIso,
        );
        derived[item.dollId].returnCount += 1;
      }
    }
  };

  for (const ev of shop.rotationLog || []) {
    ingestEvent(ev.id, ev.type, ev.createdAt, ev.items);
  }
  for (const tx of shop.transactions || []) {
    if (tx.type === "purchase" || tx.type === "return") {
      ingestEvent(tx.id, tx.type, tx.createdAt, tx.items);
    }
  }

  for (const [dollId, d] of Object.entries(derived)) {
    const cur = out[dollId];
    out[dollId] = {
      lastPurchasedAt: pickLatestIso(cur?.lastPurchasedAt, d.lastPurchasedAt),
      lastReturnedAt: pickLatestIso(cur?.lastReturnedAt, d.lastReturnedAt),
      purchaseCount: Math.max(cur?.purchaseCount ?? 0, d.purchaseCount),
      returnCount: Math.max(cur?.returnCount ?? 0, d.returnCount),
    };
  }

  return out;
}

export interface DollStorageWaitInfo {
  lastPurchasedAt: string | null;
  lastReturnedAt: string | null;
  purchaseCount: number;
  returnCount: number;
  referenceAt: string | null;
  referenceSource: "returned" | "purchased" | "never";
  daysWaiting: number | null;
}

export function computeStorageWaitInfo(
  dollId: string,
  rotationMap: Record<string, DollRotationStats>,
  now = new Date(),
): DollStorageWaitInfo {
  const stats = rotationMap[dollId];
  const lastPurchasedAt = stats?.lastPurchasedAt ?? null;
  const lastReturnedAt = stats?.lastReturnedAt ?? null;
  const purchaseCount = stats?.purchaseCount ?? 0;
  const returnCount = stats?.returnCount ?? 0;

  const purchasedMs = parseIsoMs(lastPurchasedAt);
  const returnedMs = parseIsoMs(lastReturnedAt);

  let referenceAt: string | null = null;
  let referenceSource: "returned" | "purchased" | "never" = "never";
  let referenceMs: number | null = null;

  if (
    returnedMs !== null &&
    (purchasedMs === null || returnedMs >= purchasedMs)
  ) {
    referenceAt = lastReturnedAt;
    referenceSource = "returned";
    referenceMs = returnedMs;
  } else if (purchasedMs !== null) {
    referenceAt = lastPurchasedAt;
    referenceSource = "purchased";
    referenceMs = purchasedMs;
  }

  const daysWaiting =
    referenceMs !== null
      ? Math.max(0, (now.getTime() - referenceMs) / 86_400_000)
      : null;

  return {
    lastPurchasedAt,
    lastReturnedAt,
    purchaseCount,
    returnCount,
    referenceAt,
    referenceSource,
    daysWaiting,
  };
}

export interface WeightedStoredDollEntry<T extends { id: string }> {
  item: T;
  wait: DollStorageWaitInfo;
  effectiveDays: number;
  weight: number;
  probability: number;
}

export function buildWeightedStoredPool<T extends { id: string }>(
  storedItems: T[],
  rotationMap: Record<string, DollRotationStats>,
  now = new Date(),
): WeightedStoredDollEntry<T>[] {
  if (!storedItems.length) return [];

  const withWait = storedItems.map((item) => ({
    item,
    wait: computeStorageWaitInfo(item.id, rotationMap, now),
  }));

  let maxTrackedDays = 0;
  for (const entry of withWait) {
    if (
      entry.wait.daysWaiting !== null &&
      entry.wait.daysWaiting > maxTrackedDays
    ) {
      maxTrackedDays = entry.wait.daysWaiting;
    }
  }
  const neverPriorityDays = Math.max(maxTrackedDays + 30, 60);

  const weighted = withWait.map(({ item, wait }) => {
    const effectiveDays =
      wait.daysWaiting === null ? neverPriorityDays : wait.daysWaiting;
    const weight = 1 + effectiveDays;
    return {
      item,
      wait,
      effectiveDays,
      weight,
      probability: 0,
    };
  });

  const totalWeight = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  for (const entry of weighted) {
    entry.probability = totalWeight > 0 ? entry.weight / totalWeight : 0;
  }

  weighted.sort((a, b) => {
    const aNever = a.wait.daysWaiting === null ? 1 : 0;
    const bNever = b.wait.daysWaiting === null ? 1 : 0;
    if (aNever !== bNever) return bNever - aNever;
    return b.effectiveDays - a.effectiveDays;
  });

  return weighted;
}

export function pickWeightedStoredDoll<T extends { id: string }>(
  pool: WeightedStoredDollEntry<T>[],
  options?: { excludeIds?: Set<string>; rng?: () => number },
): WeightedStoredDollEntry<T> | null {
  if (!pool.length) return null;
  let candidates = options?.excludeIds?.size
    ? pool.filter((entry) => !options.excludeIds!.has(entry.item.id))
    : pool;
  if (!candidates.length) {
    candidates = pool;
  }

  const total = candidates.reduce((sum, entry) => sum + entry.weight, 0);
  if (total <= 0) return candidates[0] || null;

  const rawRoll = (options?.rng ?? Math.random)();
  const clamped = Math.min(Math.max(Number(rawRoll) || 0, 0), 0.999999999999);
  const target = clamped * total;

  let acc = 0;
  for (const entry of candidates) {
    acc += entry.weight;
    if (target < acc) return entry;
  }
  return candidates[candidates.length - 1] || null;
}

export function compareByStorageWait(
  aId: string,
  bId: string,
  rotationMap: Record<string, DollRotationStats>,
  now = new Date(),
): number {
  const waitA = computeStorageWaitInfo(aId, rotationMap, now);
  const waitB = computeStorageWaitInfo(bId, rotationMap, now);
  if (waitA.daysWaiting === null && waitB.daysWaiting === null) return 0;
  if (waitA.daysWaiting === null) return -1;
  if (waitB.daysWaiting === null) return 1;
  return waitB.daysWaiting - waitA.daysWaiting;
}

export function formatStorageWaitLabel(wait: DollStorageWaitInfo): string {
  if (wait.referenceSource === "never" || wait.daysWaiting === null) {
    return "Nunca ha salido";
  }
  const days = Math.floor(wait.daysWaiting);
  if (days <= 0) {
    return wait.referenceSource === "returned" ? "Devuelta hoy" : "Salió hoy";
  }
  if (days === 1) return "1 día sin salir";
  return `${days} días sin salir`;
}

export function formatShortDateEs(iso?: string | null): string {
  const ms = parseIsoMs(iso);
  if (ms === null) return "";
  return new Date(ms).toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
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
