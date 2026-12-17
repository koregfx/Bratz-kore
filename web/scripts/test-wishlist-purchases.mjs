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
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "bratz-wl-test-"));
  const files = [
    path.join(webDir, "src/types.ts"),
    path.join(webDir, "src/utils/collections.ts"),
    path.join(webDir, "src/utils/shop.ts"),
    path.join(webDir, "src/utils/purchases.ts"),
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
    "TypeScript compilation for wishlist/purchases tests must succeed",
  );

  const req = createRequire(import.meta.url);
  return {
    outDir,
    purchasesMod: req(path.join(outDir, "utils/purchases.js")),
    catalogMod: req(path.join(outDir, "utils/catalog.js")),
  };
}

const { outDir, purchasesMod, catalogMod } = loadTsUtils();

test.after(() => {
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("sanitizeWishlistMetaMap, sanitizePurchasesList & sanitizeMonthlyBudget sanitize safely", () => {
  const meta = purchasesMod.sanitizeWishlistMetaMap({
    d1: { priority: "grail", targetPrice: 49.995, link: "www.vinted.es/item/1" },
    d2: { priority: "invalid", targetPrice: -5, link: "" },
  });
  assert.equal(meta.d1.priority, "grail");
  assert.equal(meta.d1.targetPrice, 50);
  assert.equal(meta.d1.link, "https://www.vinted.es/item/1");
  assert.equal(meta.d2.priority, "medium");
  assert.equal(meta.d2.targetPrice, null);

  const purchases = purchasesMod.sanitizePurchasesList([
    {
      id: "p1",
      title: "Bratz Cloe",
      price: 35.5,
      purchaseDate: "2026-11-12",
      store: "Vinted",
    },
    {
      id: "p2",
      title: "Bratz Jade",
      price: 42,
      purchaseDate: "2026-12-02",
      store: "Wallapop",
    },
    { id: "bad", title: "   ", price: 10 },
  ]);
  assert.equal(purchases.length, 2);
  assert.equal(purchases[0].id, "p2"); // sorted newest first
  assert.equal(purchases[1].id, "p1");

  assert.equal(purchasesMod.sanitizeMonthlyBudget(120.456), 120.46);
  assert.equal(purchasesMod.sanitizeMonthlyBudget(-10), null);
  assert.equal(purchasesMod.sanitizeMonthlyBudget(""), null);
});

test("formatCurrency formats integer and decimal EUR cleanly", () => {
  assert.equal(purchasesMod.formatCurrency(35), "35 €");
  assert.equal(purchasesMod.formatCurrency(34.5), "34,50 €");
  assert.equal(purchasesMod.formatCurrency(42.99, "USD"), "$42,99");
});

test("computeYearlyPurchaseSummary aggregates 12 months, averages and top stores", () => {
  const list = purchasesMod.sanitizePurchasesList([
    { id: "a", title: "Cloe", price: 30, purchaseDate: "2026-01-05", store: "Vinted" },
    { id: "b", title: "Jade", price: 50, purchaseDate: "2026-01-20", store: "Vinted" },
    { id: "c", title: "Sasha", price: 40, purchaseDate: "2026-12-01", store: "Amazon" },
    { id: "d", title: "Yasmin", price: 90, purchaseDate: "2025-12-10", store: "eBay" },
  ]);

  const summary2026 = purchasesMod.computeYearlyPurchaseSummary(list, 2026);
  assert.equal(summary2026.months.length, 12);
  assert.equal(summary2026.yearCount, 3);
  assert.equal(summary2026.yearTotal, 120);
  assert.equal(summary2026.avgPrice, 40);
  assert.equal(summary2026.maxMonthSpend, 80);
  assert.equal(summary2026.months[0].count, 2);
  assert.equal(summary2026.months[0].totalSpent, 80);
  assert.equal(summary2026.months[11].count, 1);
  assert.equal(summary2026.months[11].totalSpent, 40);
  assert.equal(summary2026.topStores[0].store, "Vinted");
  assert.equal(summary2026.topStores[0].total, 80);

  const years = purchasesMod.getAvailablePurchaseYears(list, 2026);
  assert.deepEqual(years, [2026, 2025]);
});

test("parseUserState maintains backward compatibility without wishlistMeta/purchases/monthlyBudget", () => {
  const legacy = {
    owned: { d1: true },
    wish: { d2: true },
    fav: {},
    notes: {},
    goals: [],
    activeGoalId: "goal-all",
    customCovers: {},
    customDolls: [],
  };
  const parsed = catalogMod.parseUserState(legacy, ["Cloe"], ["Bratz"]);
  assert.deepEqual(parsed.wishlistMeta, {});
  assert.deepEqual(parsed.purchases, []);
  assert.equal(parsed.monthlyBudget, null);
});

test("parsePurchasePriceInput parses dot, comma, grouped thousands, and rejects invalid/negative values", () => {
  assert.equal(purchasesMod.parsePurchasePriceInput("35"), 35);
  assert.equal(purchasesMod.parsePurchasePriceInput("35,50"), 35.5);
  assert.equal(purchasesMod.parsePurchasePriceInput("35.50"), 35.5);
  assert.equal(purchasesMod.parsePurchasePriceInput(" 42,99 € "), 42.99);
  assert.equal(purchasesMod.parsePurchasePriceInput("1.250,50"), 1250.5);
  assert.equal(purchasesMod.parsePurchasePriceInput("1,250.50"), 1250.5);
  assert.equal(purchasesMod.parsePurchasePriceInput("0"), 0);
  assert.equal(purchasesMod.parsePurchasePriceInput(""), null);
  assert.equal(purchasesMod.parsePurchasePriceInput("   "), null);
  assert.equal(purchasesMod.parsePurchasePriceInput("-5"), null);
  assert.equal(purchasesMod.parsePurchasePriceInput("abc"), null);
  assert.equal(purchasesMod.parsePurchasePriceInput("2500000"), 1_000_000);
});

test("getRelativeDateKey handles today, yesterday, and month/year rollover", () => {
  const janFirst = new Date(2026, 0, 1, 14, 30, 0);
  assert.equal(purchasesMod.getRelativeDateKey(0, janFirst), "2026-01-01");
  assert.equal(purchasesMod.getRelativeDateKey(-1, janFirst), "2025-12-31");
  const marFirst = new Date(2026, 2, 1, 9, 0, 0);
  assert.equal(purchasesMod.getRelativeDateKey(-1, marFirst), "2026-02-28");
});

test("getMergedStoreOptions preserves presets, deduplicates case-insensitively, and appends frequent custom stores", () => {
  const list = purchasesMod.sanitizePurchasesList([
    { id: "1", title: "A", price: 20, purchaseDate: "2026-10-01", store: "vinted" },
    { id: "2", title: "B", price: 25, purchaseDate: "2026-10-02", store: "Mercadillo" },
    { id: "3", title: "C", price: 30, purchaseDate: "2026-10-03", store: "Mercadillo" },
    { id: "4", title: "D", price: 35, purchaseDate: "2026-10-04", store: "AliExpress" },
    { id: "5", title: "E", price: 40, purchaseDate: "2026-10-05", store: "Todocoleccion" },
    { id: "6", title: "F", price: 45, purchaseDate: "2026-10-06", store: "Vinted" },
    { id: "7", title: "G", price: 50, purchaseDate: "2026-10-07", store: "Fnac" },
    { id: "8", title: "H", price: 55, purchaseDate: "2026-10-08", store: "El Corte Inglés" },
  ]);

  const merged = purchasesMod.getMergedStoreOptions(list, purchasesMod.STORE_PRESETS, 3);
  assert.deepEqual(merged.slice(0, purchasesMod.STORE_PRESETS.length), purchasesMod.STORE_PRESETS);
  assert.equal(merged.length, purchasesMod.STORE_PRESETS.length + 3);
  assert.equal(merged[purchasesMod.STORE_PRESETS.length], "Mercadillo");
  assert.ok(!merged.includes("vinted"));
});

test("Shelf preferences retain separate views, lighting and rotation", () => {
  const shelves = { collection: "list", wishlist: "3d", lit: false, angle: -54 };
  assert.deepEqual(catalogMod.sanitizePreferences({ shelves }).shelves, shelves);
  assert.deepEqual(catalogMod.sanitizePreferences({}).shelves, {
    collection: "shelf", wishlist: "shelf", lit: true, angle: -36,
  });
  assert.deepEqual(catalogMod.sanitizePreferences({
    shelves: { collection: "poster", wishlist: "list", angle: 90 },
  }).shelves, { collection: "shelf", wishlist: "shelf", lit: true, angle: 62 });
});
