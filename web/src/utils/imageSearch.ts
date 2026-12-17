import type {
  DollSearchContext,
  ExternalSearchLauncher,
  ImageSearchPlatformScope,
  ImageSearchQueryPreset,
  ImageSearchResult,
} from "../types";

const GENERIC_BUCKETS = new Set([
  "",
  "otros",
  "other",
  "general",
  "mi coleccion",
  "varios",
  "sin categoria",
  "accesorios - playsets",
  "pieza propia",
  "articulo",
  "mi muneca",
  "restyles y customs",
]);

const PRODUCT_KIND_REGEX =
  /\b(doll|dolls|muneca|munecas|playset|playsets|fashion pack|styling head|vehicle|car|pack|set|organizer|collectible)\b/i;

function normalizeFolded(str: string): string {
  return (str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeNormalized(str: string): string[] {
  return normalizeFolded(str)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
}

function isSegmentCovered(queryText: string, segment: string): boolean {
  const normQuery = normalizeFolded(queryText);
  const normSeg = normalizeFolded(segment);
  if (!normSeg) return true;
  if (normQuery.includes(normSeg)) return true;

  const segTokens = tokenizeNormalized(segment);
  if (segTokens.length === 0) return true;
  const queryTokens = new Set(tokenizeNormalized(queryText));
  return segTokens.every((t) => queryTokens.has(t));
}

export function buildDollImageQuery(
  doll: DollSearchContext,
  preset: ImageSearchQueryPreset = "default",
): string {
  const parts: string[] = [];
  let accumulated = "";

  const pushPart = (raw?: string | null, skipGeneric = false) => {
    const clean = (raw || "").replace(/\s+/g, " ").trim();
    if (!clean) return;
    if (skipGeneric && GENERIC_BUCKETS.has(normalizeFolded(clean))) return;
    if (accumulated && isSegmentCovered(accumulated, clean)) return;
    parts.push(clean);
    accumulated = parts.join(" ");
  };

  const titleCoversBrand = Boolean(
    doll.title?.trim() &&
      doll.brand?.trim() &&
      isSegmentCovered(doll.title, doll.brand),
  );
  if (!titleCoversBrand) {
    pushPart(doll.brand, true);
  }
  pushPart(doll.title, false);
  pushPart(doll.character, true);
  pushPart(doll.line, true);

  let baseQuery = parts.join(" ").trim();
  if (!baseQuery) return "";

  const foldedBase = normalizeFolded(baseQuery);
  if (!PRODUCT_KIND_REGEX.test(foldedBase)) {
    baseQuery = `${baseQuery} doll`;
  }

  switch (preset) {
    case "nib":
      return `${baseQuery} in box`;
    case "oob":
      return `${baseQuery} out of box`;
    case "stock":
      return `${baseQuery} stock photo`;
    case "real":
      return `${baseQuery} collection photo`;
    case "year":
      if (doll.year && !baseQuery.includes(String(doll.year))) {
        return `${baseQuery} ${doll.year}`;
      }
      return baseQuery;
    case "default":
    default:
      return baseQuery;
  }
}

export function buildExternalSearchLaunchers(
  query: string,
): ExternalSearchLauncher[] {
  const q = query.trim();
  if (!q) return [];
  const enc = encodeURIComponent(q);

  return [
    {
      id: "google-images",
      label: "Google Imágenes",
      category: "google",
      url: `https://www.google.com/search?tbm=isch&udm=2&q=${enc}`,
      hint: "Búsqueda completa de imágenes en Google",
    },
    {
      id: "youloveit",
      label: "YouLoveIt",
      category: "google",
      url: `https://www.google.com/search?udm=2&q=${encodeURIComponent(`${q} site:youloveit.com`)}`,
      hint: "Fotos de YouLoveIt en Google Imágenes",
    },
    {
      id: "google-instagram",
      label: "Google · Instagram",
      category: "google",
      url: `https://www.google.com/search?udm=2&q=${encodeURIComponent(`${q} site:instagram.com`)}`,
      hint: "Fotos de Instagram indexadas por Google",
    },
    {
      id: "google-pinterest",
      label: "Google · Pinterest",
      category: "google",
      url: `https://www.google.com/search?udm=2&q=${encodeURIComponent(`${q} site:pinterest.com`)}`,
      hint: "Pines de Pinterest en Google Imágenes",
    },
    {
      id: "google-tiktok",
      label: "Google · TikTok",
      category: "google",
      url: `https://www.google.com/search?udm=2&q=${encodeURIComponent(`${q} site:tiktok.com`)}`,
      hint: "Miniaturas y fotos de TikTok vía Google",
    },
    {
      id: "pinterest",
      label: "Pinterest",
      category: "social",
      url: `https://www.pinterest.com/search/pins/?q=${enc}`,
      hint: "Tableros y fotos de coleccionistas",
    },
    {
      id: "instagram",
      label: "Instagram",
      category: "social",
      url: `https://www.instagram.com/explore/search/keyword/?q=${enc}`,
      hint: "Publicaciones en Instagram",
    },
    {
      id: "tiktok",
      label: "TikTok",
      category: "social",
      url: `https://www.tiktok.com/search?q=${enc}`,
      hint: "Vídeos y fotos en TikTok",
    },
    {
      id: "reddit",
      label: "Reddit",
      category: "social",
      url: `https://www.reddit.com/search/?q=${enc}&type=media`,
      hint: "Galerías multimedia de Reddit",
    },
    {
      id: "x",
      label: "X / Twitter",
      category: "social",
      url: `https://x.com/search?q=${enc}&f=image`,
      hint: "Fotos publicadas en X",
    },
    {
      id: "bluesky",
      label: "Bluesky",
      category: "social",
      url: `https://bsky.app/search?q=${enc}`,
      hint: "Publicaciones en Bluesky",
    },
    {
      id: "youtube",
      label: "YouTube",
      category: "social",
      url: `https://www.youtube.com/results?search_query=${enc}`,
      hint: "Reviews y unboxings en YouTube",
    },
    {
      id: "ebay",
      label: "eBay",
      category: "market",
      url: `https://www.ebay.com/sch/i.html?_nkw=${enc}`,
      hint: "Fotos reales de anuncios en eBay",
    },
    {
      id: "vinted",
      label: "Vinted",
      category: "market",
      url: `https://www.vinted.es/catalog?search_text=${enc}`,
      hint: "Anuncios de segunda mano en Vinted",
    },
    {
      id: "wallapop",
      label: "Wallapop",
      category: "market",
      url: `https://es.wallapop.com/search?keywords=${enc}`,
      hint: "Anuncios en Wallapop",
    },
  ];
}

interface BrandTargetRule {
  keywords: string[];
  wikis: { host: string; label: string }[];
  subreddits: string[];
}

const BRAND_TARGET_RULES: BrandTargetRule[] = [
  {
    keywords: ["bratz"],
    wikis: [{ host: "bratz.fandom.com", label: "Bratz Wiki" }],
    subreddits: ["Bratz", "Dolls"],
  },
  {
    keywords: ["monster high", "skullector", "mh-merch"],
    wikis: [{ host: "monsterhigh.fandom.com", label: "Monster High Wiki" }],
    subreddits: ["MonsterHigh", "Dolls"],
  },
  {
    keywords: ["barbie"],
    wikis: [{ host: "barbie.fandom.com", label: "Barbie Wiki" }],
    subreddits: ["Barbie", "Dolls"],
  },
  {
    keywords: ["rainbow high", "shadow high"],
    wikis: [{ host: "rainbow-high.fandom.com", label: "Rainbow High Wiki" }],
    subreddits: ["RainbowHigh", "Dolls"],
  },
  {
    keywords: ["ever after high"],
    wikis: [{ host: "everafterhigh.fandom.com", label: "Ever After High Wiki" }],
    subreddits: ["EverAfterHigh", "Dolls"],
  },
  {
    keywords: ["lol surprise", "l.o.l.", "omg doll", "lol omg"],
    wikis: [{ host: "lol-surprise.fandom.com", label: "LOL Surprise Wiki" }],
    subreddits: ["LOLSurprise", "Dolls"],
  },
  {
    keywords: ["my scene"],
    wikis: [{ host: "myscene.fandom.com", label: "My Scene Wiki" }],
    subreddits: ["MyScene", "Dolls"],
  },
  {
    keywords: ["winx"],
    wikis: [{ host: "winx.fandom.com", label: "Winx Wiki" }],
    subreddits: ["winxclub", "Dolls"],
  },
  {
    keywords: ["american girl"],
    wikis: [{ host: "americangirl.fandom.com", label: "American Girl Wiki" }],
    subreddits: ["americangirl", "Dolls"],
  },
  {
    keywords: ["sylvanian", "calico critters"],
    wikis: [
      {
        host: "sylvanianfamilies.fandom.com",
        label: "Sylvanian Families Wiki",
      },
    ],
    subreddits: ["sylvanianfamilies", "Dolls"],
  },
  {
    keywords: ["blythe", "pullip"],
    wikis: [
      { host: "blythe.fandom.com", label: "Blythe Wiki" },
      { host: "pullip.fandom.com", label: "Pullip Wiki" },
    ],
    subreddits: ["Blythe", "Pullip", "Dolls"],
  },
];

export function resolveBrandSearchTargets(
  brand?: string,
  query?: string,
): { wikis: { host: string; label: string }[]; subreddits: string[] } {
  const haystack = `${normalizeFolded(brand || "")} ${normalizeFolded(query || "")}`.trim();

  const matchedWikis: { host: string; label: string }[] = [];
  const seenWikiHosts = new Set<string>();
  const matchedSubreddits: string[] = [];
  const seenSubs = new Set<string>();

  for (const rule of BRAND_TARGET_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      for (const wiki of rule.wikis) {
        if (!seenWikiHosts.has(wiki.host)) {
          seenWikiHosts.add(wiki.host);
          matchedWikis.push(wiki);
        }
      }
      for (const sub of rule.subreddits) {
        if (!seenSubs.has(sub)) {
          seenSubs.add(sub);
          matchedSubreddits.push(sub);
        }
      }
    }
  }

  if (matchedWikis.length > 0) {
    return {
      wikis: matchedWikis.slice(0, 2),
      subreddits: matchedSubreddits.slice(0, 4),
    };
  }

  return {
    wikis: [
      { host: "bratz.fandom.com", label: "Bratz Wiki" },
      { host: "monsterhigh.fandom.com", label: "Monster High Wiki" },
    ],
    subreddits: ["Dolls"],
  };
}

const SOCIAL_DOMAIN_RULES: { match: (host: string) => boolean; label: string }[] = [
  {
    match: (h) =>
      h === "instagram.com" ||
      h.endsWith(".instagram.com") ||
      h.endsWith(".cdninstagram.com") ||
      h === "instagr.am",
    label: "Instagram",
  },
  {
    match: (h) =>
      h === "pinterest.com" ||
      h.includes(".pinterest.") ||
      h.startsWith("pinterest.") ||
      h.endsWith(".pinimg.com") ||
      h === "pinimg.com" ||
      h === "pin.it",
    label: "Pinterest",
  },
  {
    match: (h) =>
      h === "tiktok.com" ||
      h.endsWith(".tiktok.com") ||
      h.endsWith(".tiktokcdn.com") ||
      h.endsWith(".tiktokcdn-us.com"),
    label: "TikTok",
  },
  {
    match: (h) =>
      h === "reddit.com" ||
      h.endsWith(".reddit.com") ||
      h === "redd.it" ||
      h.endsWith(".redd.it") ||
      h.endsWith(".redditmedia.com"),
    label: "Reddit",
  },
  {
    match: (h) =>
      h === "x.com" ||
      h.endsWith(".x.com") ||
      h === "twitter.com" ||
      h.endsWith(".twitter.com") ||
      h.endsWith(".twimg.com") ||
      h === "t.co",
    label: "X",
  },
  {
    match: (h) =>
      h === "bsky.app" ||
      h.endsWith(".bsky.app") ||
      h.endsWith(".bsky.social") ||
      h.endsWith(".bsky.network"),
    label: "Bluesky",
  },
  {
    match: (h) => h === "tumblr.com" || h.endsWith(".tumblr.com"),
    label: "Tumblr",
  },
  {
    match: (h) => h === "facebook.com" || h.endsWith(".facebook.com"),
    label: "Facebook",
  },
  {
    match: (h) =>
      h === "youtube.com" ||
      h.endsWith(".youtube.com") ||
      h === "youtu.be" ||
      h.endsWith(".ytimg.com"),
    label: "YouTube",
  },
];

export function classifyImageDomain(
  url: string,
  fallbackEngineLabel?: string,
): {
  domain: string;
  socialLabel?: string;
  displaySource: string;
  isSocial: boolean;
} {
  let domain = "";
  try {
    domain = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    domain = "";
  }

  if (domain === "youloveit.com" || domain.endsWith(".youloveit.com")) {
    return { domain, displaySource: "YouLoveIt", isSocial: false };
  }

  for (const rule of SOCIAL_DOMAIN_RULES) {
    if (domain && rule.match(domain)) {
      const displaySource = fallbackEngineLabel
        ? `${rule.label} (${fallbackEngineLabel})`
        : rule.label;
      return {
        domain,
        socialLabel: rule.label,
        displaySource,
        isSocial: true,
      };
    }
  }

  return {
    domain,
    displaySource: fallbackEngineLabel || domain || "Web",
    isSocial: false,
  };
}

const JUNK_PATH_PATTERNS = [
  /\.svg(?:\?|#|$)/i,
  /\.ico(?:\?|#|$)/i,
  /\bfavicon\b/i,
  /\bsprite\b/i,
  /\bblank\.gif\b/i,
  /\b1x1\b/i,
  /\bpixel\.(?:gif|png)\b/i,
  /\bsite[-_]?logo\b/i,
  /\bwordmark\b/i,
  /\bemoji\b/i,
  /\bavatar[-_]?(?:default|placeholder)\b/i,
  /\bspacer\.(?:gif|png)\b/i,
];

export function isLikelyJunkImageUrl(url: string): boolean {
  const trimmed = (url || "").trim();
  if (!trimmed) return true;
  if (/^(data|javascript|blob|file):/i.test(trimmed)) return true;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return true;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return true;
  }

  const fullPath = `${parsed.pathname}${parsed.search}`;
  return JUNK_PATH_PATTERNS.some((rx) => rx.test(fullPath));
}

const TRACKING_QUERY_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "ref",
  "s",
]);

function canonicalizeImageDedupeKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.protocol = "https:";
    u.hostname = u.hostname.toLowerCase();
    u.hash = "";

    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
        u.searchParams.delete(key);
      }
    }

    if (
      u.hostname.includes("wikia.nocookie.net") ||
      u.hostname.includes("fandom.com")
    ) {
      u.pathname = u.pathname
        .replace(/\/revision\/latest\/scale-to-width-down\/\d+/i, "/revision/latest")
        .replace(/\/revision\/latest\/window-crop\/[^/]+(?:\/[^/]+)*/i, "/revision/latest");
      u.searchParams.delete("cb");
    }

    return u.toString();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function scoreImageResult(
  item: ImageSearchResult,
  queryTokens: string[],
): number {
  let score = 0;
  const hay = normalizeFolded(
    `${item.title || ""} ${item.imageUrl} ${item.author || ""} ${item.sourceName}`,
  );

  for (const token of queryTokens) {
    if (hay.includes(token)) {
      score += 12;
    }
  }

  if (item.width && item.height) {
    const minSide = Math.min(item.width, item.height);
    if (minSide >= 700) score += 14;
    else if (minSide >= 400) score += 9;
    else if (minSide >= 200) score += 4;
  }

  if (item.platformCategory === "google") score += 4;
  if (item.platformCategory === "wikis") score += 3;
  if (item.pageUrl) score += 2;

  return score;
}

export function dedupeAndRankImageResults(
  results: ImageSearchResult[],
  query: string,
  scope: ImageSearchPlatformScope,
): ImageSearchResult[] {
  const queryTokens = tokenizeNormalized(query);
  const seenKeys = new Set<string>();
  const scored: { item: ImageSearchResult; score: number }[] = [];

  for (const item of results) {
    if (!item?.imageUrl || isLikelyJunkImageUrl(item.imageUrl)) continue;
    if (
      (typeof item.width === "number" && item.width > 0 && item.width < 120) ||
      (typeof item.height === "number" && item.height > 0 && item.height < 120)
    ) {
      continue;
    }

    const key = canonicalizeImageDedupeKey(item.imageUrl);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    scored.push({
      item: {
        ...item,
        thumbUrl: item.thumbUrl || item.imageUrl,
      },
      score: scoreImageResult(item, queryTokens),
    });
  }

  scored.sort((a, b) => b.score - a.score);

  if (scope !== "all" || scored.length <= 1) {
    return scored.map((entry) => entry.item);
  }

  const buckets = new Map<string, ImageSearchResult[]>();
  const bucketOrder: string[] = [];
  for (const { item } of scored) {
    const bucketKey = item.sourceId;
    const list = buckets.get(bucketKey);
    if (list) {
      list.push(item);
    } else {
      buckets.set(bucketKey, [item]);
      bucketOrder.push(bucketKey);
    }
  }

  const interleaved: ImageSearchResult[] = [];
  let cursor = 0;
  let added = true;
  while (added) {
    added = false;
    for (const key of bucketOrder) {
      const list = buckets.get(key);
      if (list && cursor < list.length) {
        interleaved.push(list[cursor]);
        added = true;
      }
    }
    cursor += 1;
  }

  return interleaved;
}
