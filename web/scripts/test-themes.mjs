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

test("APP_THEMES provides 12 unique themes (8 light, 4 dark) with valid hex palettes and distinct personality tokens", () => {
  assert.equal(themesMod.APP_THEMES.length, 12);
  assert.equal(themesMod.LIGHT_THEMES.length, 8);
  assert.equal(themesMod.DARK_THEMES.length, 4);

  const ids = new Set();
  const fonts = new Set();
  const radii = new Set();
  const borders = new Set();
  const hexRx = /^#[0-9a-f]{6}$/i;
  for (const t of themesMod.APP_THEMES) {
    assert.ok(!ids.has(t.id), `Duplicate theme id: ${t.id}`);
    ids.add(t.id);
    assert.ok(t.name.length > 0);
    assert.ok(t.shortName.length > 0);
    assert.ok(t.tagline.length > 0);
    assert.ok(t.styleLabel.length > 0, `Missing styleLabel for ${t.id}`);
    assert.ok(t.fontLabel.length > 0, `Missing fontLabel for ${t.id}`);
    assert.ok(t.previewFont.length > 0, `Missing previewFont for ${t.id}`);
    assert.ok(t.previewRadius.length > 0, `Missing previewRadius for ${t.id}`);
    assert.ok(t.previewPillRadius.length > 0, `Missing previewPillRadius for ${t.id}`);
    assert.ok(t.previewBorder.length > 0, `Missing previewBorder for ${t.id}`);
    assert.ok(t.previewShadow.length > 0, `Missing previewShadow for ${t.id}`);
    fonts.add(t.previewFont);
    radii.add(t.previewRadius);
    borders.add(t.previewBorder);
    assert.match(t.bgPage, hexRx);
    assert.match(t.bgSurface, hexRx);
    assert.match(t.bgCard, hexRx);
    assert.match(t.ink, hexRx);
    assert.match(t.accent, hexRx);
    assert.match(t.accentSoft, hexRx);
  }

  assert.ok(fonts.size >= 6, `Expected at least 6 unique preview fonts, got ${fonts.size}`);
  assert.ok(radii.size >= 5, `Expected at least 5 unique preview radii, got ${radii.size}`);
  assert.ok(borders.size >= 3, `Expected at least 3 unique preview border styles, got ${borders.size}`);
});

test("globals.css defines all 12 theme blocks and structural personality tokens", () => {
  const css = fs.readFileSync(path.join(webDir, "src/app/globals.css"), "utf8");
  for (const t of themesMod.APP_THEMES) {
    assert.ok(
      css.includes(`[data-theme="${t.id}"]`),
      `Missing [data-theme="${t.id}"] selector in globals.css`,
    );
  }
  for (const token of [
    "--border-w",
    "--radius-btn",
    "--card-title-font",
    "--page-bg-image",
  ]) {
    assert.ok(css.includes(token), `Missing CSS token ${token} in globals.css`);
  }
});

test("normalizeThemeAccent supports all 12 themes, migrates legacy aliases, and falls back safely", () => {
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
    "orbit",
    "orbit-night",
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

test("newest releases first even with legacy saved sorting", () => {
  assert.equal(catalogMod.sanitizePreferences({}).defaultSort, "year-desc");
  assert.equal(catalogMod.sanitizePreferences({ defaultSort: "title-asc" }).defaultSort, "year-desc");
  const dolls = [
    { title: "B" }, { title: "Y", year: 2012 }, { title: "Z", year: 2001 },
    { title: "A", year: null }, { title: "C", year: 2012 },
  ];
  assert.equal(catalogMod.sanitizePreferences({ defaultSort: "year-asc" }).defaultSort, "year-desc");
  assert.deepEqual(dolls.sort(catalogMod.newestFirst).map((d) => d.title), ["C", "Y", "Z", "A", "B"]);
  assert.deepEqual(dolls.sort(catalogMod.compareReleaseYear).map((d) => d.title), ["Z", "C", "Y", "A", "B"]);
});

test("doll search matches unordered fragments and typos without changing years", () => {
  const title = catalogMod.norm("Sweet Dreamz Pajama Party (First Edition) Kumi V1 2005");
  for (const query of ["kumi dream", "Dreamz Kúmi", "kumi   paj", "kimu dreamz", "kumi dreams", "kummi dream"]) {
    assert.ok(catalogMod.dollMatcher(catalogMod.norm(query))(title), query);
  }
  for (const query of ["kumi 2006", "jade dream", "kumi winter", "kumi v2"]) {
    assert.equal(catalogMod.dollMatcher(query)(title), false, query);
  }
});
