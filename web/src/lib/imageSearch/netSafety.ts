import dns from "node:dns/promises";
import net from "node:net";
import { isLikelyJunkImageUrl } from "../../utils/imageSearch";

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export type DnsLookupFn = (
  hostname: string,
) => Promise<{ address: string; family?: number }[]>;

function isPrivateIpv4Bytes(a: number, b: number, c: number, d: number): boolean {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

function parseIpv4Parts(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => {
    if (!/^\d{1,3}$/.test(p)) return -1;
    return Number(p);
  });
  if (nums.some((n) => n < 0 || n > 255)) return null;
  return [nums[0], nums[1], nums[2], nums[3]];
}

function expandIpv6Groups(rawIp: string): number[] | null {
  const ip = rawIp.split("%")[0].trim().toLowerCase();
  if (!ip) return null;

  let working = ip;
  const lastColon = working.lastIndexOf(":");
  if (lastColon !== -1 && working.slice(lastColon + 1).includes(".")) {
    const ipv4 = parseIpv4Parts(working.slice(lastColon + 1));
    if (!ipv4) return null;
    const hi = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const lo = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const dblParts = working.split("::");
  if (dblParts.length > 2) return null;

  const parseSegment = (seg: string): number[] | null => {
    if (!seg) return [];
    const items = seg.split(":");
    const out: number[] = [];
    for (const item of items) {
      if (!/^[0-9a-f]{1,4}$/i.test(item)) return null;
      out.push(parseInt(item, 16));
    }
    return out;
  };

  if (dblParts.length === 1) {
    const groups = parseSegment(dblParts[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSegment(dblParts[0]);
  const right = parseSegment(dblParts[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const ipKind = net.isIP(cleaned);
  if (ipKind === 4) {
    const parts = parseIpv4Parts(cleaned);
    return !parts || isPrivateIpv4Bytes(parts[0], parts[1], parts[2], parts[3]);
  }
  if (ipKind === 6) {
    const groups = expandIpv6Groups(cleaned);
    if (!groups) return true;

    const allZero = groups.every((g) => g === 0);
    if (allZero) return true; // ::

    const isLoopback =
      groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
    if (isLoopback) return true; // ::1

    const isIpv4Mapped =
      groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
    const isIpv4Compat = groups.slice(0, 6).every((g) => g === 0);
    if (isIpv4Mapped || isIpv4Compat) {
      const a = (groups[6] >> 8) & 0xff;
      const b = groups[6] & 0xff;
      const c = (groups[7] >> 8) & 0xff;
      const d = groups[7] & 0xff;
      return isPrivateIpv4Bytes(a, b, c, d);
    }

    if ((groups[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((groups[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((groups[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true; // 2001:db8::/32 docs
    return false;
  }

  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "169.254.169.254",
]);

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.+$/, "");
  if (!lower) return true;
  if (BLOCKED_HOSTNAMES.has(lower)) return true;
  if (
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".localdomain")
  ) {
    return true;
  }
  return false;
}

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const results = await dns.lookup(hostname, { all: true });
  return results.map((r) => ({ address: r.address, family: r.family }));
};

export async function assertSafePublicUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultDnsLookup,
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("URL inválida");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Solo se permiten URLs http o https");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Las credenciales en URL no están permitidas");
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isBlockedHostname(host)) {
    throw new Error("Host local o reservado no permitido");
  }

  if (net.isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("Dirección IP privada o reservada no permitida");
    }
    return parsed;
  }

  let resolved: { address: string }[];
  try {
    resolved = await lookupFn(host);
  } catch {
    throw new Error(`No se pudo resolver el dominio: ${host}`);
  }

  if (!resolved.length) {
    throw new Error(`Sin registros DNS para: ${host}`);
  }

  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error("El dominio resuelve a una dirección privada");
    }
  }

  return parsed;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: string;
  referer?: string;
  lookupFn?: DnsLookupFn;
}

export interface SafeFetchResponse {
  url: string;
  status: number;
  headers: Headers;
  contentType: string;
  buffer: Buffer;
}

async function readResponseWithLimit(
  response: Response,
  maxBytes: number,
): Promise<Buffer> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error("El archivo remoto supera el tamaño máximo permitido");
    }
  }

  if (!response.body) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error("El archivo remoto supera el tamaño máximo permitido");
    }
    return Buffer.from(ab);
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error("El archivo remoto supera el tamaño máximo permitido");
    }
    chunks.push(Buffer.from(value));
  }

  return Buffer.concat(chunks, total);
}

export async function safeFetchWithRedirects(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResponse> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
  const maxRedirects = options.maxRedirects ?? 3;
  const lookupFn = options.lookupFn ?? defaultDnsLookup;

  let currentUrl = (await assertSafePublicUrl(rawUrl, lookupFn)).toString();
  const deadline = Date.now() + timeoutMs;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new Error("Tiempo de espera agotado al descargar el recurso");
    }

    const headers: Record<string, string> = {
      "User-Agent":
        "Mozilla/5.0 (compatible; CollectorArchiveBot/1.0; +https://localhost)",
      Accept:
        options.accept ||
        "image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
    };
    if (options.referer) {
      headers.Referer = options.referer;
    }

    const res = await fetch(currentUrl, {
      method: "GET",
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(remainingMs),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => undefined);
      if (!location) {
        throw new Error("Redirección sin destino");
      }
      if (hop >= maxRedirects) {
        throw new Error("Demasiadas redirecciones");
      }
      const resolvedNext = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafePublicUrl(resolvedNext, lookupFn)).toString();
      continue;
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error(`El servidor remoto respondió con HTTP ${res.status}`);
    }

    const buffer = await readResponseWithLimit(res, maxBytes);
    const rawCt = res.headers.get("content-type") || "";
    const contentType = rawCt.split(";")[0].trim().toLowerCase();

    return {
      url: currentUrl,
      status: res.status,
      headers: res.headers,
      contentType,
      buffer,
    };
  }

  throw new Error("Demasiadas redirecciones");
}

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();

export function checkRateLimit(
  clientKey: string,
  limit = 30,
  windowMs = 60_000,
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (rateBuckets.size > 500) {
    for (const [key, bucket] of rateBuckets.entries()) {
      const active = bucket.timestamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        rateBuckets.delete(key);
      } else {
        bucket.timestamps = active;
      }
    }
  }

  const bucket = rateBuckets.get(clientKey) || { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] || now;
    return {
      allowed: false,
      remaining: 0,
      resetAt: oldest + windowMs,
    };
  }

  bucket.timestamps.push(now);
  rateBuckets.set(clientKey, bucket);

  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.timestamps.length),
    resetAt: now + windowMs,
  };
}

export function getRequestClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export function isSameOriginRequest(request: Request): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const hostHeader =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim() ||
    "";

  const checkHeaderHost = (headerVal: string | null): boolean => {
    if (!headerVal) return true;
    try {
      const parsed = new URL(headerVal);
      if (!hostHeader) return true;
      return parsed.host.toLowerCase() === hostHeader.toLowerCase();
    } catch {
      return false;
    }
  };

  const origin = request.headers.get("origin");
  if (origin && !checkHeaderHost(origin)) return false;

  const referer = request.headers.get("referer");
  if (!origin && referer && !checkHeaderHost(referer)) return false;

  return true;
}

function decodeHtmlEntities(input: string): string {
  return (input || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
}

function parseAttributes(tagContent: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex =
    /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tagContent)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = decodeHtmlEntities(rawVal);
  }
  return attrs;
}

function collectJsonLdImages(
  node: unknown,
  out: { url: string; alt: string; source: string }[],
  fallbackTitle: string,
): void {
  if (!node) return;
  if (typeof node === "string") {
    out.push({ url: node, alt: fallbackTitle, source: "JSON-LD" });
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonLdImages(item, out, fallbackTitle);
    }
    return;
  }
  if (typeof node === "object") {
    const obj = node as Record<string, unknown>;
    if (typeof obj.url === "string") {
      out.push({
        url: obj.url,
        alt: typeof obj.caption === "string" ? obj.caption : fallbackTitle,
        source: "JSON-LD",
      });
    }
    if (typeof obj.contentUrl === "string") {
      out.push({
        url: obj.contentUrl,
        alt: typeof obj.caption === "string" ? obj.caption : fallbackTitle,
        source: "JSON-LD",
      });
    }
    if (obj.image) {
      collectJsonLdImages(obj.image, out, fallbackTitle);
    }
    if (Array.isArray(obj["@graph"])) {
      collectJsonLdImages(obj["@graph"], out, fallbackTitle);
    }
  }
}

export function extractImagesFromHtml(
  html: string,
  baseUrl: string,
): { pageTitle: string; images: { url: string; alt: string; source: string }[] } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, " "))
    : "";

  const priorityCandidates: { url: string; alt: string; source: string }[] = [];
  const imgCandidates: { url: string; alt: string; source: string }[] = [];

  // 1. Meta tags (og:image, twitter:image)
  const metaRegex = /<meta\b([^>]+)>/gi;
  let match: RegExpExecArray | null;
  while ((match = metaRegex.exec(html)) !== null) {
    const attrs = parseAttributes(match[1]);
    const key = (attrs.property || attrs.name || "").toLowerCase();
    const content = attrs.content || "";
    if (!content) continue;
    if (
      key === "og:image" ||
      key === "og:image:url" ||
      key === "og:image:secure_url"
    ) {
      priorityCandidates.push({
        url: content,
        alt: pageTitle || "Imagen destacada",
        source: "OpenGraph",
      });
    } else if (key === "twitter:image" || key === "twitter:image:src") {
      priorityCandidates.push({
        url: content,
        alt: pageTitle || "Imagen social",
        source: "Twitter Card",
      });
    }
  }

  // 2. Link rel="image_src"
  const linkRegex = /<link\b([^>]+)>/gi;
  while ((match = linkRegex.exec(html)) !== null) {
    const attrs = parseAttributes(match[1]);
    const rel = (attrs.rel || "").toLowerCase();
    if (rel.split(/\s+/).includes("image_src") && attrs.href) {
      priorityCandidates.push({
        url: attrs.href,
        alt: pageTitle || "Imagen enlazada",
        source: "Meta Link",
      });
    }
  }

  // 3. JSON-LD blocks
  const jsonLdRegex =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  while ((match = jsonLdRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as unknown;
      collectJsonLdImages(parsed, priorityCandidates, pageTitle);
    } catch {
      // Ignore invalid JSON-LD
    }
  }

  // 4. <img> tags
  const imgRegex = /<img\b([^>]+)>/gi;
  while ((match = imgRegex.exec(html)) !== null) {
    const attrs = parseAttributes(match[1]);
    const w = attrs.width ? Number(attrs.width) : NaN;
    const h = attrs.height ? Number(attrs.height) : NaN;
    if ((Number.isFinite(w) && w > 0 && w < 60) || (Number.isFinite(h) && h > 0 && h < 60)) {
      continue;
    }

    let rawSrc =
      attrs["data-src"] ||
      attrs["data-lazy-src"] ||
      attrs["data-original"] ||
      attrs.src ||
      "";

    if (!rawSrc && attrs.srcset) {
      const firstEntry = attrs.srcset.split(",")[0]?.trim().split(/\s+/)[0];
      if (firstEntry) rawSrc = firstEntry;
    }

    if (!rawSrc) continue;
    imgCandidates.push({
      url: rawSrc,
      alt: attrs.alt || attrs.title || pageTitle || "Imagen de la página",
      source: "Página web",
    });
  }

  const resolvedList: { url: string; alt: string; source: string }[] = [];
  const seen = new Set<string>();

  for (const cand of [...priorityCandidates, ...imgCandidates]) {
    let absUrl: string;
    try {
      absUrl = new URL(cand.url, baseUrl).toString();
    } catch {
      continue;
    }
    if (isLikelyJunkImageUrl(absUrl)) continue;
    if (seen.has(absUrl)) continue;
    seen.add(absUrl);
    resolvedList.push({
      url: absUrl,
      alt: cand.alt,
      source: cand.source,
    });
    if (resolvedList.length >= 16) break;
  }

  return {
    pageTitle,
    images: resolvedList,
  };
}
