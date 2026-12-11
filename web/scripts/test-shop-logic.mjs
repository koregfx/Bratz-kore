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
