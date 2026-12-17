import type {
  ImageSearchPlatformScope,
  ImageSearchProviderStatus,
  ImageSearchResponse,
  ImageSearchResult,
  ImageSearchSourceId,
} from "@/types";
import {
  classifyImageDomain,
  dedupeAndRankImageResults,
  isLikelyJunkImageUrl,
  resolveBrandSearchTargets,
} from "@/utils/imageSearch";
import { ALLOWED_IMAGE_MIME_TYPES } from "@/lib/imageSearch/netSafety";

const PROVIDER_TIMEOUT_MS = 7000;
const USER_AGENT =
  "CollectorArchive/1.0 (+https://github.com; Doll Collector Image Finder)";

interface ProviderExecutionResult {
  status: ImageSearchProviderStatus;
  items: ImageSearchResult[];
}

interface CacheEntry {
  expiresAt: number;
  response: ImageSearchResponse;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 150;
const searchCache = new Map<string, CacheEntry>();

function unescapeHtmlBasic(raw: string): string {
  return (raw || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function makeResultId(sourceId: ImageSearchSourceId, url: string, idx: number): string {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i += 1) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${sourceId}-${(hash >>> 0).toString(16)}-${idx}`;
}

export function getConfiguredWebEngines(): {
  id: ImageSearchSourceId;
  label: string;
}[] {
  const engines: { id: ImageSearchSourceId; label: string }[] = [];
  if (process.env.SERPER_API_KEY?.trim()) {
    engines.push({ id: "serper", label: "Google (Serper)" });
  }
  if (
    process.env.GOOGLE_CSE_API_KEY?.trim() &&
    process.env.GOOGLE_CSE_CX?.trim()
  ) {
    engines.push({ id: "google_cse", label: "Google Custom Search" });
  }
  if (process.env.BRAVE_SEARCH_API_KEY?.trim()) {
    engines.push({ id: "brave", label: "Brave Images" });
  }
  if (process.env.SERPAPI_API_KEY?.trim()) {
    engines.push({ id: "serpapi", label: "Google (SerpAPI)" });
  }
  if (process.env.SEARXNG_BASE_URL?.trim()) {
    engines.push({ id: "searxng", label: "SearXNG" });
  }
  return engines;
}

function buildSocialSiteQuery(query: string): string {
  return `${query} (site:instagram.com OR site:pinterest.com OR site:tiktok.com OR site:reddit.com OR site:x.com)`;
}

function mapEngineItem(params: {
  sourceId: ImageSearchSourceId;
  engineLabel: string;
  imageUrl: string;
  thumbUrl?: string;
  title?: string;
  pageUrl?: string;
  width?: number;
  height?: number;
  idx: number;
}): ImageSearchResult | null {
  const imageUrl = (params.imageUrl || "").trim();
  if (!imageUrl || isLikelyJunkImageUrl(imageUrl)) return null;
  const domainInfo = classifyImageDomain(
    params.pageUrl || imageUrl,
    params.engineLabel,
  );
  return {
    id: makeResultId(params.sourceId, imageUrl, params.idx),
    imageUrl,
    thumbUrl: (params.thumbUrl || imageUrl).trim(),
    title: (params.title || "").trim() || "Resultado web",
    sourceName: domainInfo.displaySource,
    sourceId: params.sourceId,
    platformCategory: domainInfo.isSocial ? "social" : "google",
    pageUrl: params.pageUrl?.trim() || undefined,
    width:
      typeof params.width === "number" && params.width > 0
        ? params.width
        : undefined,
    height:
      typeof params.height === "number" && params.height > 0
        ? params.height
        : undefined,
    domain: domainInfo.domain || undefined,
  };
}

async function searchSerper(
  query: string,
  scope: ImageSearchPlatformScope,
): Promise<ProviderExecutionResult> {
  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: {
        id: "serper",
        label: "Google (Serper)",
        category: "google",
        status: "unconfigured",
        count: 0,
      },
      items: [],
    };
  }

  const scopedQuery =
    scope === "social" ? buildSocialSiteQuery(query) : query;

  try {
    const res = await fetch("https://google.serper.dev/images", {
      method: "POST",
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: scopedQuery, num: 20 }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (res.status === 429) {
      return {
        status: {
          id: "serper",
          label: "Google (Serper)",
          category: "google",
          status: "rate_limited",
          count: 0,
          message: "Límite de peticiones alcanzado",
        },
        items: [],
      };
    }

    if (!res.ok) {
      return {
        status: {
          id: "serper",
          label: "Google (Serper)",
          category: "google",
          status: "error",
          count: 0,
          message: `HTTP ${res.status}`,
        },
        items: [],
      };
    }

    const data = (await res.json()) as {
      images?: {
        title?: string;
        imageUrl?: string;
        thumbnailUrl?: string;
        link?: string;
        imageWidth?: number;
        imageHeight?: number;
      }[];
    };

    const items = (data.images || [])
      .map((img, idx) =>
        mapEngineItem({
          sourceId: "serper",
          engineLabel: "Google",
          imageUrl: img.imageUrl || "",
          thumbUrl: img.thumbnailUrl,
          title: img.title,
          pageUrl: img.link,
          width: img.imageWidth,
          height: img.imageHeight,
          idx,
        }),
      )
      .filter((x): x is ImageSearchResult => x !== null);

    return {
      status: {
        id: "serper",
        label: "Google (Serper)",
        category: "google",
        status: items.length > 0 ? "ok" : "empty",
        count: items.length,
      },
      items,
    };
  } catch {
    return {
      status: {
        id: "serper",
        label: "Google (Serper)",
        category: "google",
        status: "error",
        count: 0,
        message: "Error de conexión",
      },
      items: [],
    };
  }
}

async function searchGoogleCse(
  query: string,
  scope: ImageSearchPlatformScope,
): Promise<ProviderExecutionResult> {
  const apiKey = process.env.GOOGLE_CSE_API_KEY?.trim();
  const cx = process.env.GOOGLE_CSE_CX?.trim();
  if (!apiKey || !cx) {
    return {
      status: {
        id: "google_cse",
        label: "Google Custom Search",
        category: "google",
        status: "unconfigured",
        count: 0,
      },
      items: [],
    };
  }

  const scopedQuery =
    scope === "social" ? buildSocialSiteQuery(query) : query;

  try {
    const endpoint = new URL("https://www.googleapis.com/customsearch/v1");
    endpoint.searchParams.set("key", apiKey);
    endpoint.searchParams.set("cx", cx);
    endpoint.searchParams.set("q", scopedQuery);
    endpoint.searchParams.set("searchType", "image");
    endpoint.searchParams.set("num", "10");
    endpoint.searchParams.set("safe", "active");

    const res = await fetch(endpoint, {
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (res.status === 429) {
      return {
        status: {
          id: "google_cse",
          label: "Google Custom Search",
          category: "google",
          status: "rate_limited",
          count: 0,
          message: "Cuota diaria alcanzada",
        },
        items: [],
      };
    }

    if (!res.ok) {
      return {
        status: {
          id: "google_cse",
          label: "Google Custom Search",
          category: "google",
          status: "error",
          count: 0,
          message: `HTTP ${res.status}`,
        },
        items: [],
      };
    }

    const data = (await res.json()) as {
      items?: {
        title?: string;
        link?: string;
        image?: {
          contextLink?: string;
          thumbnailLink?: string;
          width?: number;
          height?: number;
        };
      }[];
    };

    const items = (data.items || [])
      .map((entry, idx) =>
        mapEngineItem({
          sourceId: "google_cse",
          engineLabel: "Google",
          imageUrl: entry.link || "",
          thumbUrl: entry.image?.thumbnailLink,
          title: entry.title,
          pageUrl: entry.image?.contextLink,
          width: entry.image?.width,
          height: entry.image?.height,
          idx,
        }),
      )
      .filter((x): x is ImageSearchResult => x !== null);

    return {
      status: {
        id: "google_cse",
        label: "Google Custom Search",
        category: "google",
        status: items.length > 0 ? "ok" : "empty",
        count: items.length,
      },
      items,
    };
  } catch {
    return {
      status: {
        id: "google_cse",
        label: "Google Custom Search",
        category: "google",
        status: "error",
        count: 0,
        message: "Error de conexión",
      },
      items: [],
    };
  }
}

async function searchBraveImages(
  query: string,
  scope: ImageSearchPlatformScope,
): Promise<ProviderExecutionResult> {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: {
        id: "brave",
        label: "Brave Images",
        category: "google",
        status: "unconfigured",
        count: 0,
      },
      items: [],
    };
  }

  const scopedQuery =
    scope === "social" ? buildSocialSiteQuery(query) : query;

  try {
    const endpoint = new URL("https://api.search.brave.com/res/v1/images/search");
    endpoint.searchParams.set("q", scopedQuery);
    endpoint.searchParams.set("count", "20");
    endpoint.searchParams.set("safesearch", "strict");

    const res = await fetch(endpoint, {
      headers: {
        "X-Subscription-Token": apiKey,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (res.status === 429) {
      return {
        status: {
          id: "brave",
          label: "Brave Images",
          category: "google",
          status: "rate_limited",
          count: 0,
          message: "Límite alcanzado",
        },
        items: [],
      };
    }

    if (!res.ok) {
      return {
        status: {
          id: "brave",
          label: "Brave Images",
          category: "google",
          status: "error",
          count: 0,
          message: `HTTP ${res.status}`,
        },
        items: [],
      };
    }

    const data = (await res.json()) as {
      results?: {
        title?: string;
        url?: string;
        properties?: { url?: string; width?: number; height?: number };
        thumbnail?: { src?: string };
      }[];
    };

    const items = (data.results || [])
      .map((entry, idx) =>
        mapEngineItem({
          sourceId: "brave",
          engineLabel: "Brave",
          imageUrl: entry.properties?.url || "",
          thumbUrl: entry.thumbnail?.src,
          title: entry.title,
          pageUrl: entry.url,
          width: entry.properties?.width,
          height: entry.properties?.height,
          idx,
        }),
      )
      .filter((x): x is ImageSearchResult => x !== null);

    return {
      status: {
        id: "brave",
        label: "Brave Images",
        category: "google",
        status: items.length > 0 ? "ok" : "empty",
        count: items.length,
      },
      items,
    };
  } catch {
    return {
      status: {
        id: "brave",
        label: "Brave Images",
        category: "google",
        status: "error",
        count: 0,
        message: "Error de conexión",
      },
      items: [],
    };
  }
}

async function searchSerpApi(
  query: string,
  scope: ImageSearchPlatformScope,
): Promise<ProviderExecutionResult> {
  const apiKey = process.env.SERPAPI_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: {
        id: "serpapi",
        label: "Google (SerpAPI)",
        category: "google",
        status: "unconfigured",
        count: 0,
      },
      items: [],
    };
  }

  const scopedQuery =
    scope === "social" ? buildSocialSiteQuery(query) : query;

  try {
    const endpoint = new URL("https://serpapi.com/search.json");
    endpoint.searchParams.set("engine", "google_images");
    endpoint.searchParams.set("q", scopedQuery);
    endpoint.searchParams.set("api_key", apiKey);
    endpoint.searchParams.set("safe", "active");

    const res = await fetch(endpoint, {
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (res.status === 429) {
      return {
        status: {
          id: "serpapi",
          label: "Google (SerpAPI)",
          category: "google",
          status: "rate_limited",
          count: 0,
          message: "Límite alcanzado",
        },
        items: [],
      };
    }

    if (!res.ok) {
      return {
        status: {
          id: "serpapi",
          label: "Google (SerpAPI)",
          category: "google",
          status: "error",
          count: 0,
          message: `HTTP ${res.status}`,
        },
        items: [],
      };
    }

    const data = (await res.json()) as {
      images_results?: {
        title?: string;
        original?: string;
        thumbnail?: string;
        link?: string;
        original_width?: number;
        original_height?: number;
      }[];
    };

    const items = (data.images_results || [])
      .slice(0, 20)
      .map((entry, idx) =>
        mapEngineItem({
          sourceId: "serpapi",
          engineLabel: "Google",
          imageUrl: entry.original || "",
          thumbUrl: entry.thumbnail,
          title: entry.title,
          pageUrl: entry.link,
          width: entry.original_width,
          height: entry.original_height,
          idx,
        }),
      )
      .filter((x): x is ImageSearchResult => x !== null);

    return {
      status: {
        id: "serpapi",
        label: "Google (SerpAPI)",
        category: "google",
        status: items.length > 0 ? "ok" : "empty",
        count: items.length,
      },
      items,
    };
  } catch {
    return {
      status: {
        id: "serpapi",
        label: "Google (SerpAPI)",
        category: "google",
        status: "error",
        count: 0,
        message: "Error de conexión",
      },
      items: [],
    };
  }
}

async function searchSearxng(
  query: string,
  scope: ImageSearchPlatformScope,
): Promise<ProviderExecutionResult> {
  const baseUrl = process.env.SEARXNG_BASE_URL?.trim().replace(/\/+$/, "");
  if (!baseUrl) {
    return {
      status: {
        id: "searxng",
        label: "SearXNG",
        category: "google",
        status: "unconfigured",
        count: 0,
      },
      items: [],
    };
  }

  const scopedQuery =
    scope === "social" ? buildSocialSiteQuery(query) : query;

  try {
    const endpoint = new URL(`${baseUrl}/search`);
    endpoint.searchParams.set("q", scopedQuery);
    endpoint.searchParams.set("categories", "images");
    endpoint.searchParams.set("format", "json");
    endpoint.searchParams.set("safesearch", "1");

    const res = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (!res.ok) {
      return {
        status: {
          id: "searxng",
          label: "SearXNG",
          category: "google",
          status: "error",
          count: 0,
          message: `HTTP ${res.status}`,
        },
        items: [],
      };
    }

    const data = (await res.json()) as {
      results?: {
        title?: string;
        img_src?: string;
        thumbnail_src?: string;
        url?: string;
      }[];
    };

    const items = (data.results || [])
      .slice(0, 20)
      .map((entry, idx) =>
        mapEngineItem({
          sourceId: "searxng",
          engineLabel: "SearXNG",
          imageUrl: entry.img_src || "",
          thumbUrl: entry.thumbnail_src,
          title: entry.title,
          pageUrl: entry.url,
          idx,
        }),
      )
      .filter((x): x is ImageSearchResult => x !== null);

    return {
      status: {
        id: "searxng",
        label: "SearXNG",
        category: "google",
        status: items.length > 0 ? "ok" : "empty",
        count: items.length,
      },
      items,
    };
  } catch {
    return {
      status: {
        id: "searxng",
        label: "SearXNG",
        category: "google",
        status: "error",
        count: 0,
        message: "Error de conexión",
      },
      items: [],
    };
  }
}

async function searchPrimaryConfiguredWebEngine(
  query: string,
  scope: ImageSearchPlatformScope,
): Promise<ProviderExecutionResult> {
  const engines = getConfiguredWebEngines();
  if (engines.length === 0) {
    return {
      status: {
        id: "google_web",
        label: "Google / Web API",
        category: "google",
        status: "unconfigured",
        count: 0,
        message: "Opcional: añade SERPER_API_KEY o GOOGLE_CSE_API_KEY",
      },
      items: [],
    };
  }

  switch (engines[0].id) {
    case "serper":
      return searchSerper(query, scope);
    case "google_cse":
      return searchGoogleCse(query, scope);
    case "brave":
      return searchBraveImages(query, scope);
    case "serpapi":
      return searchSerpApi(query, scope);
    case "searxng":
      return searchSearxng(query, scope);
    default:
      return {
        status: {
          id: "google_web",
          label: "Google / Web API",
          category: "google",
          status: "unconfigured",
          count: 0,
        },
        items: [],
      };
  }
}

async function querySingleFandomWiki(
  host: string,
  label: string,
  query: string,
): Promise<ImageSearchResult[]> {
  const fileUrl = new URL(`https://${host}/api.php`);
  fileUrl.searchParams.set("action", "query");
  fileUrl.searchParams.set("format", "json");
  fileUrl.searchParams.set("formatversion", "2");
  fileUrl.searchParams.set("generator", "search");
  fileUrl.searchParams.set("gsrsearch", query);
  fileUrl.searchParams.set("gsrnamespace", "6");
  fileUrl.searchParams.set("gsrlimit", "10");
  fileUrl.searchParams.set("prop", "imageinfo");
  fileUrl.searchParams.set("iiprop", "url|size|mime");
  fileUrl.searchParams.set("iiurlwidth", "600");

  const pageUrl = new URL(`https://${host}/api.php`);
  pageUrl.searchParams.set("action", "query");
  pageUrl.searchParams.set("format", "json");
  pageUrl.searchParams.set("formatversion", "2");
  pageUrl.searchParams.set("generator", "search");
  pageUrl.searchParams.set("gsrsearch", query);
  pageUrl.searchParams.set("gsrnamespace", "0");
  pageUrl.searchParams.set("gsrlimit", "6");
  pageUrl.searchParams.set("prop", "pageimages|info");
  pageUrl.searchParams.set("piprop", "original|thumbnail");
  pageUrl.searchParams.set("pithumbsize", "600");
  pageUrl.searchParams.set("inprop", "url");

  const [fileRes, pageRes] = await Promise.allSettled([
    fetch(fileUrl, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    }),
    fetch(pageUrl, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    }),
  ]);

  const out: ImageSearchResult[] = [];
  let idx = 0;

  if (fileRes.status === "fulfilled" && fileRes.value.ok) {
    try {
      const json = (await fileRes.value.json()) as {
        query?: {
          pages?: {
            title?: string;
            imageinfo?: {
              url?: string;
              thumburl?: string;
              descriptionurl?: string;
              width?: number;
              height?: number;
              mime?: string;
            }[];
          }[];
        };
      };
      for (const page of json.query?.pages || []) {
        const info = page.imageinfo?.[0];
        if (!info?.url) continue;
        if (info.mime && !ALLOWED_IMAGE_MIME_TYPES.has(info.mime.toLowerCase())) {
          continue;
        }
        if (isLikelyJunkImageUrl(info.url)) continue;
        const cleanTitle = (page.title || "")
          .replace(/^File:/i, "")
          .replace(/\.[a-z0-9]{2,5}$/i, "")
          .replace(/[_-]+/g, " ")
          .trim();

        out.push({
          id: makeResultId("fandom", info.url, idx++),
          imageUrl: info.url,
          thumbUrl: info.thumburl || info.url,
          title: cleanTitle || label,
          sourceName: label,
          sourceId: "fandom",
          platformCategory: "wikis",
          pageUrl: info.descriptionurl,
          width: info.width,
          height: info.height,
          domain: host,
        });
      }
    } catch {
      // Ignore parse error
    }
  }

  if (pageRes.status === "fulfilled" && pageRes.value.ok) {
    try {
      const json = (await pageRes.value.json()) as {
        query?: {
          pages?: {
            title?: string;
            fullurl?: string;
            original?: { source?: string; width?: number; height?: number };
            thumbnail?: { source?: string; width?: number; height?: number };
          }[];
        };
      };
      for (const page of json.query?.pages || []) {
        const origUrl = page.original?.source || page.thumbnail?.source;
        if (!origUrl || isLikelyJunkImageUrl(origUrl)) continue;
        out.push({
          id: makeResultId("fandom", origUrl, idx++),
          imageUrl: origUrl,
          thumbUrl: page.thumbnail?.source || origUrl,
          title: (page.title || "").trim() || label,
          sourceName: label,
          sourceId: "fandom",
          platformCategory: "wikis",
          pageUrl: page.fullurl,
          width: page.original?.width || page.thumbnail?.width,
          height: page.original?.height || page.thumbnail?.height,
          domain: host,
        });
      }
    } catch {
      // Ignore parse error
    }
  }

  return out;
}

async function searchFandomWikis(
  query: string,
  brand?: string,
): Promise<ProviderExecutionResult> {
  const { wikis } = resolveBrandSearchTargets(brand, query);
  const settled = await Promise.allSettled(
    wikis.map((w) => querySingleFandomWiki(w.host, w.label, query)),
  );

  const items: ImageSearchResult[] = [];
  let fulfilledCount = 0;
  for (const res of settled) {
    if (res.status === "fulfilled") {
      fulfilledCount += 1;
      items.push(...res.value);
    }
  }

  const labels = wikis.map((w) => w.label).join(" / ");
  return {
    status: {
      id: "fandom",
      label: labels || "Wikis Fandom",
      category: "wikis",
      status:
        items.length > 0
          ? "ok"
          : fulfilledCount > 0
            ? "empty"
            : "error",
      count: items.length,
    },
    items,
  };
}

interface RedditPostData {
  id?: string;
  title?: string;
  author?: string;
  permalink?: string;
  subreddit_name_prefixed?: string;
  url?: string;
  url_overridden_by_dest?: string;
  post_hint?: string;
  over_18?: boolean;
  is_gallery?: boolean;
  gallery_data?: { items?: { media_id?: string }[] };
  media_metadata?: Record<
    string,
    {
      status?: string;
      s?: { u?: string; x?: number; y?: number };
      p?: { u?: string; x?: number; y?: number }[];
    }
  >;
  preview?: {
    images?: {
      source?: { url?: string; width?: number; height?: number };
      resolutions?: { url?: string; width?: number; height?: number }[];
    }[];
  };
}

function extractRedditImages(
  children: { data?: RedditPostData }[],
): ImageSearchResult[] {
  const out: ImageSearchResult[] = [];
  let idx = 0;

  for (const child of children) {
    const post = child.data;
    if (!post || post.over_18) continue;
    const title = (post.title || "").trim() || "Publicación en Reddit";
    const pageUrl = post.permalink
      ? `https://www.reddit.com${post.permalink}`
      : undefined;
    const sourceName = post.subreddit_name_prefixed || "Reddit";
    const author = post.author ? `u/${post.author}` : undefined;

    if (post.is_gallery && post.media_metadata) {
      const orderIds =
        post.gallery_data?.items
          ?.map((it) => it.media_id)
          .filter((id): id is string => Boolean(id)) ||
        Object.keys(post.media_metadata);

      for (const mediaId of orderIds.slice(0, 4)) {
        const meta = post.media_metadata[mediaId];
        if (!meta || meta.status === "failed") continue;
        const full = unescapeHtmlBasic(meta.s?.u || "");
        if (!full || isLikelyJunkImageUrl(full)) continue;
        const previews = meta.p || [];
        const chosenPreview =
          previews[Math.min(2, Math.max(0, previews.length - 1))]?.u;
        const thumb = unescapeHtmlBasic(chosenPreview || full);

        out.push({
          id: makeResultId("reddit", full, idx++),
          imageUrl: full,
          thumbUrl: thumb,
          title,
          sourceName,
          sourceId: "reddit",
          platformCategory: "social",
          pageUrl,
          author,
          width: meta.s?.x,
          height: meta.s?.y,
          domain: "reddit.com",
        });
      }
      continue;
    }

    const rawCandidate = unescapeHtmlBasic(
      post.url_overridden_by_dest || post.url || "",
    );
    const previewImg = post.preview?.images?.[0];
    const previewFull = unescapeHtmlBasic(previewImg?.source?.url || "");
    const resolutions = previewImg?.resolutions || [];
    const previewThumb = unescapeHtmlBasic(
      resolutions[Math.min(2, Math.max(0, resolutions.length - 1))]?.url ||
        previewFull ||
        rawCandidate,
    );

    const isDirectImage =
      /\.(jpe?g|png|webp|gif)(?:\?|#|$)/i.test(rawCandidate) ||
      rawCandidate.includes("i.redd.it/");

    const chosenUrl = isDirectImage
      ? rawCandidate
      : post.post_hint === "image"
        ? previewFull || rawCandidate
        : "";

    if (!chosenUrl || isLikelyJunkImageUrl(chosenUrl)) continue;

    out.push({
      id: makeResultId("reddit", chosenUrl, idx++),
      imageUrl: chosenUrl,
      thumbUrl: previewThumb || chosenUrl,
      title,
      sourceName,
      sourceId: "reddit",
      platformCategory: "social",
      pageUrl,
      author,
      width: previewImg?.source?.width,
      height: previewImg?.source?.height,
      domain: "reddit.com",
    });
  }

  return out;
}

async function fetchRedditSearchJson(
  url: URL,
): Promise<
  | { kind: "ok"; items: ImageSearchResult[] }
  | { kind: "rate_limited" }
  | { kind: "error"; message: string }
> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (res.status === 429 || res.status === 403) {
      return { kind: "rate_limited" };
    }
    if (!res.ok) {
      return { kind: "error", message: `HTTP ${res.status}` };
    }

    const json = (await res.json()) as {
      data?: { children?: { data?: RedditPostData }[] };
    };
    const items = extractRedditImages(json.data?.children || []);
    return { kind: "ok", items };
  } catch {
    return { kind: "error", message: "Error de conexión" };
  }
}

async function searchReddit(
  query: string,
  brand?: string,
): Promise<ProviderExecutionResult> {
  const { subreddits } = resolveBrandSearchTargets(brand, query);
  const subPath = subreddits.join("+");
  const subUrl = new URL(`https://www.reddit.com/r/${subPath}/search.json`);
  subUrl.searchParams.set("q", query);
  subUrl.searchParams.set("restrict_sr", "1");
  subUrl.searchParams.set("sort", "relevance");
  subUrl.searchParams.set("limit", "20");
  subUrl.searchParams.set("include_over_18", "off");
  subUrl.searchParams.set("raw_json", "1");

  const first = await fetchRedditSearchJson(subUrl);
  if (first.kind === "rate_limited") {
    return {
      status: {
        id: "reddit",
        label: "Reddit",
        category: "social",
        status: "rate_limited",
        count: 0,
        message: "Limitado temporalmente por Reddit",
      },
      items: [],
    };
  }

  const collected: ImageSearchResult[] =
    first.kind === "ok" ? [...first.items] : [];

  if (collected.length < 4) {
    const globalUrl = new URL("https://www.reddit.com/search.json");
    globalUrl.searchParams.set("q", query);
    globalUrl.searchParams.set("sort", "relevance");
    globalUrl.searchParams.set("limit", "20");
    globalUrl.searchParams.set("include_over_18", "off");
    globalUrl.searchParams.set("raw_json", "1");

    const globalRes = await fetchRedditSearchJson(globalUrl);
    if (globalRes.kind === "ok") {
      collected.push(...globalRes.items);
    } else if (first.kind === "error" && globalRes.kind === "rate_limited") {
      return {
        status: {
          id: "reddit",
          label: "Reddit",
          category: "social",
          status: "rate_limited",
          count: 0,
          message: "Limitado temporalmente por Reddit",
        },
        items: [],
      };
    } else if (first.kind === "error" && globalRes.kind === "error") {
      return {
        status: {
          id: "reddit",
          label: "Reddit",
          category: "social",
          status: "error",
          count: 0,
          message: globalRes.message,
        },
        items: [],
      };
    }
  }

  return {
    status: {
      id: "reddit",
      label: "Reddit",
      category: "social",
      status: collected.length > 0 ? "ok" : "empty",
      count: collected.length,
    },
    items: collected,
  };
}

interface BlueskyImageView {
  thumb?: string;
  fullsize?: string;
  alt?: string;
}

interface BlueskyPostView {
  uri?: string;
  author?: {
    did?: string;
    handle?: string;
    displayName?: string;
    labels?: { val?: string }[];
  };
  record?: { text?: string };
  labels?: { val?: string }[];
  embed?: {
    $type?: string;
    images?: BlueskyImageView[];
    media?: {
      $type?: string;
      images?: BlueskyImageView[];
    };
  };
}

const BSKY_NSFW_LABELS = new Set([
  "porn",
  "sexual",
  "nudity",
  "graphic-media",
]);

async function searchBluesky(query: string): Promise<ProviderExecutionResult> {
  try {
    const endpoint = new URL(
      "https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts",
    );
    endpoint.searchParams.set("q", query);
    endpoint.searchParams.set("limit", "25");
    endpoint.searchParams.set("sort", "top");

    const res = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (res.status === 429) {
      return {
        status: {
          id: "bluesky",
          label: "Bluesky",
          category: "social",
          status: "rate_limited",
          count: 0,
          message: "Límite alcanzado",
        },
        items: [],
      };
    }

    if (!res.ok) {
      return {
        status: {
          id: "bluesky",
          label: "Bluesky",
          category: "social",
          status: "error",
          count: 0,
          message: `HTTP ${res.status}`,
        },
        items: [],
      };
    }

    const data = (await res.json()) as { posts?: BlueskyPostView[] };
    const items: ImageSearchResult[] = [];
    let idx = 0;

    for (const post of data.posts || []) {
      const allLabels = [
        ...(post.labels || []),
        ...(post.author?.labels || []),
      ];
      if (
        allLabels.some((l) => l.val && BSKY_NSFW_LABELS.has(l.val.toLowerCase()))
      ) {
        continue;
      }

      const embed = post.embed;
      let embedImages: BlueskyImageView[] = [];
      if (embed?.$type === "app.bsky.embed.images#view") {
        embedImages = embed.images || [];
      } else if (
        embed?.$type === "app.bsky.embed.recordWithMedia#view" &&
        embed.media?.$type === "app.bsky.embed.images#view"
      ) {
        embedImages = embed.media.images || [];
      }

      if (embedImages.length === 0) continue;

      const handle = post.author?.handle || post.author?.did || "";
      const rkey = post.uri?.split("/").pop() || "";
      const pageUrl =
        handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : undefined;
      const postText = (post.record?.text || "").replace(/\s+/g, " ").trim();

      for (const img of embedImages) {
        const full = (img.fullsize || "").trim();
        if (!full || isLikelyJunkImageUrl(full)) continue;
        const title =
          (img.alt || "").trim() ||
          (postText ? postText.slice(0, 100) : "Post en Bluesky");

        items.push({
          id: makeResultId("bluesky", full, idx++),
          imageUrl: full,
          thumbUrl: (img.thumb || full).trim(),
          title,
          sourceName: "Bluesky",
          sourceId: "bluesky",
          platformCategory: "social",
          pageUrl,
          author: handle ? `@${handle}` : undefined,
          domain: "bsky.app",
        });
      }
    }

    return {
      status: {
        id: "bluesky",
        label: "Bluesky",
        category: "social",
        status: items.length > 0 ? "ok" : "empty",
        count: items.length,
      },
      items,
    };
  } catch {
    return {
      status: {
        id: "bluesky",
        label: "Bluesky",
        category: "social",
        status: "error",
        count: 0,
        message: "Error de conexión",
      },
      items: [],
    };
  }
}

async function searchWikimediaCommons(
  query: string,
): Promise<ProviderExecutionResult> {
  try {
    const endpoint = new URL("https://commons.wikimedia.org/w/api.php");
    endpoint.searchParams.set("action", "query");
    endpoint.searchParams.set("format", "json");
    endpoint.searchParams.set("formatversion", "2");
    endpoint.searchParams.set("generator", "search");
    endpoint.searchParams.set("gsrsearch", query);
    endpoint.searchParams.set("gsrnamespace", "6");
    endpoint.searchParams.set("gsrlimit", "12");
    endpoint.searchParams.set("prop", "imageinfo");
    endpoint.searchParams.set("iiprop", "url|size|mime");
    endpoint.searchParams.set("iiurlwidth", "600");

    const res = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (!res.ok) {
      return {
        status: {
          id: "wikimedia",
          label: "Wikimedia Commons",
          category: "wikis",
          status: "error",
          count: 0,
          message: `HTTP ${res.status}`,
        },
        items: [],
      };
    }

    const data = (await res.json()) as {
      query?: {
        pages?: {
          title?: string;
          imageinfo?: {
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            width?: number;
            height?: number;
            mime?: string;
          }[];
        }[];
      };
    };

    const items: ImageSearchResult[] = [];
    let idx = 0;

    for (const page of data.query?.pages || []) {
      const info = page.imageinfo?.[0];
      if (!info?.url) continue;
      if (info.mime && !ALLOWED_IMAGE_MIME_TYPES.has(info.mime.toLowerCase())) {
        continue;
      }
      if (isLikelyJunkImageUrl(info.url)) continue;

      const cleanTitle = (page.title || "")
        .replace(/^File:/i, "")
        .replace(/\.[a-z0-9]{2,5}$/i, "")
        .replace(/[_-]+/g, " ")
        .trim();

      items.push({
        id: makeResultId("wikimedia", info.url, idx++),
        imageUrl: info.url,
        thumbUrl: info.thumburl || info.url,
        title: cleanTitle || "Wikimedia Commons",
        sourceName: "Wikimedia Commons",
        sourceId: "wikimedia",
        platformCategory: "wikis",
        pageUrl: info.descriptionurl,
        width: info.width,
        height: info.height,
        domain: "commons.wikimedia.org",
      });
    }

    return {
      status: {
        id: "wikimedia",
        label: "Wikimedia Commons",
        category: "wikis",
        status: items.length > 0 ? "ok" : "empty",
        count: items.length,
      },
      items,
    };
  } catch {
    return {
      status: {
        id: "wikimedia",
        label: "Wikimedia Commons",
        category: "wikis",
        status: "error",
        count: 0,
        message: "Error de conexión",
      },
      items: [],
    };
  }
}

async function searchOpenverse(query: string): Promise<ProviderExecutionResult> {
  try {
    const endpoint = new URL("https://api.openverse.org/v1/images/");
    endpoint.searchParams.set("q", query);
    endpoint.searchParams.set("page_size", "12");
    endpoint.searchParams.set("mature", "false");

    const res = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (res.status === 429) {
      return {
        status: {
          id: "openverse",
          label: "Openverse",
          category: "wikis",
          status: "rate_limited",
          count: 0,
          message: "Límite alcanzado",
        },
        items: [],
      };
    }

    if (!res.ok) {
      return {
        status: {
          id: "openverse",
          label: "Openverse",
          category: "wikis",
          status: "error",
          count: 0,
          message: `HTTP ${res.status}`,
        },
        items: [],
      };
    }

    const data = (await res.json()) as {
      results?: {
        title?: string;
        url?: string;
        thumbnail?: string;
        foreign_landing_url?: string;
        creator?: string;
        width?: number;
        height?: number;
        filetype?: string;
      }[];
    };

    const items: ImageSearchResult[] = [];
    let idx = 0;
    for (const entry of data.results || []) {
      const imgUrl = (entry.url || "").trim();
      if (!imgUrl || entry.filetype?.toLowerCase() === "svg") continue;
      if (isLikelyJunkImageUrl(imgUrl)) continue;
      items.push({
        id: makeResultId("openverse", imgUrl, idx++),
        imageUrl: imgUrl,
        thumbUrl: (entry.thumbnail || imgUrl).trim(),
        title: (entry.title || "").trim() || "Openverse",
        sourceName: "Openverse",
        sourceId: "openverse",
        platformCategory: "wikis",
        pageUrl: entry.foreign_landing_url,
        author: entry.creator || undefined,
        width: entry.width,
        height: entry.height,
        domain: "openverse.org",
      });
    }

    return {
      status: {
        id: "openverse",
        label: "Openverse",
        category: "wikis",
        status: items.length > 0 ? "ok" : "empty",
        count: items.length,
      },
      items,
    };
  } catch {
    return {
      status: {
        id: "openverse",
        label: "Openverse",
        category: "wikis",
        status: "error",
        count: 0,
        message: "Error de conexión",
      },
      items: [],
    };
  }
}

export async function runImageSearch(params: {
  query: string;
  brand?: string;
  scope: ImageSearchPlatformScope;
}): Promise<ImageSearchResponse> {
  const cleanQuery = params.query.replace(/\s+/g, " ").trim();
  const cleanBrand = params.brand?.trim() || "";
  const scope = params.scope;

  const cacheKey = `${scope}::${cleanBrand.toLowerCase()}::${cleanQuery.toLowerCase()}`;
  const now = Date.now();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { ...cached.response, cached: true };
  }

  const configuredEngines = getConfiguredWebEngines();
  const configuredWebEngines = configuredEngines.map((e) => e.label);

  const tasks: Promise<ProviderExecutionResult>[] = [];
  if (scope === "all") {
    tasks.push(
      searchPrimaryConfiguredWebEngine(cleanQuery, "all"),
      searchFandomWikis(cleanQuery, cleanBrand),
      searchReddit(cleanQuery, cleanBrand),
      searchBluesky(cleanQuery),
    );
  } else if (scope === "youloveit") {
    tasks.push(searchPrimaryConfiguredWebEngine(`${cleanQuery} site:youloveit.com`, "google").then(result => {
      const items = result.items.filter(item => item.sourceName === "YouLoveIt");
      return { items, status: { ...result.status, label: "YouLoveIt", count: items.length } };
    }));
  } else if (scope === "google") {
    tasks.push(searchPrimaryConfiguredWebEngine(cleanQuery, "google"));
  } else if (scope === "social") {
    tasks.push(searchReddit(cleanQuery, cleanBrand), searchBluesky(cleanQuery));
    if (configuredEngines.length > 0) {
      tasks.push(searchPrimaryConfiguredWebEngine(cleanQuery, "social"));
    }
  } else if (scope === "wikis") {
    tasks.push(
      searchFandomWikis(cleanQuery, cleanBrand),
      searchWikimediaCommons(cleanQuery),
      searchOpenverse(cleanQuery),
    );
  }

  const settled = await Promise.allSettled(tasks);
  const providers: ImageSearchProviderStatus[] = [];
  const rawItems: ImageSearchResult[] = [];

  for (const res of settled) {
    if (res.status === "fulfilled") {
      providers.push(res.value.status);
      rawItems.push(...res.value.items);
    }
  }

  if (scope === "all" && rawItems.length < 8) {
    const fallbackSettled = await Promise.allSettled([
      searchWikimediaCommons(cleanQuery),
      searchOpenverse(cleanQuery),
    ]);
    for (const res of fallbackSettled) {
      if (res.status === "fulfilled") {
        providers.push(res.value.status);
        rawItems.push(...res.value.items);
      }
    }
  }

  const ranked = dedupeAndRankImageResults(rawItems, cleanQuery, scope);

  const response: ImageSearchResponse = {
    query: cleanQuery,
    scope,
    results: ranked,
    providers,
    configuredWebEngines,
    cached: false,
  };

  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, {
    expiresAt: now + CACHE_TTL_MS,
    response,
  });

  return response;
}
