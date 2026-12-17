import test from "node:test";
import assert from "node:assert/strict";
import { reviewUpdates } from "../src/utils/catalogUpdates.ts";

test("Compara catálogo y lote sin modificar los originales", () => {
  const catalog = Object.freeze([{ title: "Chloé!", brand: "Bratz", year: 2020 }]);
  const rows = reviewUpdates("CHLOE | bratz\nChloe|Bratz|2025\nChloé\tBratz\t2025\nJade|Bratz||https://example.org", catalog);
  assert.deepEqual(rows.map(row => row.duplicate), [true, false, true, false]);
  assert.equal(rows[3].year, null);
  assert.equal(rows[3].url, "https://example.org");
});

test("Rechaza filas inválidas sin bloquear una corrección posterior", () => {
  const rows = reviewUpdates("Jade|Bratz|202x\nJade|Bratz||javascript:void(0)\nJade\nJade|Bratz", []);
  assert.ok(rows.slice(0, 3).every(row => row.reason));
  assert.equal(rows[3].duplicate, false);
  assert.throws(() => reviewUpdates("Jade|Bratz\n".repeat(501), []));
  assert.throws(() => reviewUpdates(" ", []));
});
