import assert from "node:assert/strict";
import fs from "node:fs";
import Module, { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, "..");

function loadAdminModules() {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "bratz-admin-test-"));
  const files = [
    path.join(webDir, "src/types.ts"),
    path.join(webDir, "src/utils/collections.ts"),
    path.join(webDir, "src/utils/overrides.ts"),
    path.join(webDir, "src/lib/auth/adminAllowlist.ts"),
  ];
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    baseUrl: path.join(webDir, "src"),
    paths: {
      "@/*": ["*"],
    },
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
    "TypeScript compilation for admin test modules must succeed",
  );

  // Resolve "@/..." imports inside compiled CommonJS modules to outDir
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (request, parent, isMain, options) {
    if (typeof request === "string" && request.startsWith("@/")) {
      const mapped = path.join(outDir, request.slice(2));
      return origResolve.call(this, mapped, parent, isMain, options);
    }
    return origResolve.call(this, request, parent, isMain, options);
  };

  try {
    const req = createRequire(import.meta.url);
    const overridesMod = req(path.join(outDir, "utils/overrides.js"));
    const allowlistMod = req(path.join(outDir, "lib/auth/adminAllowlist.js"));
    return { outDir, overridesMod, allowlistMod };
  } finally {
    Module._resolveFilename = origResolve;
  }
}

const { outDir, overridesMod, allowlistMod } = loadAdminModules();

test.after(() => {
  fs.rmSync(outDir, { recursive: true, force: true });
});

function makeDoll(partial) {
  const id = partial.id;
  const src = partial.cover || `https://example.com/${id}_1.jpg`;
  const images = partial.images || [
    { src, thumb: src, name: `${id}_1.jpg`, provider: partial.source || "Archivo" },
  ];
  return {
    id,
    title: partial.title || `Doll ${id}`,
    brand: partial.brand ?? "Bratz",
    character: partial.character || "Cloe",
    line: partial.line || "Original",
    type: "Doll",
    year: partial.year ?? 2005,
    generation: partial.generation || "Classic",
    source: partial.source || "Archivo",
    badges: [],
    tags: [],
    url: "",
    folder: "",
    cover: images[0]?.src || "",
    hover: images[1]?.src || "",
    count: images.length,
    images,
    ...partial,
  };
}

function makeEmptyOv(dollId, patch = {}) {
  return {
    dollId,
    title: null,
    brand: null,
    character: null,
    line: null,
    type: null,
    year: null,
    generation: null,
    source: null,
    badges: null,
    hidden: false,
    mergedIntoId: null,
    mergeMode: null,
    variantLabel: null,
    coverOverride: null,
    extraImages: [],
    hiddenImageSrcs: [],
    customVariants: [],
    adminNotes: "",
    ...patch,
  };
}

test("isEmailInAdminAllowlist grants admin to koregfx@gmail.com and blocks others", () => {
  assert.equal(allowlistMod.isEmailInAdminAllowlist("koregfx@gmail.com", ""), true);
  assert.equal(allowlistMod.isEmailInAdminAllowlist("  KOREGFX@GMAIL.COM ", ""), true);
  assert.equal(allowlistMod.isEmailInAdminAllowlist("other@gmail.com", ""), false);
  assert.equal(
    allowlistMod.isEmailInAdminAllowlist("koregfx@gmail.com.evil.com", ""),
    false,
  );
  assert.equal(allowlistMod.isEmailInAdminAllowlist("", ""), false);
  assert.equal(allowlistMod.isEmailInAdminAllowlist(null, ""), false);
  assert.equal(
    allowlistMod.isEmailInAdminAllowlist("extra@example.com", "extra@example.com"),
    true,
  );
});

test("applyCatalogOverrides merges duplicate dolls into one card including child extraImages", () => {
  const baseA = makeDoll({
    id: "cloe-a",
    title: "Rock Angelz Cloe",
    source: "WikiA",
    images: [
      { src: "https://example.com/a1.jpg", name: "a1.jpg", provider: "WikiA" },
      { src: "https://example.com/a2.jpg", name: "a2.jpg", provider: "WikiA" },
    ],
  });
  const baseB = makeDoll({
    id: "cloe-b",
    title: "Rock Angelz Cloe (2005)",
    source: "WikiB",
    images: [
      { src: "https://example.com/b1.jpg", name: "b1.jpg", provider: "WikiB" },
    ],
  });

  const overrides = {
    "cloe-b": makeEmptyOv("cloe-b", {
      mergedIntoId: "cloe-a",
      mergeMode: "images",
      extraImages: [
        {
          src: "https://example.com/b_extra.jpg",
          name: "b_extra.jpg",
          provider: "WikiB",
        },
      ],
    }),
  };

  const result = overridesMod.applyCatalogOverrides([baseA, baseB], overrides, {
    variantDisplayMode: "grouped",
  });

  assert.equal(result.length, 1);
  assert.equal(result[0].id, "cloe-a");
  assert.equal(result[0].count, 4);
  assert.deepEqual(
    result[0].images.map((i) => i.src),
    [
      "https://example.com/a1.jpg",
      "https://example.com/a2.jpg",
      "https://example.com/b1.jpg",
      "https://example.com/b_extra.jpg",
    ],
  );
  assert.deepEqual(result[0].mergedChildIds, ["cloe-b"]);
});

test("applyCatalogOverrides handles custom variants and linked variants across grouped and separated modes", () => {
  const parent = makeDoll({
    id: "jade-main",
    title: "Formal Funk Jade",
    images: [{ src: "https://example.com/j_v1.jpg", name: "v1.jpg" }],
  });
  const linked = makeDoll({
    id: "jade-repro",
    title: "Formal Funk Jade Reproduction",
    images: [{ src: "https://example.com/j_repro.jpg", name: "repro.jpg" }],
  });

  const overrides = {
    "jade-main": makeEmptyOv("jade-main", {
      variantLabel: "V1 Original",
      customVariants: [
        {
          id: "var-eu",
          label: "Edición EU",
          displayBehavior: "auto",
          images: [{ src: "https://example.com/j_eu.jpg", name: "eu.jpg" }],
        },
      ],
    }),
    "jade-repro": makeEmptyOv("jade-repro", {
      mergedIntoId: "jade-main",
      mergeMode: "variant",
      variantLabel: "Reproducción",
    }),
  };

  const grouped = overridesMod.applyCatalogOverrides(
    [parent, linked],
    overrides,
    { variantDisplayMode: "grouped" },
  );
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].variants?.length, 3);
  assert.deepEqual(
    grouped[0].variants?.map((v) => v.label),
    ["V1 Original", "Reproducción", "Edición EU"],
  );
  assert.equal(grouped[0].count, 3);

  const separated = overridesMod.applyCatalogOverrides(
    [parent, linked],
    overrides,
    { variantDisplayMode: "separated" },
  );
  assert.equal(separated.length, 3);
  assert.deepEqual(
    separated.map((d) => d.id),
    ["jade-main", "jade-repro", "jade-main::var::var-eu"],
  );
  assert.equal(separated[0].siblingVariants?.length, 3);
  assert.equal(separated[2].isVirtualVariant, true);
});

test("findPotentialDuplicatePairs detects exact & near-duplicate dolls while skipping merged/hidden", () => {
  const items = [
    makeDoll({
      id: "yasmin-1",
      title: "Pretty 'N' Punk Yasmin",
      line: "Pretty N Punk",
      character: "Yasmin",
      source: "WikiA",
      images: [{ src: "https://example.com/y1.jpg", name: "1.jpg" }],
    }),
    makeDoll({
      id: "yasmin-2",
      title: "Pretty 'N' Punk Yasmin (2005)",
      line: "Pretty N Punk",
      character: "Yasmin",
      source: "WikiB",
      images: [
        { src: "https://example.com/y2a.jpg", name: "2a.jpg" },
        { src: "https://example.com/y2b.jpg", name: "2b.jpg" },
      ],
    }),
    makeDoll({
      id: "yasmin-merged",
      title: "Pretty N Punk Yasmin",
      line: "Pretty N Punk",
      character: "Yasmin",
    }),
    makeDoll({
      id: "sasha-1",
      title: "Pretty 'N' Punk Sasha",
      line: "Pretty N Punk",
      character: "Sasha",
    }),
  ];

  const overrides = {
    "yasmin-merged": makeEmptyOv("yasmin-merged", {
      mergedIntoId: "yasmin-2",
      mergeMode: "images",
    }),
  };

  const pairs = overridesMod.findPotentialDuplicatePairs(items, overrides, 50);
  assert.equal(pairs.length, 1);
  // Picks the richer 2-photo record as primary
  assert.equal(pairs[0].primary.id, "yasmin-2");
  assert.equal(pairs[0].duplicate.id, "yasmin-1");
  assert.equal(pairs[0].score, 100);
});


test("admin-created dolls survive override serialization and support editing, hiding and deletion", () => {
  const id = `${overridesMod.ADMIN_DOLL_PREFIX}test`;
  const record = makeEmptyOv(id, {
    title: "Nueva Cloe", brand: "Bratz", character: "Cloe", line: "Nueva línea", year: 2026,
    coverOverride: "https://example.com/new.jpg",
    extraImages: [{ src: "https://example.com/new.jpg", name: "new.jpg" }],
  });
  const saved = JSON.parse(JSON.stringify({ [id]: record }));
  const result = overridesMod.applyCatalogOverrides([], saved);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, id);
  assert.equal(result[0].title, "Nueva Cloe");
  assert.equal(result[0].brand, "Bratz");
  assert.equal(result[0].year, 2026);
  assert.equal(result[0].cover, record.coverOverride);
  assert.equal(result[0].images.length, 1);
  assert.equal(overridesMod.applyCatalogOverrides([], { [id]: { ...record, title: null } })[0].title, "Muñeca sin nombre");
  assert.equal(overridesMod.applyCatalogOverrides([], { [id]: { ...record, title: "Cloe editada" } })[0].title, "Cloe editada");
  assert.deepEqual(overridesMod.applyCatalogOverrides([], { [id]: { ...record, hidden: true } }), []);
  assert.deepEqual(overridesMod.applyCatalogOverrides([], {}), []);
  assert.deepEqual(overridesMod.applyCatalogOverrides([], { orphan: makeEmptyOv("orphan", { title: "Not a new doll" }) }), []);
});

test("admin-created dolls participate in merges and variants without duplicating cards or photos", () => {
  const id = `${overridesMod.ADMIN_DOLL_PREFIX}parent`;
  const child = makeDoll({ id: "child" });
  const parent = makeEmptyOv(id, { title: "Nueva muñeca", brand: "Bratz", customVariants: [{ id: "v1", label: "Variante", images: [{ src: "https://example.com/variant.jpg", name: "variant.jpg" }], displayBehavior: "separated" }] });
  const overrides = { [id]: parent, child: makeEmptyOv("child", { mergedIntoId: id, mergeMode: "images" }) };
  const result = overridesMod.applyCatalogOverrides([child], overrides);
  assert.equal(result.length, 2);
  const main = result.find((item) => item.id === id);
  assert.ok(main);
  assert.equal(main.images.filter((image) => image.src === child.images[0].src).length, 1);
  assert.ok(result.some((item) => item.isVirtualVariant));
  const included = overridesMod.includeAdminCreatedDolls([child], overrides);
  assert.equal(overridesMod.includeAdminCreatedDolls(included, overrides).length, 2);
});


test("gallery removal hides catalog entries while preserving their edits and supports restoration", () => {
  const item = makeDoll({ id: "gallery-doll" });
  const original = makeEmptyOv(item.id, { title: "Edited title", extraImages: [{ src: "https://example.com/extra.jpg", name: "extra" }] });
  const removed = overridesMod.buildGalleryRemovalOverride(item, { [item.id]: original });
  assert.equal(removed.hidden, true);
  assert.equal(removed.title, original.title);
  assert.deepEqual(removed.extraImages, original.extraImages);
  assert.equal(original.hidden, false);
  assert.deepEqual(overridesMod.applyCatalogOverrides([item], { [item.id]: removed }), []);
  assert.equal(overridesMod.applyCatalogOverrides([item], { [item.id]: { ...removed, hidden: false } }).length, 1);
  assert.equal(overridesMod.buildGalleryRemovalOverride(item, {}).dollId, item.id);
});

test("removing a virtual version preserves the main doll and other versions", () => {
  const parent = makeDoll({ id: "parent" });
  const variants = ["v1", "v2"].map((id) => ({ id, label: id, images: [{ src: `https://example.com/${id}.jpg`, name: id }], displayBehavior: "separated" }));
  const original = makeEmptyOv(parent.id, { customVariants: variants });
  const virtual = { ...parent, id: "parent::var::v1", variantGroupId: parent.id, isVirtualVariant: true };
  const removed = overridesMod.buildGalleryRemovalOverride(virtual, { parent: original });
  assert.equal(removed.dollId, parent.id);
  assert.equal(removed.hidden, false);
  assert.deepEqual(removed.customVariants.map((variant) => variant.id), ["v2"]);
  assert.equal(original.customVariants.length, 2);
  const result = overridesMod.applyCatalogOverrides([parent], { parent: removed });
  assert.ok(result.some((item) => item.id === parent.id));
  assert.ok(result.some((item) => item.id === "parent::var::v2"));
  assert.equal(result.some((item) => item.id === virtual.id), false);
});
