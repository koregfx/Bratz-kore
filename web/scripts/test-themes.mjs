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

function loadThemeModules() {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "bratz-themes-test-"));
  const files = [
    path.join(webDir, "src/types.ts"),
    path.join(webDir, "src/utils/themes.ts"),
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
    "TypeScript compilation for theme test modules must succeed",
  );

  const req = createRequire(import.meta.url);
  return {
    outDir,
    themesMod: req(path.join(outDir, "utils/themes.js")),
    catalogMod: req(path.join(outDir, "utils/catalog.js")),
  };
}

const { outDir, themesMod, catalogMod } = loadThemeModules();

test.after(() => {
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("APP_THEMES provides 10 unique themes (7 light, 3 dark) with valid hex palettes", () => {
  assert.equal(themesMod.APP_THEMES.length, 10);
  assert.equal(themesMod.LIGHT_THEMES.length, 7);
  assert.equal(themesMod.DARK_THEMES.length, 3);

  const ids = new Set();
  const hexRx = /^#[0-9a-f]{6}$/i;
  for (const t of themesMod.APP_THEMES) {
    assert.ok(!ids.has(t.id), `Duplicate theme id: ${t.id}`);
    ids.add(t.id);
    assert.ok(t.name.length > 0);
    assert.ok(t.shortName.length > 0);
    assert.ok(t.tagline.length > 0);
    assert.match(t.bgPage, hexRx);
    assert.match(t.bgSurface, hexRx);
    assert.match(t.bgCard, hexRx);
    assert.match(t.ink, hexRx);
    assert.match(t.accent, hexRx);
    assert.match(t.accentSoft, hexRx);
  }
});

test("normalizeThemeAccent supports all 10 themes, migrates legacy aliases, and falls back safely", () => {
  for (const t of themesMod.APP_THEMES) {
    assert.equal(themesMod.normalizeThemeAccent(t.id), t.id);
  }
  assert.equal(themesMod.normalizeThemeAccent("  OBSIDIAN "), "obsidian");
  assert.equal(themesMod.normalizeThemeAccent("bratz"), "crimson");
  assert.equal(themesMod.normalizeThemeAccent("monster"), "violet");
  assert.equal(themesMod.normalizeThemeAccent("neon"), "teal");
  assert.equal(themesMod.normalizeThemeAccent("unknown-theme"), "crimson");
  assert.equal(themesMod.normalizeThemeAccent(null), "crimson");
  assert.equal(themesMod.getThemeDefinition("cyber-teal").mode, "dark");
});

test("sanitizePreferences preserves all new light & dark themes and legacy aliases", () => {
  for (const id of [
    "crimson",
    "y2k-pink",
    "violet",
    "teal",
    "matcha",
    "amber",
    "slate",
    "obsidian",
    "monster-night",
    "cyber-teal",
  ]) {
    const prefs = catalogMod.sanitizePreferences({ themeAccent: id });
    assert.equal(prefs.themeAccent, id);
  }

  assert.equal(
    catalogMod.sanitizePreferences({ themeAccent: "bratz" }).themeAccent,
    "crimson",
  );
  assert.equal(
    catalogMod.sanitizePreferences({ themeAccent: "monster" }).themeAccent,
    "violet",
  );
  assert.equal(
    catalogMod.sanitizePreferences({ themeAccent: "neon" }).themeAccent,
    "teal",
  );
  assert.equal(
    catalogMod.sanitizePreferences({ themeAccent: "invalid" }).themeAccent,
    "crimson",
  );
});
