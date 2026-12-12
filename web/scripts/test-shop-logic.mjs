import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, "..");

function loadTsUtils() {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "bratz-shop-test-"));
  const files = [
    path.join(webDir, "src/types.ts"),
    path.join(webDir, "src/utils/collections.ts"),
    path.join(webDir, "src/utils/shop.ts"),
    path.join(webDir, "src/utils/catalog.ts"),
  ];
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    esModuleInterop: true,
    strict: true,
    skipLibCheck: true,
    outDir,
    rootDir: path.join(webDir, "src"),
  });
  const emitRes = program.emit();
  assert.equal(
    emitRes.emitSkipped,
    false,
    "TypeScript compilation for test modules must succeed",
  );

  const req = createRequire(import.meta.url);
  const shopMod = req(path.join(outDir, "utils/shop.js"));
  const catalogMod = req(path.join(outDir, "utils/catalog.js"));

  return {
    outDir,
    shopMod,
    catalogMod,
  };
}

const { outDir, shopMod, catalogMod } = loadTsUtils();

test.after(() => {
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("getLocalDateKey and diffCalendarDays across month, year and DST transitions", () => {
  const d1 = new Date(2026, 2, 28, 23, 30, 0); // March 28 (pre-EU DST)
  const d2 = new Date(2026, 2, 30, 0, 15, 0); // March 30 (post-EU DST)
  assert.equal(shopMod.getLocalDateKey(d1), "2026-03-28");
  assert.equal(shopMod.getLocalDateKey(d2), "2026-03-30");
  assert.equal(shopMod.diffCalendarDays("2026-03-28", "2026-03-30"), 2);

  // Month and year boundary
  assert.equal(shopMod.diffCalendarDays("2026-12-31", "2027-01-01"), 1);
  assert.equal(shopMod.diffCalendarDays("2026-02-28", "2026-03-03"), 3);
});

test("computeDailyClaimInfo handles first claim, same-day block, accrual, 30-day cap, streak & future clock skew", () => {
  const base = shopMod.createDefaultShopState();
  const day1 = new Date(2026, 4, 10, 14, 0, 0);

  // First claim ever
  const first = shopMod.computeDailyClaimInfo(base, day1);
  assert.equal(first.canClaim, true);
  assert.equal(first.daysPending, 1);
  assert.equal(first.pointsAvailable, 100);
  assert.equal(first.isFirstClaim, true);
  assert.equal(first.nextStreak, 1);

  // Same day blocked
  const claimedToday = {
    ...base,
    lastDailyClaimDate: "2026-05-10",
    streakDays: 3,
  };
  const sameDay = shopMod.computeDailyClaimInfo(
    claimedToday,
    new Date(2026, 4, 10, 23, 59, 0),
  );
  assert.equal(sameDay.canClaim, false);
  assert.equal(sameDay.pointsAvailable, 0);
  assert.equal(sameDay.nextStreak, 3);

  // Consecutive next day increments streak
  const nextDay = shopMod.computeDailyClaimInfo(
    claimedToday,
    new Date(2026, 4, 11, 8, 0, 0),
  );
  assert.equal(nextDay.canClaim, true);
  assert.equal(nextDay.daysPending, 1);
  assert.equal(nextDay.nextStreak, 4);

  // 3-day gap accrues 3x points and resets streak to 1
  const threeDays = shopMod.computeDailyClaimInfo(
    claimedToday,
    new Date(2026, 4, 13, 9, 0, 0),
  );
  assert.equal(threeDays.canClaim, true);
  assert.equal(threeDays.daysPending, 3);
  assert.equal(threeDays.pointsAvailable, 300);
  assert.equal(threeDays.nextStreak, 1);

  // 45-day gap is capped at MAX_ACCUMULATED_DAYS (30)
  const capRes = shopMod.computeDailyClaimInfo(
    claimedToday,
    new Date(2026, 5, 24, 9, 0, 0),
  );
  assert.equal(capRes.canClaim, true);
  assert.equal(capRes.daysPending, 30);
  assert.equal(capRes.pointsAvailable, 3000);

  // Future date clock skew blocked safely
  const futureRes = shopMod.computeDailyClaimInfo(
    claimedToday,
    new Date(2026, 4, 9, 12, 0, 0),
  );
  assert.equal(futureRes.canClaim, false);
  assert.equal(futureRes.pointsAvailable, 0);
});

test("applyDailyPointsClaim updates balance, date, streak and appends transaction", () => {
  const base = {
    ...shopMod.createDefaultShopState(),
    enabled: true,
    dailyPoints: 150,
    pointsBalance: 200,
    lastDailyClaimDate: "2026-06-01",
    streakDays: 2,
  };
  const now = new Date(2026, 6, 2, 10, 30, 0);
  // Wait: month 6 in JS Date is July! Let's use 2026, 5, 2 for June 2
  const june2 = new Date(2026, 5, 2, 10, 30, 0);
  const res = shopMod.applyDailyPointsClaim(base, june2);
  assert.equal(res.earnedPoints, 150);
  assert.equal(res.daysClaimed, 1);
  assert.equal(res.shop.pointsBalance, 350);
  assert.equal(res.shop.lastDailyClaimDate, "2026-06-02");
  assert.equal(res.shop.streakDays, 3);
  assert.equal(res.shop.transactions.length, 1);
  assert.equal(res.shop.transactions[0].type, "daily_claim");
  assert.equal(res.shop.transactions[0].amount, 150);
  assert.equal(res.shop.transactions[0].balanceAfter, 350);
});

test("executeShopPurchase handles single, multi-doll cart and validation rejections", () => {
  const baseState = catalogMod.parseUserState(null, ["Cloe"], ["Bratz"]);
  const state = {
    ...baseState,
    owned: { d1: true, d2: true, d3: true },
    displayStatus: { d1: "stored", d2: "stored" }, // d3 is displayed
    shopPrices: { d1: 250, d2: 400 },
    shop: {
      ...baseState.shop,
      enabled: true,
      pointsBalance: 700,
      defaultDollPrice: 300,
    },
  };

  // Reject unowned doll
  const unownedRes = shopMod.executeShopPurchase(
    state,
    [{ dollId: "d999", title: "Unknown", price: 100 }],
    { method: "virtual_card" },
  );
  assert.equal(unownedRes.ok, false);

  // Reject non-stored (already displayed) doll
  const displayedRes = shopMod.executeShopPurchase(
    state,
    [{ dollId: "d3", title: "Ya expuesta", price: 300 }],
    { method: "virtual_card" },
  );
  assert.equal(displayedRes.ok, false);

  // Reject insufficient points when cart exceeds balance (even if UI passed lower price!)
  const richCartRes = shopMod.executeShopPurchase(
    { ...state, shop: { ...state.shop, pointsBalance: 500 } },
    [
      { dollId: "d1", title: "Doll 1", price: 1 },
      { dollId: "d2", title: "Doll 2", price: 1 },
    ],
    { method: "nfc_uid", cardUid: "04:AA:BB:CC" },
  );
  assert.equal(richCartRes.ok, false);

  // Single purchase succeeds
  const singleRes = shopMod.executeShopPurchase(
    state,
    [{ dollId: "d1", title: "Bratz Cloe", price: 250 }],
    { method: "nfc_uid", cardUid: "04:aa:bb:cc", cardLabel: "Mi Tarjeta" },
  );
  assert.equal(singleRes.ok, true);
  assert.equal(singleRes.state.shop.pointsBalance, 450);
  assert.equal(singleRes.state.displayStatus.d1, undefined);
  assert.equal(singleRes.state.displayStatus.d2, "stored");
  assert.equal(singleRes.transaction.amount, -250);
  assert.equal(singleRes.transaction.cardUid, "04:AA:BB:CC");

  // Multi-doll purchase succeeds (d1 + d2 = 650 <= 700)
  const multiRes = shopMod.executeShopPurchase(
    state,
    [
      { dollId: "d1", title: "Bratz Cloe", price: 250 },
      { dollId: "d2", title: "Bratz Jade", price: 400 },
    ],
    { method: "virtual_card" },
  );
  assert.equal(multiRes.ok, true);
  assert.equal(multiRes.state.shop.pointsBalance, 50);
  assert.equal(Object.keys(multiRes.state.displayStatus).length, 0);
  assert.equal(multiRes.transaction.items.length, 2);
});

test("parseUserState preserves backward compatibility with legacy JSON", () => {
  const legacy = {
    owned: { "bratz-1": true },
    wish: { "bratz-2": true },
    fav: {},
    notes: { "bratz-1": "Completa" },
    goals: [],
    activeGoalId: "goal-all",
    customCovers: {},
    customDolls: [],
  };
  const parsed = catalogMod.parseUserState(legacy, ["Cloe"], ["Bratz"]);
  assert.deepEqual(parsed.owned, { "bratz-1": true });
  assert.deepEqual(parsed.displayStatus, {});
  assert.deepEqual(parsed.shopPrices, {});
  assert.equal(parsed.shop.enabled, false);
  assert.equal(parsed.shop.pointsBalance, 0);
  assert.equal(parsed.shop.dailyPoints, 100);
  assert.equal(parsed.shop.defaultDollPrice, 300);
});

test("normalizeRfidUid and maskRfidUid format card IDs cleanly", () => {
  assert.equal(shopMod.normalizeRfidUid("  04:a1:b2:c3  "), "04:A1:B2:C3");
  assert.equal(shopMod.maskRfidUid("04:a1:b2:c3"), "•••• B2C3");
  assert.equal(shopMod.maskRfidUid("AB12"), "•••• AB12");
  assert.equal(shopMod.maskRfidUid(""), "••••");
});

test("executeShopPurchase and executeShopReturn record explicit rotation dates & logs only on deliberate shop actions", () => {
  const baseState = catalogMod.parseUserState(null, ["Cloe"], ["Bratz"]);
  const state = {
    ...baseState,
    owned: { d1: true, d2: true, d3: true },
    displayStatus: { d1: "stored", d2: "stored" }, // d3 displayed
    shopPrices: { d1: 200, d2: 300, d3: 250 },
    shop: {
      ...baseState.shop,
      enabled: true,
      pointsBalance: 1000,
    },
  };

  // Manual displayStatus change does NOT modify dollRotation or rotationLog
  const manualState = {
    ...state,
    displayStatus: { ...state.displayStatus, d3: "stored" },
  };
  assert.deepEqual(manualState.dollRotation, {});
  assert.equal(manualState.shop.rotationLog.length, 0);

  // Purchase d1 explicitly logs purchase timestamp & count
  const tBuy = new Date("2026-12-01T12:00:00.000Z");
  const buyRes = shopMod.executeShopPurchase(
    state,
    [{ dollId: "d1", title: "Bratz Cloe", price: 200 }],
    { method: "virtual_card" },
    tBuy,
  );
  assert.equal(buyRes.ok, true);
  assert.equal(buyRes.state.dollRotation.d1.lastPurchasedAt, tBuy.toISOString());
  assert.equal(buyRes.state.dollRotation.d1.purchaseCount, 1);
  assert.equal(buyRes.state.dollRotation.d1.returnCount, 0);
  assert.equal(buyRes.state.shop.rotationLog.length, 1);
  assert.equal(buyRes.state.shop.rotationLog[0].type, "purchase");

  // Returning already-stored or unowned doll is rejected
  const badStored = shopMod.executeShopReturn(
    buyRes.state,
    [{ dollId: "d2", title: "Guardada", price: 300 }],
  );
  assert.equal(badStored.ok, false);
  const badUnowned = shopMod.executeShopReturn(
    buyRes.state,
    [{ dollId: "d999", title: "No mía", price: 100 }],
  );
  assert.equal(badUnowned.ok, false);

  // Explicit return of d1 moves it back to stored & records return timestamp without touching points
  const tReturn = new Date("2026-12-10T18:00:00.000Z");
  const retRes = shopMod.executeShopReturn(
    buyRes.state,
    [{ dollId: "d1", title: "Bratz Cloe", price: 200 }],
    "Vuelve al almacén",
    tReturn,
  );
  assert.equal(retRes.ok, true);
  assert.equal(retRes.state.displayStatus.d1, "stored");
  assert.equal(retRes.state.shop.pointsBalance, 800);
  assert.equal(retRes.state.dollRotation.d1.lastPurchasedAt, tBuy.toISOString());
  assert.equal(retRes.state.dollRotation.d1.lastReturnedAt, tReturn.toISOString());
  assert.equal(retRes.state.dollRotation.d1.purchaseCount, 1);
  assert.equal(retRes.state.dollRotation.d1.returnCount, 1);
  assert.equal(retRes.transaction.type, "return");
  assert.equal(retRes.transaction.amount, 0);
  assert.equal(retRes.state.shop.rotationLog.length, 2);
  assert.equal(retRes.state.shop.rotationLog[0].type, "return");
});

test("resolveEffectiveDollRotation backfills legacy shop transactions without double-counting", () => {
  const legacyTx = {
    id: "buy-legacy-1",
    type: "purchase",
    amount: -300,
    balanceAfter: 500,
    createdAt: "2026-11-15T10:00:00.000Z",
    items: [{ dollId: "d1", title: "Legacy Doll", price: 300 }],
  };
  const merged = shopMod.resolveEffectiveDollRotation(
    {
      d2: {
        lastPurchasedAt: "2026-12-01T10:00:00.000Z",
        lastReturnedAt: null,
        purchaseCount: 1,
        returnCount: 0,
      },
    },
    {
      transactions: [
        legacyTx,
        {
          id: "buy-d2-1",
          type: "purchase",
          amount: -300,
          balanceAfter: 200,
          createdAt: "2026-12-01T10:00:00.000Z",
          items: [{ dollId: "d2", title: "D2", price: 300 }],
        },
      ],
      rotationLog: [
        {
          id: "buy-d2-1",
          type: "purchase",
          createdAt: "2026-12-01T10:00:00.000Z",
          items: [{ dollId: "d2", title: "D2", price: 300 }],
        },
      ],
    },
  );

  assert.equal(merged.d1.lastPurchasedAt, "2026-11-15T10:00:00.000Z");
  assert.equal(merged.d1.purchaseCount, 1);
  // d2 event existed in both transactions & rotationLog with same id+type+createdAt -> count remains 1
  assert.equal(merged.d2.purchaseCount, 1);
});

test("buildWeightedStoredPool and pickWeightedStoredDoll prioritize never-exited and longest-waiting dolls", () => {
  const now = new Date("2026-12-12T12:00:00.000Z");
  const storedItems = [
    { id: "recent" },
    { id: "older" },
    { id: "never" },
  ];
  const rotation = {
    recent: {
      lastPurchasedAt: "2026-12-01T12:00:00.000Z",
      lastReturnedAt: "2026-12-10T12:00:00.000Z", // 2 days waiting
      purchaseCount: 1,
      returnCount: 1,
    },
    older: {
      lastPurchasedAt: "2026-10-01T12:00:00.000Z",
      lastReturnedAt: "2026-11-01T12:00:00.000Z", // 41 days waiting
      purchaseCount: 1,
      returnCount: 1,
    },
  };

  const pool = shopMod.buildWeightedStoredPool(storedItems, rotation, now);
  assert.equal(pool.length, 3);
  assert.equal(pool[0].item.id, "never");
  assert.equal(pool[1].item.id, "older");
  assert.equal(pool[2].item.id, "recent");
  assert.ok(pool[0].weight > pool[1].weight);
  assert.ok(pool[1].weight > pool[2].weight);

  const probSum = pool.reduce((s, e) => s + e.probability, 0);
  assert.ok(Math.abs(probSum - 1) < 1e-9);

  // Deterministic rng picks
  assert.equal(
    shopMod.pickWeightedStoredDoll(pool, { rng: () => 0 }).item.id,
    "never",
  );
  assert.equal(
    shopMod.pickWeightedStoredDoll(pool, { rng: () => 0.999999 }).item.id,
    "recent",
  );

  // Exclude IDs behavior + full fallback when all excluded
  const withoutNever = shopMod.pickWeightedStoredDoll(pool, {
    excludeIds: new Set(["never"]),
    rng: () => 0,
  });
  assert.equal(withoutNever.item.id, "older");

  const fallbackAllExcluded = shopMod.pickWeightedStoredDoll(pool, {
    excludeIds: new Set(["never", "older", "recent"]),
    rng: () => 0,
  });
  assert.equal(fallbackAllExcluded.item.id, "never");
});

test("parseUserState sanitizes dollRotation and shop.rotationLog cleanly", () => {
  const parsed = catalogMod.parseUserState(
    {
      owned: { d1: true },
      dollRotation: {
        d1: {
          lastPurchasedAt: "2026-12-01T10:00:00.000Z",
          lastReturnedAt: "not-a-date",
          purchaseCount: 3,
          returnCount: -5,
        },
        badEmpty: { purchaseCount: 0, returnCount: 0 },
      },
      shop: {
        enabled: true,
        rotationLog: [
          {
            id: "r1",
            type: "return",
            createdAt: "2026-12-05T10:00:00.000Z",
            items: [{ dollId: "d1", title: "Cloe", price: 300 }],
          },
          {
            id: "r-bad",
            type: "invalid_type",
            createdAt: "2026-12-05T10:00:00.000Z",
            items: [{ dollId: "d1", title: "Cloe", price: 300 }],
          },
        ],
      },
    },
    ["Cloe"],
    ["Bratz"],
  );

  assert.equal(parsed.dollRotation.d1.purchaseCount, 3);
  assert.equal(parsed.dollRotation.d1.returnCount, 0);
  assert.equal(parsed.dollRotation.d1.lastReturnedAt, null);
  assert.equal(parsed.dollRotation.badEmpty, undefined);
  assert.equal(parsed.shop.rotationLog.length, 1);
  assert.equal(parsed.shop.rotationLog[0].id, "r1");
});
