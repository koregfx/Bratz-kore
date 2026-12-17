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

function loadImageSearchModules() {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "bratz-imgsearch-test-"));
  const files = [
    path.join(webDir, "src/types.ts"),
    path.join(webDir, "src/utils/imageSearch.ts"),
    path.join(webDir, "src/lib/imageSearch/netSafety.ts"),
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
    "TypeScript compilation for image search test modules must succeed",
  );

  const req = createRequire(import.meta.url);
  const imageSearchMod = req(path.join(outDir, "utils/imageSearch.js"));
  const netSafetyMod = req(path.join(outDir, "lib/imageSearch/netSafety.js"));

  return {
    outDir,
    imageSearchMod,
    netSafetyMod,
  };
}

const { outDir, imageSearchMod, netSafetyMod } = loadImageSearchModules();

test.after(() => {
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("buildDollImageQuery deduplicates metadata, skips generic buckets, and applies presets", () => {
  const q1 = imageSearchMod.buildDollImageQuery({
    brand: "Bratz",
    title: "Bratz What'z In My Closet (with Dana)",
    character: "Dana",
    line: "Accesorios - Playsets",
    year: 2026,
  });
  assert.equal(q1, "Bratz What'z In My Closet (with Dana) doll");

  const q2 = imageSearchMod.buildDollImageQuery({
    brand: "Bratz",
    title: "Cloe",
    character: "Cloe",
    line: "Slumber Party",
    year: 2003,
  });
  assert.equal(q2, "Bratz Cloe Slumber Party doll");

  const playsetQ = imageSearchMod.buildDollImageQuery({
    brand: "Monster High",
    title: "Coffin Bean Playset",
    character: "Otros",
    line: "General",
  });
  assert.equal(playsetQ, "Monster High Coffin Bean Playset");

  assert.equal(
    imageSearchMod.buildDollImageQuery(
      { brand: "Bratz", title: "Sasha", line: "Tokyo A Go-Go" },
      "nib",
    ),
    "Bratz Sasha Tokyo A Go-Go doll in box",
  );
  assert.equal(
    imageSearchMod.buildDollImageQuery(
      { brand: "Bratz", title: "Jade", line: "Rock Angelz", year: 2005 },
      "year",
    ),
    "Bratz Jade Rock Angelz doll 2005",
  );
});

test("buildExternalSearchLaunchers produces valid Google, social, and marketplace URLs", () => {
  const launchers = imageSearchMod.buildExternalSearchLaunchers(
    "Bratz Cloe Rock Angelz doll",
  );
  const byId = new Map(launchers.map((l) => [l.id, l]));
  assert.ok(byId.get("google-images")?.url.includes("udm=2"));
  assert.ok(
    byId.get("google-instagram")?.url.includes("site%3Ainstagram.com"),
  );
  assert.ok(
    byId.get("google-pinterest")?.url.includes("site%3Apinterest.com"),
  );
  assert.ok(byId.get("google-tiktok")?.url.includes("site%3Atiktok.com"));
  assert.ok(byId.get("pinterest")?.url.startsWith("https://www.pinterest.com/"));
  assert.ok(byId.get("reddit")?.url.includes("type=media"));
  assert.ok(byId.get("bluesky")?.url.startsWith("https://bsky.app/search"));
  assert.ok(byId.get("ebay")?.url.startsWith("https://www.ebay.com/"));
});

test("resolveBrandSearchTargets maps known brands and falls back cleanly", () => {
  const bratz = imageSearchMod.resolveBrandSearchTargets("Bratz", "Cloe");
  assert.equal(bratz.wikis[0].host, "bratz.fandom.com");
  assert.ok(bratz.subreddits.includes("Bratz"));

  const mh = imageSearchMod.resolveBrandSearchTargets(
    undefined,
    "Monster High Draculaura",
  );
  assert.equal(mh.wikis[0].host, "monsterhigh.fandom.com");
  assert.ok(mh.subreddits.includes("MonsterHigh"));

  const rh = imageSearchMod.resolveBrandSearchTargets("Rainbow High", "Sunny");
  assert.equal(rh.wikis[0].host, "rainbow-high.fandom.com");

  const unknown = imageSearchMod.resolveBrandSearchTargets(
    "Colección Custom",
    "Muñeca vintage",
  );
  assert.equal(unknown.wikis.length, 2);
  assert.deepEqual(unknown.subreddits, ["Dolls"]);
});

test("classifyImageDomain, isLikelyJunkImageUrl, and dedupeAndRankImageResults", () => {
  const ig = imageSearchMod.classifyImageDomain(
    "https://www.instagram.com/p/C9xyz/",
    "Google",
  );
  assert.equal(ig.isSocial, true);
  assert.equal(ig.socialLabel, "Instagram");
  assert.equal(ig.displaySource, "Instagram (Google)");

  const pin = imageSearchMod.classifyImageDomain(
    "https://i.pinimg.com/564x/ab/cd/ef.jpg",
  );
  assert.equal(pin.isSocial, true);
  assert.equal(pin.displaySource, "Pinterest");

  assert.equal(
    imageSearchMod.isLikelyJunkImageUrl("https://example.com/logo.svg"),
    true,
  );
  assert.equal(
    imageSearchMod.isLikelyJunkImageUrl("https://example.com/favicon.ico"),
    true,
  );
  assert.equal(
    imageSearchMod.isLikelyJunkImageUrl("data:image/png;base64,AAA"),
    true,
  );
  assert.equal(
    imageSearchMod.isLikelyJunkImageUrl("https://cdn.example.com/doll.webp"),
    false,
  );

  const ranked = imageSearchMod.dedupeAndRankImageResults(
    [
      {
        id: "f1",
        imageUrl:
          "https://static.wikia.nocookie.net/bratz/images/a/a1/Cloe.jpg/revision/latest?cb=123",
        thumbUrl: "https://static.wikia.nocookie.net/bratz/images/a/a1/Cloe.jpg",
        title: "Bratz Cloe Slumber Party",
        sourceName: "Bratz Wiki",
        sourceId: "fandom",
        platformCategory: "wikis",
        width: 800,
        height: 1000,
      },
      {
        id: "f2-dup",
        imageUrl:
          "https://static.wikia.nocookie.net/bratz/images/a/a1/Cloe.jpg/revision/latest/scale-to-width-down/400?cb=456",
        thumbUrl: "https://static.wikia.nocookie.net/bratz/images/a/a1/Cloe.jpg",
        title: "Bratz Cloe Slumber Party",
        sourceName: "Bratz Wiki",
        sourceId: "fandom",
        platformCategory: "wikis",
        width: 400,
        height: 500,
      },
      {
        id: "tiny",
        imageUrl: "https://example.com/tiny.jpg",
        thumbUrl: "https://example.com/tiny.jpg",
        title: "Tiny Cloe",
        sourceName: "Web",
        sourceId: "serper",
        platformCategory: "google",
        width: 80,
        height: 80,
      },
      {
        id: "r1",
        imageUrl: "https://i.redd.it/cloe-shelf.jpg",
        thumbUrl: "https://i.redd.it/cloe-shelf.jpg",
        title: "My Bratz Cloe Slumber Party",
        sourceName: "r/Bratz",
        sourceId: "reddit",
        platformCategory: "social",
        width: 900,
        height: 1200,
      },
    ],
    "Bratz Cloe Slumber Party",
    "all",
  );

  assert.equal(ranked.length, 2);
  assert.notEqual(ranked[0].sourceId, ranked[1].sourceId);
});

test("isPrivateOrReservedIp and assertSafePublicUrl block SSRF targets and allow public hosts", async () => {
  assert.equal(netSafetyMod.isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("10.20.30.40"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("172.16.0.1"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("192.168.1.5"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("100.64.0.1"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("::1"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("::"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("fc00::1"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("fe80::1"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("::ffff:7f00:1"), true);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("::ffff:a9fe:a9fe"), true);

  assert.equal(netSafetyMod.isPrivateOrReservedIp("8.8.8.8"), false);
  assert.equal(netSafetyMod.isPrivateOrReservedIp("172.32.0.1"), false);
  assert.equal(
    netSafetyMod.isPrivateOrReservedIp("2606:4700:4700::1111"),
    false,
  );

  await assert.rejects(() =>
    netSafetyMod.assertSafePublicUrl("http://localhost:3000/img.png"),
  );
  await assert.rejects(() =>
    netSafetyMod.assertSafePublicUrl("http://metadata.google.internal/"),
  );
  await assert.rejects(() =>
    netSafetyMod.assertSafePublicUrl("file:///etc/passwd"),
  );
  await assert.rejects(() =>
    netSafetyMod.assertSafePublicUrl("https://user:pass@example.com/a.jpg"),
  );
  await assert.rejects(() =>
    netSafetyMod.assertSafePublicUrl("https://rebind.example.com/a.jpg", async () => [
      { address: "127.0.0.1", family: 4 },
    ]),
  );

  const safe = await netSafetyMod.assertSafePublicUrl(
    "https://cdn.example.com/doll.jpg",
    async () => [{ address: "93.184.216.34", family: 4 }],
  );
  assert.equal(safe.hostname, "cdn.example.com");
});

test("extractImagesFromHtml extracts OG, Twitter, JSON-LD and img tags cleanly", () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Bratz Cloe Archive</title>
        <meta property="og:image" content="/images/og-cloe.jpg" />
        <meta name="twitter:image" content="https://cdn.example.com/tw-cloe.webp" />
        <script type="application/ld+json">
          {
            "@type": "Product",
            "image": [
              "https://cdn.example.com/ld-1.png",
              { "@type": "ImageObject", "url": "https://cdn.example.com/ld-2.jpg" }
            ]
          }
        </script>
      </head>
      <body>
        <img src="/pixel.gif" width="1" height="1" alt="tracker" />
        <img src="/logo.svg" alt="site logo" />
        <img data-src="/gallery/cloe-box.jpg" alt="Cloe in box" />
        <img src="https://cdn.example.com/tw-cloe.webp" alt="duplicate" />
      </body>
    </html>
  `;

  const res = netSafetyMod.extractImagesFromHtml(
    html,
    "https://dolls.example.com/items/cloe",
  );
  assert.equal(res.pageTitle, "Bratz Cloe Archive");
  assert.deepEqual(
    res.images.map((i) => i.url),
    [
      "https://dolls.example.com/images/og-cloe.jpg",
      "https://cdn.example.com/tw-cloe.webp",
      "https://cdn.example.com/ld-1.png",
      "https://cdn.example.com/ld-2.jpg",
      "https://dolls.example.com/gallery/cloe-box.jpg",
    ],
  );
});

test("YouLoveIt limits external searches and identifies the provider by hostname", () => {
  const link = imageSearchMod.buildExternalSearchLaunchers("Bratz Jade").find(l => l.id === "youloveit");
  assert.equal(new URL(link.url).searchParams.get("q"), "Bratz Jade site:youloveit.com");
  for (const host of ["www.youloveit.com", "youloveit.com", "images.youloveit.com"]) {
    assert.equal(imageSearchMod.classifyImageDomain("https://" + host, "Web").displaySource, "YouLoveIt");
  }
  assert.notEqual(imageSearchMod.classifyImageDomain("https://notyouloveit.com").displaySource, "YouLoveIt");
});
