import publicationDates from "./publicationDates.json";
import type {
  CatalogData,
  CatalogImage,
  CollectionDefinition,
  CollectionPack,
  DollItem,
  StoredCollectionPack,
} from "../types";

export const EDITORIAL_PALETTE = [
  "#e11d74",
  "#9333ea",
  "#0284c7",
  "#d97706",
  "#059669",
  "#dc2626",
  "#7c3aed",
  "#0d9488",
  "#db2777",
  "#4f46e5",
  "#ca8a04",
  "#2563eb",
  "#be123c",
  "#0891b2",
  "#16a34a",
  "#c026d3",
] as const;

export function slugifyId(text: string): string {
  const cleaned = (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "collection";
}

export function shortHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function hashColorFromPalette(name: string): string {
  const clean = (name || "").trim().toLowerCase();
  if (!clean) return EDITORIAL_PALETTE[0];
  let h = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return EDITORIAL_PALETTE[(h >>> 0) % EDITORIAL_PALETTE.length];
}

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function toSmartThumbUrl(url: string, size = 500): string {
  if (!url || !url.startsWith("http")) return url;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (
      host.includes("squarespace-cdn.com") ||
      host.includes("squarespace.com")
    ) {
      u.searchParams.set("format", `${size}w`);
      return u.toString();
    }
    if (
      host.includes("shopify.com") ||
      u.pathname.toLowerCase().includes("/cdn/shop/")
    ) {
      u.searchParams.set("width", String(size));
      return u.toString();
    }
    if (
      host.includes("blogspot.com") ||
      host.includes("googleusercontent.com")
    ) {
      u.pathname = u.pathname.replace(/\/s0(?=\/[^/]+$)/, `/s${size}`);
      return u.toString();
    }
  } catch {
    // Keep original URL
  }
  return url;
}

export function getCollectionAccentColor(
  brand?: string,
  collectionsByName?: Map<string, CollectionDefinition>,
): string {
  if (!brand?.trim()) return EDITORIAL_PALETTE[0];
  const col = collectionsByName?.get(brand);
  if (col?.accentColor?.trim()) return col.accentColor.trim();
  return hashColorFromPalette(brand);
}

export function getBrandShortLabel(
  brand?: string,
  collectionsByName?: Map<string, CollectionDefinition>,
): string {
  const clean = (brand || "").trim();
  if (!clean) return "";
  const col = collectionsByName?.get(clean);
  if (col?.shortLabel?.trim()) return col.shortLabel.trim();
  if (clean.length <= 10) return clean;
  const initials = clean
    .split(/[\s\-_/]+/)
    .map((part) => part.replace(/[^a-zA-Z0-9]/g, ""))
    .filter(Boolean)
    .map((part) => part[0].toUpperCase())
    .join("");
  if (initials.length >= 2) return initials.slice(0, 4);
  return clean.slice(0, 8);
}

const GENERIC_CATEGORY_BUCKETS = new Set([
  "",
  "otros",
  "other",
  "general",
  "sin categoria",
  "sin categoría",
  "varios",
  "misc",
]);

export function deriveCoreCharactersFromItems(
  items: DollItem[],
  preferred?: string[],
  maxCount = 6,
): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const ch = (item.character || "").trim();
    const normCh = ch.toLowerCase();
    if (GENERIC_CATEGORY_BUCKETS.has(normCh)) continue;
    counts.set(ch, (counts.get(ch) || 0) + 1);
  }
  if (counts.size === 0) return [];

  const result: string[] = [];
  const seen = new Set<string>();

  if (preferred && preferred.length > 0) {
    for (const p of preferred) {
      const trimmed = p.trim();
      if (trimmed && counts.has(trimmed) && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
        if (result.length >= maxCount) return result;
      }
    }
  }

  const byFreq = [...counts.entries()]
    .filter(([name]) => !seen.has(name))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));

  for (const [name] of byFreq) {
    result.push(name);
    if (result.length >= maxCount) break;
  }

  return result;
}

export function deriveCollectionsFromCatalog(
  catalog: CatalogData,
): CollectionDefinition[] {
  const itemsByBrand = new Map<string, DollItem[]>();
  const fallbackBrand = (catalog.title || "Colección").trim() || "Colección";

  for (const item of catalog.items) {
    const brandName = (item.brand || fallbackBrand).trim();
    const list = itemsByBrand.get(brandName) || [];
    list.push(item);
    itemsByBrand.set(brandName, list);
  }

  const definedByName = new Map<string, CollectionDefinition>();
  for (const c of catalog.collections || []) {
    if (c?.name?.trim()) {
      definedByName.set(c.name.trim(), c);
    }
  }

  const orderedNames: string[] = [];
  const seen = new Set<string>();
  const pushName = (name?: string) => {
    const clean = (name || "").trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    orderedNames.push(clean);
  };

  for (const c of catalog.collections || []) pushName(c.name);
  for (const b of catalog.brands || []) {
    if (itemsByBrand.has(b.trim()) || definedByName.has(b.trim())) {
      pushName(b);
    }
  }
  for (const b of itemsByBrand.keys()) pushName(b);

  return orderedNames.map((name) => {
    const explicit = definedByName.get(name);
    const groupItems = itemsByBrand.get(name) || [];
    const id = explicit?.id?.trim() || slugifyId(name);
    const shortLabel =
      explicit?.shortLabel?.trim() || getBrandShortLabel(name);
    const accentColor =
      explicit?.accentColor?.trim() || hashColorFromPalette(name);
    const coreCharacters =
      explicit?.coreCharacters && explicit.coreCharacters.length > 0
        ? explicit.coreCharacters
        : deriveCoreCharactersFromItems(
            groupItems,
            catalog.coreCharacters,
            6,
          );

    return {
      ...explicit,
      id,
      name,
      shortLabel,
      accentColor,
      coreCharacters,
      updatedAt: explicit?.updatedAt || catalog.generatedAt || undefined,
      isBuiltIn: true,
    };
  });
}

export interface MergedCatalogResult {
  allCollections: CollectionDefinition[];
  activeCollections: CollectionDefinition[];
  collectionsByName: Map<string, CollectionDefinition>;
  collectionsById: Map<string, CollectionDefinition>;
  allItemsByCollectionId: Map<string, DollItem[]>;
  items: DollItem[];
  coreCharacters: string[];
  brands: string[];
  itemCountsByCollectionId: Map<string, number>;
  imageCountsByCollectionId: Map<string, number>;
}

export function mergeCatalogSources(params: {
  baseCatalog: CatalogData;
  extraStaticPacks: CollectionPack[];
  importedPacks: StoredCollectionPack[];
  disabledCollectionIds?: Set<string>;
}): MergedCatalogResult {
  const {
    baseCatalog,
    extraStaticPacks,
    importedPacks,
    disabledCollectionIds = new Set<string>(),
  } = params;

  const builtInCols = deriveCollectionsFromCatalog(baseCatalog);
  const colOrder: string[] = [];
  const colMetaMap = new Map<string, CollectionDefinition>();
  const colItemsMap = new Map<string, DollItem[]>();

  const registerCollection = (
    col: CollectionDefinition,
    colItems: DollItem[],
  ) => {
    const id = col.id?.trim() || slugifyId(col.name);
    const normalized: CollectionDefinition = {
      ...col,
      id,
      name: col.name.trim(),
      shortLabel: col.shortLabel?.trim() || getBrandShortLabel(col.name),
      accentColor: col.accentColor?.trim() || hashColorFromPalette(col.name),
      coreCharacters:
        col.coreCharacters && col.coreCharacters.length > 0
          ? col.coreCharacters
          : deriveCoreCharactersFromItems(colItems, undefined, 6),
    };
    if (!colMetaMap.has(id)) {
      colOrder.push(id);
    }
    colMetaMap.set(id, normalized);

    const stamped = colItems.map((item) => ({
      ...item,
      brand: item.brand?.trim() || normalized.name,
      collectionId: id,
    }));
    colItemsMap.set(id, stamped);
  };

  // 1. Built-in collections from /catalogo_colecciones.json
  const fallbackBrand =
    (baseCatalog.title || "Colección").trim() || "Colección";
  const builtInIdByName = new Map(
    builtInCols.map((c) => [c.name, c.id]),
  );
  const builtInItemBuckets = new Map<string, DollItem[]>();
  for (const col of builtInCols) {
    builtInItemBuckets.set(col.id, []);
  }
  for (const item of baseCatalog.items) {
    const brandName = (item.brand || fallbackBrand).trim();
    const cid = builtInIdByName.get(brandName) || slugifyId(brandName);
    const arr = builtInItemBuckets.get(cid) || [];
    const releaseDate = item.releaseDate ?? (publicationDates as Record<string, string>)[item.id];
    arr.push(releaseDate ? { ...item, releaseDate, year: Number(releaseDate.slice(0, 4)) } : item);
    builtInItemBuckets.set(cid, arr);
  }
  for (const col of builtInCols) {
    registerCollection(col, builtInItemBuckets.get(col.id) || []);
  }

  // 2. Extra static packs from /collections/index.json
  for (const pack of extraStaticPacks) {
    if (!pack?.collection?.name) continue;
    registerCollection(
      { ...pack.collection, isBuiltIn: true },
      pack.items || [],
    );
  }

  // 3. Browser-imported packs (enabled flag + disabledCollectionIds both honored)
  const importedDisabledSet = new Set<string>();
  for (const stored of importedPacks) {
    const col = stored.pack?.collection;
    if (!col?.name) continue;
    const cid = stored.id || col.id || slugifyId(col.name);
    if (!stored.enabled) {
      importedDisabledSet.add(cid);
    }
    registerCollection(
      { ...col, id: cid, isBuiltIn: false },
      stored.pack.items || [],
    );
  }

  const allCollections: CollectionDefinition[] = [];
  const activeCollections: CollectionDefinition[] = [];
  const collectionsByName = new Map<string, CollectionDefinition>();
  const collectionsById = new Map<string, CollectionDefinition>();
  const itemCountsByCollectionId = new Map<string, number>();
  const imageCountsByCollectionId = new Map<string, number>();

  const mergedItemById = new Map<string, DollItem>();
  const mergedItemOrder: string[] = [];

  for (const cid of colOrder) {
    const col = colMetaMap.get(cid);
    if (!col) continue;
    const colItems = colItemsMap.get(cid) || [];
    allCollections.push(col);
    collectionsById.set(col.id, col);
    collectionsByName.set(col.name, col);

    itemCountsByCollectionId.set(col.id, colItems.length);
    imageCountsByCollectionId.set(
      col.id,
      colItems.reduce((acc, it) => acc + (it.count || it.images.length), 0),
    );

    const isDisabled =
      disabledCollectionIds.has(col.id) || importedDisabledSet.has(col.id);
    if (isDisabled) continue;

    activeCollections.push(col);
    for (const item of colItems) {
      if (!mergedItemById.has(item.id)) {
        mergedItemOrder.push(item.id);
      }
      mergedItemById.set(item.id, item);
    }
  }

  const items = mergedItemOrder
    .map((id) => mergedItemById.get(id))
    .filter((x): x is DollItem => Boolean(x));

  const coreSet = new Set<string>();
  const coreCharacters: string[] = [];
  for (const col of activeCollections) {
    for (const ch of col.coreCharacters || []) {
      if (!coreSet.has(ch)) {
        coreSet.add(ch);
        coreCharacters.push(ch);
      }
    }
  }

  const brands = activeCollections.map((c) => c.name);

  return {
    allCollections,
    activeCollections,
    collectionsByName,
    collectionsById,
    allItemsByCollectionId: colItemsMap,
    items,
    coreCharacters,
    brands,
    itemCountsByCollectionId,
    imageCountsByCollectionId,
  };
}

function getGenerationRank(
  gen: string,
  explicitOrderMap: Map<string, number>,
): { tier: number; num: number; label: string } {
  const explicit = explicitOrderMap.get(gen);
  if (explicit !== undefined) {
    return { tier: 0, num: explicit, label: gen };
  }
  const genMatch = gen.match(
    /^(?:g|gen|generaci[oó]n|series?|wave|ola)\s*0*(\d+)\b/i,
  );
  if (genMatch) {
    return { tier: 1, num: Number(genMatch[1]), label: gen };
  }
  const yearMatch = gen.match(/\b(19\d{2}|20\d{2})\b/);
  if (yearMatch) {
    return { tier: 2, num: Number(yearMatch[1]), label: gen };
  }
  return { tier: 3, num: 0, label: gen };
}

export function sortGenerationsGeneric(
  gens: string[],
  collections?: CollectionDefinition[],
): string[] {
  const explicitOrderMap = new Map<string, number>();
  let idx = 0;
  for (const col of collections || []) {
    for (const g of col.generationOrder || []) {
      if (!explicitOrderMap.has(g)) {
        explicitOrderMap.set(g, idx);
        idx += 1;
      }
    }
  }

  return [...gens].sort((a, b) => {
    const ra = getGenerationRank(a, explicitOrderMap);
    const rb = getGenerationRank(b, explicitOrderMap);
    if (ra.tier !== rb.tier) return ra.tier - rb.tier;
    if (ra.num !== rb.num) return ra.num - rb.num;
    return ra.label.localeCompare(rb.label, "es");
  });
}

export type CollectionImportResult =
  | {
      ok: true;
      packs: CollectionPack[];
      warnings: string[];
      totalItems: number;
      totalImages: number;
    }
  | { ok: false; error: string };

function normalizeText(val: unknown): string {
  return typeof val === "string"
    ? val.trim()
    : typeof val === "number" && Number.isFinite(val)
      ? String(val)
      : "";
}

function normalizeStringList(val: unknown, splitDelimiters = false): string[] {
  if (Array.isArray(val)) {
    return val
      .map((x) => normalizeText(x))
      .filter(Boolean);
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (splitDelimiters) {
      return trimmed
        .split(/\s*[|,]\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return [trimmed];
  }
  return [];
}

function parseYear(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) {
    const y = Math.trunc(val);
    return y >= 1800 && y <= 2100 ? y : null;
  }
  if (typeof val === "string") {
    const match = val.trim().match(/\b(18\d{2}|19\d{2}|20\d{2})\b/);
    if (match) {
      return Number(match[1]);
    }
  }
  return null;
}

function fileNameToCollectionName(fileName?: string): string {
  if (!fileName) return "Nueva Colección";
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  if (!base) return "Nueva Colección";
  return base.replace(/\b\w/g, (m) => m.toUpperCase());
}

function extractFilenameFromUrl(url: string, fallback: string): string {
  try {
    const u = new URL(url);
    const seg = u.pathname.split("/").filter(Boolean).pop();
    if (seg) return decodeURIComponent(seg).slice(0, 80);
  } catch {
    // ignore
  }
  return fallback;
}

function normalizeImportedItem(
  raw: Record<string, unknown>,
  rowIndex: number,
  collectionId: string,
  collectionName: string,
  warnings: string[],
  usedIds: Set<string>,
): DollItem | null {
  const title =
    normalizeText(raw.title) ||
    normalizeText(raw.titulo) ||
    normalizeText(raw.name) ||
    normalizeText(raw.nombre);

  if (!title) {
    warnings.push(`Elemento #${rowIndex + 1} omitido: falta el título.`);
    return null;
  }

  const character =
    normalizeText(raw.character) ||
    normalizeText(raw.personaje) ||
    normalizeText(raw.category) ||
    normalizeText(raw.categoria) ||
    "General";

  const line =
    normalizeText(raw.line) ||
    normalizeText(raw.linea) ||
    normalizeText(raw.series) ||
    normalizeText(raw.serie) ||
    "General";

  const type =
    normalizeText(raw.type) ||
    normalizeText(raw.tipo) ||
    "Artículo";

  const date = normalizeText(raw.releaseDate ?? raw.release_date);
  const releaseDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date) ? date : undefined;
  const year = releaseDate ? Number(date.slice(0, 4)) : parseYear(raw.year ?? raw.anio ?? raw.ano);
  const generation =
    normalizeText(raw.generation) ||
    normalizeText(raw.generacion) ||
    normalizeText(raw.era) ||
    undefined;

  const source =
    normalizeText(raw.source) ||
    normalizeText(raw.fuente) ||
    normalizeText(raw.provider) ||
    normalizeText(raw.proveedor) ||
    undefined;

  const rawUrl = normalizeText(raw.url) || normalizeText(raw.link);
  const safeUrl = rawUrl && isSafeHttpUrl(rawUrl) ? rawUrl : "";
  if (rawUrl && !safeUrl) {
    warnings.push(`"${title}": URL de ficha ignorada por no ser http/https.`);
  }

  const badges = normalizeStringList(raw.badges ?? raw.etiquetas, true);
  const tags = normalizeStringList(raw.tags, true);

  // Normalize images from array or cover/image strings
  const images: CatalogImage[] = [];
  const seenSrc = new Set<string>();

  const pushImageEntry = (
    srcRaw: string,
    thumbRaw?: string,
    nameRaw?: string,
    providerRaw?: string,
  ) => {
    const src = srcRaw.trim();
    if (!src) return;
    if (!isSafeHttpUrl(src)) {
      warnings.push(`"${title}": imagen omitida (URL inválida o insegura).`);
      return;
    }
    if (seenSrc.has(src)) return;
    seenSrc.add(src);
    const thumb =
      thumbRaw && isSafeHttpUrl(thumbRaw)
        ? thumbRaw.trim()
        : toSmartThumbUrl(src);
    images.push({
      src,
      thumb,
      name:
        nameRaw?.trim() ||
        extractFilenameFromUrl(src, `img_${images.length + 1}.jpg`),
      provider: providerRaw?.trim() || source || undefined,
    });
  };

  if (Array.isArray(raw.images)) {
    for (const entry of raw.images) {
      if (typeof entry === "string") {
        pushImageEntry(entry);
      } else if (entry && typeof entry === "object") {
        const obj = entry as Record<string, unknown>;
        const src = normalizeText(obj.src) || normalizeText(obj.url);
        const thumb = normalizeText(obj.thumb);
        const name = normalizeText(obj.name);
        const prov = normalizeText(obj.provider);
        pushImageEntry(src, thumb, name, prov);
      }
    }
  } else if (typeof raw.images === "string" && raw.images.trim()) {
    const parts = raw.images
      .split(/\s*\|\s*|\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      pushImageEntry(part);
    }
  }

  const rawCover =
    normalizeText(raw.cover) ||
    normalizeText(raw.portada) ||
    normalizeText(raw.image) ||
    normalizeText(raw.imagen);
  if (rawCover && isSafeHttpUrl(rawCover) && images.length === 0) {
    pushImageEntry(rawCover);
  }

  const cover =
    (rawCover && isSafeHttpUrl(rawCover) ? rawCover : "") ||
    images[0]?.thumb ||
    images[0]?.src ||
    "";
  const hover =
    images.length > 1 ? images[1].thumb || images[1].src || "" : "";

  const baseIdRaw = normalizeText(raw.id);
  let itemId =
    baseIdRaw ||
    `${collectionId}-${slugifyId(title).slice(0, 44)}-${shortHash(
      `${title}|${character}|${line}|${year ?? ""}|${rowIndex}`,
    )}`;
  if (usedIds.has(itemId)) {
    let suffix = 2;
    while (usedIds.has(`${itemId}-${suffix}`)) {
      suffix += 1;
    }
    itemId = `${itemId}-${suffix}`;
  }
  usedIds.add(itemId);

  let attributes: Record<string, string> | undefined;
  if (raw.attributes && typeof raw.attributes === "object" && !Array.isArray(raw.attributes)) {
    const cleanAttrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw.attributes as Record<string, unknown>)) {
      const val = normalizeText(v);
      if (k.trim() && val) cleanAttrs[k.trim()] = val;
    }
    if (Object.keys(cleanAttrs).length > 0) attributes = cleanAttrs;
  }

  return {
    id: itemId,
    title,
    brand: collectionName,
    collectionId,
    character,
    line,
    type,
    year,
    releaseDate,
    generation,
    source,
    badges,
    tags,
    url: safeUrl,
    folder: normalizeText(raw.folder),
    cover,
    hover,
    count: images.length,
    images,
    attributes,
  };
}

function finalizeCollectionPack(
  meta: Partial<CollectionDefinition>,
  rawItems: Record<string, unknown>[],
  warnings: string[],
): CollectionPack | null {
  const name = (meta.name || "Nueva Colección").trim();
  const id = (meta.id || slugifyId(name)).trim() || "collection";
  const usedIds = new Set<string>();
  const items: DollItem[] = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const normalized = normalizeImportedItem(
      rawItems[i],
      i,
      id,
      name,
      warnings,
      usedIds,
    );
    if (normalized) items.push(normalized);
  }

  if (items.length === 0) return null;

  const coreCharacters =
    meta.coreCharacters && meta.coreCharacters.length > 0
      ? meta.coreCharacters
      : deriveCoreCharactersFromItems(items, undefined, 6);

  return {
    schemaVersion: 1,
    collection: {
      id,
      name,
      shortLabel: meta.shortLabel?.trim() || getBrandShortLabel(name),
      accentColor: meta.accentColor?.trim() || hashColorFromPalette(name),
      description: meta.description?.trim() || undefined,
      coreCharacters,
      generationOrder: meta.generationOrder,
      collectorTerms: meta.collectorTerms,
      collabTerms: meta.collabTerms,
      source: meta.source?.trim() || undefined,
      updatedAt: meta.updatedAt || new Date().toISOString(),
      isBuiltIn: false,
    },
    items,
  };
}

function parseCsvRows(text: string): string[][] {
  const firstNewline = text.search(/\r?\n/);
  const headerLine = firstNewline === -1 ? text : text.slice(0, firstNewline);
  let commaCount = 0;
  let semiCount = 0;
  let inQ = false;
  for (let i = 0; i < headerLine.length; i += 1) {
    const ch = headerLine[i];
    if (ch === '"') inQ = !inQ;
    else if (!inQ) {
      if (ch === ",") commaCount += 1;
      else if (ch === ";") semiCount += 1;
    }
  }
  const sep = semiCount > commaCount ? ";" : ",";

  const rows: string[][] = [];
  let curRow: string[] = [];
  let curCell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          curCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        curCell += ch;
      }
      continue;
    }

    if (ch === '"' && curCell.length === 0) {
      inQuotes = true;
    } else if (ch === sep) {
      curRow.push(curCell);
      curCell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      curRow.push(curCell);
      if (curRow.some((c) => c.trim() !== "")) rows.push(curRow);
      curRow = [];
      curCell = "";
    } else if (ch === "\n") {
      curRow.push(curCell);
      if (curRow.some((c) => c.trim() !== "")) rows.push(curRow);
      curRow = [];
      curCell = "";
    } else {
      curCell += ch;
    }
  }

  curRow.push(curCell);
  if (curRow.some((c) => c.trim() !== "")) {
    rows.push(curRow);
  }

  return rows;
}

const CSV_HEADER_MAP: Record<string, string> = {
  id: "id",
  title: "title",
  titulo: "title",
  name: "title",
  nombre: "title",
  pieza: "title",
  item: "title",
  brand: "brand",
  collection: "brand",
  coleccion: "brand",
  franquicia: "brand",
  marca: "brand",
  character: "character",
  personaje: "character",
  category: "character",
  categoria: "character",
  sujeto: "character",
  line: "line",
  linea: "line",
  series: "line",
  serie: "line",
  subcoleccion: "line",
  type: "type",
  tipo: "type",
  formato: "type",
  year: "year",
  anio: "year",
  ano: "year",
  fecha: "year",
  generation: "generation",
  generacion: "generation",
  era: "generation",
  wave: "generation",
  ola: "generation",
  source: "source",
  fuente: "source",
  provider: "source",
  proveedor: "source",
  badges: "badges",
  insignias: "badges",
  tags: "tags",
  etiquetas: "tags",
  url: "url",
  link: "url",
  enlace: "url",
  cover: "cover",
  portada: "cover",
  image: "cover",
  imagen: "cover",
  images: "images",
  imagenes: "images",
  fotos: "images",
  gallery: "images",
  galeria: "images",
};

function normalizeCsvHeaderKey(header: string): string {
  return header
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function parseCollectionImport(
  rawText: string,
  options?: {
    fileName?: string;
    fallbackCollectionName?: string;
    accentColor?: string;
    shortLabel?: string;
  },
): CollectionImportResult {
  const cleanText = (rawText || "").replace(/^\uFEFF/, "").trim();
  if (!cleanText) {
    return { ok: false, error: "El archivo o texto está vacío." };
  }

  const fallbackName =
    options?.fallbackCollectionName?.trim() ||
    fileNameToCollectionName(options?.fileName);
  const warnings: string[] = [];
  const packs: CollectionPack[] = [];

  if (cleanText.startsWith("{") || cleanText.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleanText);
    } catch (err) {
      return {
        ok: false,
        error: `JSON inválido: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    if (Array.isArray(parsed)) {
      const rows = parsed.filter(
        (x): x is Record<string, unknown> => Boolean(x && typeof x === "object"),
      );
      const pack = finalizeCollectionPack(
        {
          name: fallbackName,
          accentColor: options?.accentColor,
          shortLabel: options?.shortLabel,
        },
        rows,
        warnings,
      );
      if (pack) packs.push(pack);
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;

      // Canonical CollectionPack
      if (
        obj.collection &&
        typeof obj.collection === "object" &&
        Array.isArray(obj.items)
      ) {
        const colRaw = obj.collection as Record<string, unknown>;
        const colName = normalizeText(colRaw.name) || fallbackName;
        const rows = obj.items.filter(
          (x): x is Record<string, unknown> => Boolean(x && typeof x === "object"),
        );
        const pack = finalizeCollectionPack(
          {
            id: normalizeText(colRaw.id) || undefined,
            name: colName,
            shortLabel:
              normalizeText(colRaw.shortLabel) || options?.shortLabel,
            accentColor:
              normalizeText(colRaw.accentColor) || options?.accentColor,
            description: normalizeText(colRaw.description) || undefined,
            coreCharacters: normalizeStringList(colRaw.coreCharacters, true),
            generationOrder: normalizeStringList(colRaw.generationOrder, false),
            collectorTerms: normalizeStringList(colRaw.collectorTerms, true),
            collabTerms: normalizeStringList(colRaw.collabTerms, true),
            source: normalizeText(colRaw.source) || undefined,
          },
          rows,
          warnings,
        );
        if (pack) packs.push(pack);
      } else if (Array.isArray(obj.items)) {
        // Multi-brand CatalogData
        const rawItems = obj.items.filter(
          (x): x is Record<string, unknown> => Boolean(x && typeof x === "object"),
        );
        const explicitCollections = Array.isArray(obj.collections)
          ? obj.collections.filter(
              (c): c is Record<string, unknown> =>
                Boolean(c && typeof c === "object"),
            )
          : [];
        const metaByName = new Map<string, Partial<CollectionDefinition>>();
        for (const c of explicitCollections) {
          const cname = normalizeText(c.name);
          if (!cname) continue;
          metaByName.set(cname, {
            id: normalizeText(c.id) || undefined,
            name: cname,
            shortLabel: normalizeText(c.shortLabel) || undefined,
            accentColor: normalizeText(c.accentColor) || undefined,
            description: normalizeText(c.description) || undefined,
            coreCharacters: normalizeStringList(c.coreCharacters, true),
            generationOrder: normalizeStringList(c.generationOrder, false),
            collectorTerms: normalizeStringList(c.collectorTerms, true),
            collabTerms: normalizeStringList(c.collabTerms, true),
          });
        }

        const defaultGroupName = normalizeText(obj.title) || fallbackName;
        const grouped = new Map<string, Record<string, unknown>[]>();
        for (const row of rawItems) {
          const brandName =
            normalizeText(row.brand) ||
            normalizeText(row.collection) ||
            normalizeText(row.coleccion) ||
            defaultGroupName;
          const bucket = grouped.get(brandName) || [];
          bucket.push(row);
          grouped.set(brandName, bucket);
        }

        for (const [groupName, groupRows] of grouped.entries()) {
          const explicitMeta = metaByName.get(groupName);
          const pack = finalizeCollectionPack(
            {
              ...explicitMeta,
              name: groupName,
              accentColor:
                explicitMeta?.accentColor ||
                (grouped.size === 1 ? options?.accentColor : undefined),
              shortLabel:
                explicitMeta?.shortLabel ||
                (grouped.size === 1 ? options?.shortLabel : undefined),
              coreCharacters:
                explicitMeta?.coreCharacters?.length
                  ? explicitMeta.coreCharacters
                  : normalizeStringList(obj.coreCharacters, true),
            },
            groupRows,
            warnings,
          );
          if (pack) packs.push(pack);
        }
      } else {
        return {
          ok: false,
          error:
            "Formato JSON no reconocido. Se esperaba un CollectionPack ({ collection, items }), un catálogo ({ items }) o un array de artículos ([...]).",
        };
      }
    }
  } else {
    // CSV parsing
    const rows = parseCsvRows(cleanText);
    if (rows.length < 2) {
      return {
        ok: false,
        error:
          "El CSV necesita una fila de cabeceras y al menos una fila de datos.",
      };
    }

    const rawHeaders = rows[0];
    const mappedHeaders = rawHeaders.map((h) => {
      const normKey = normalizeCsvHeaderKey(h);
      return {
        original: h.trim(),
        canonical: CSV_HEADER_MAP[normKey] || null,
      };
    });

    const hasTitle = mappedHeaders.some((h) => h.canonical === "title");
    if (!hasTitle) {
      return {
        ok: false,
        error:
          "No se encontró columna de título en el CSV (usa 'title', 'titulo', 'name' o 'nombre').",
      };
    }

    const grouped = new Map<string, Record<string, unknown>[]>();
    for (let r = 1; r < rows.length; r += 1) {
      const cells = rows[r];
      const itemObj: Record<string, unknown> = {};
      const attrs: Record<string, string> = {};

      for (let c = 0; c < mappedHeaders.length; c += 1) {
        const val = (cells[c] || "").trim();
        if (!val) continue;
        const header = mappedHeaders[c];
        if (header.canonical) {
          itemObj[header.canonical] = val;
        } else if (header.original) {
          attrs[header.original] = val;
        }
      }

      if (Object.keys(attrs).length > 0) {
        itemObj.attributes = attrs;
      }

      const groupName = normalizeText(itemObj.brand) || fallbackName;
      const bucket = grouped.get(groupName) || [];
      bucket.push(itemObj);
      grouped.set(groupName, bucket);
    }

    for (const [groupName, groupRows] of grouped.entries()) {
      const pack = finalizeCollectionPack(
        {
          name: groupName,
          accentColor: grouped.size === 1 ? options?.accentColor : undefined,
          shortLabel: grouped.size === 1 ? options?.shortLabel : undefined,
        },
        groupRows,
        warnings,
      );
      if (pack) packs.push(pack);
    }
  }

  if (packs.length === 0) {
    return {
      ok: false,
      error: "No se encontró ningún artículo válido con título.",
    };
  }

  const totalItems = packs.reduce((acc, p) => acc + p.items.length, 0);
  const totalImages = packs.reduce(
    (acc, p) => acc + p.items.reduce((sum, it) => sum + it.count, 0),
    0,
  );

  return {
    ok: true,
    packs,
    warnings,
    totalItems,
    totalImages,
  };
}

export function buildCollectionPackFromItems(
  collection: CollectionDefinition,
  items: DollItem[],
): CollectionPack {
  return {
    schemaVersion: 1,
    collection: {
      ...collection,
      updatedAt: new Date().toISOString(),
    },
    items,
  };
}

export function createSampleCollectionPackJson(): string {
  const sample: CollectionPack = {
    schemaVersion: 1,
    collection: {
      id: "coleccion-demo",
      name: "Colección Demo",
      shortLabel: "DEMO",
      accentColor: "#0284c7",
      description: "Plantilla estándar CollectionPack v1 para importar cualquier colección.",
      coreCharacters: ["Modelo Alpha", "Modelo Beta"],
      collectorTerms: ["Collector", "Edición Limitada"],
      collabTerms: [" x "],
    },
    items: [
      {
        id: "coleccion-demo-alpha-01",
        title: "Figura Alpha · Primera Edición",
        brand: "Colección Demo",
        collectionId: "coleccion-demo",
        character: "Modelo Alpha",
        line: "Serie Inaugural",
        type: "Edición Estándar",
        year: 2024,
        generation: "Serie 1",
        source: "Archivo Demo",
        badges: ["Primera Edición"],
        tags: ["serie-1", "2024"],
        url: "https://example.com/alpha-01",
        folder: "",
        cover: "https://images.unsplash.com/photo-1558679908-541bcf1249ff?w=500",
        hover: "",
        count: 1,
        images: [
          {
            src: "https://images.unsplash.com/photo-1558679908-541bcf1249ff?w=1200",
            thumb: "https://images.unsplash.com/photo-1558679908-541bcf1249ff?w=500",
            name: "alpha_01.jpg",
            provider: "Archivo Demo",
          },
        ],
        attributes: {
          Escala: "1/6",
          Material: "Vinilo",
        },
      },
      {
        id: "coleccion-demo-beta-02",
        title: "Figura Beta · Collector",
        brand: "Colección Demo",
        collectionId: "coleccion-demo",
        character: "Modelo Beta",
        line: "Ediciones Especiales",
        type: "Collector",
        year: 2025,
        generation: "Collector",
        source: "Archivo Demo",
        badges: ["Collector"],
        tags: ["collector", "2025"],
        url: "https://example.com/beta-02",
        folder: "",
        cover: "https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=500",
        hover: "",
        count: 1,
        images: [
          {
            src: "https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=1200",
            thumb: "https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=500",
            name: "beta_02.jpg",
            provider: "Archivo Demo",
          },
        ],
      },
    ],
  };
  return JSON.stringify(sample, null, 2);
}

export function createSampleCollectionCsv(): string {
  return [
    "title,brand,character,line,type,year,generation,source,badges,cover,images,url,Escala",
    '"Figura Alpha · Primera Edición","Colección Demo","Modelo Alpha","Serie Inaugural","Edición Estándar",2024,"Serie 1","Archivo Demo","Primera Edición","https://images.unsplash.com/photo-1558679908-541bcf1249ff?w=500","https://images.unsplash.com/photo-1558679908-541bcf1249ff?w=1200","https://example.com/alpha-01","1/6"',
    '"Figura Beta · Collector","Colección Demo","Modelo Beta","Ediciones Especiales","Collector",2025,"Collector","Archivo Demo","Collector","https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=500","https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=1200","https://example.com/beta-02","1/6"',
  ].join("\n");
}

export interface AiPromptOptions {
  collectionName?: string;
  scope?: string;
  officialSources?: string;
  fandomSources?: string;
}

export function buildAiCollectionPrompt(opts?: AiPromptOptions): string {
  const rawName = opts?.collectionName?.trim() || "";
  const colName = rawName || "[EJ. Rainbow High / Pullip / Barbie Signature ...]";
  const colId = rawName ? slugifyId(rawName) : "slug-unico-en-minusculas";
  const shortLabel = rawName ? getBrandShortLabel(rawName) : "SIGLA";
  const brandInJson = rawName || "Nombre Oficial de la Colección";
  const scope =
    opts?.scope?.trim() ||
    "[EJ. Serie 1 y 2 / años 2020–2024 / solo ediciones Collector / línea concreta]";
  const official =
    opts?.officialSources?.trim() ||
    "[EJ. web oficial de la marca, tienda oficial, catálogo oficial]";
  const fandom =
    opts?.fandomSources?.trim() ||
    "[EJ. Wiki Fandom, archivo comunitario, base de datos de coleccionistas]";

  return `Actúa como un archivista y curador de catálogos de coleccionismo.
Quiero que generes un archivo JSON válido en formato **CollectionPack v1** para importar en mi gestor de colecciones.

### Datos de la colección que quiero recopilar
- **Colección / Franquicia:** ${colName}
- **Alcance de esta tanda:** ${scope}
- **Fuentes oficiales prioritarias:** ${official}
- **Fuentes de fandom / archivo prioritarias:** ${fandom}
- **Idioma de etiquetas y notas:** Español (mantén los nombres propios y títulos oficiales del producto en su idioma original si así se conocen)

---

### Reglas de recopilación (Oficial + Fandom/Archivo)
1. **Cruza ambas fuentes:**
   - Usa las **fuentes oficiales** para títulos oficiales, lanzamientos recientes, SKUs/códigos de producto, enlace oficial (\`url\`) y fotos promocionales limpias.
   - Usa las **fuentes de fandom / archivo** para completar líneas antiguas o descatalogadas, confirmar años/generaciones, detectar colaboraciones/exclusivas y aportar fotos adicionales (en caja, traseras, prototipos o ediciones regionales).
2. **Etiqueta siempre el origen de cada foto (\`provider\`):**
   - Cada imagen dentro de \`images\` debe indicar su \`provider\` real (ej. \`"Web Oficial"\`, \`"Tienda Oficial"\`, \`"Fandom Wiki"\`, \`"Archivo Comunidad"\`).
   - Si un mismo artículo aparece en ambas fuentes, **no lo dupliques**: unifícalo en un solo objeto combinando las imágenes de ambos proveedores y pon en \`source\` algo como \`"Web Oficial + Fandom Wiki"\`.
3. **Variantes y reediciones:**
   - Si existen variantes claramente distintas (ej. \`V1\` vs \`V2\`, \`Wave 1\` vs \`Wave 2\`, \`Reproducción\`, \`Edición EU/US\`), créalas como artículos separados con \`id\` distinto e indica la variante en \`title\` y en \`attributes.Variante\` para poder vincularlas luego como variantes juntas o separadas en la app.
4. **Cero alucinaciones en URLs y datos:**
   - **Nunca inventes URLs ni fechas.** Todas las URLs (\`url\`, \`cover\`, \`images[].src\`) deben ser \`https://\` reales y verificadas en tus fuentes.
   - \`images[].src\` y \`cover\` deben apuntar a **archivos de imagen directos** (\`.jpg\`, \`.png\`, \`.webp\` o CDN de imagen), nunca a páginas HTML.
   - Si no encuentras una imagen directa verificada para una pieza, deja \`"cover": ""\` y \`"images": []\`. Si no sabes el año con seguridad, pon \`"year": null\`.

---

### Formato JSON obligatorio (CollectionPack v1)
Devuelve **únicamente un bloque JSON válido** (sin texto antes ni después, sin comentarios y sin comas finales) siguiendo exactamente esta estructura:

{
  "schemaVersion": 1,
  "collection": {
    "id": "${colId}",
    "name": "${brandInJson}",
    "shortLabel": "${shortLabel}",
    "accentColor": "#0284c7",
    "description": "Resumen breve del catálogo recopilado y sus fuentes.",
    "coreCharacters": ["Personaje 1", "Personaje 2", "Personaje 3"],
    "generationOrder": ["G1", "G2", "Collector"],
    "collectorTerms": ["Collector", "Edición Limitada", "Exclusive"],
    "collabTerms": [" x ", "Crossover"],
    "source": "Nombre Fuente Oficial + Nombre Fuente Fandom"
  },
  "items": [
    {
      "id": "${colId}-linea-personaje-anio",
      "title": "Nombre completo oficial del artículo",
      "brand": "${brandInJson}",
      "character": "Personaje o categoría principal",
      "line": "Línea o serie exacta",
      "type": "Fashion Doll / Figura / Playset / Pack / Accesorio",
      "year": 2024,
      "generation": "G1 / Serie 1 / Collector",
      "source": "Web Oficial + Fandom Wiki",
      "badges": ["Collector"],
      "tags": ["serie-1", "2024"],
      "url": "https://url-de-la-ficha-oficial-o-archivo",
      "cover": "https://url-directa-de-la-portada.jpg",
      "images": [
        {
          "src": "https://url-directa-foto-oficial-1.jpg",
          "name": "oficial_01.jpg",
          "provider": "Web Oficial"
        },
        {
          "src": "https://url-directa-foto-archivo-caja.jpg",
          "name": "archivo_caja.jpg",
          "provider": "Fandom Wiki"
        }
      ],
      "attributes": {
        "SKU": "Código de producto si existe",
        "Exclusividad": "Tienda o evento si aplica",
        "Variante": "Ej. V1 / Reproducción (omitir si no aplica)"
      }
    }
  ]
}

### Reglas finales de calidad
- Todos los \`id\` dentro de \`items\` deben ser únicos, en minúsculas y sin tildes ni espacios.
- \`collection.name\` y \`items[].brand\` deben coincidir exactamente.
- \`year\` debe ser un número entero (ej. \`2023\`) o \`null\`.
- \`badges\` y \`tags\` deben ser siempre arrays de texto (pueden ir vacíos \`[]\`).
- Si la colección es muy grande, cubre de forma completa y precisa únicamente el alcance indicado arriba en vez de recortar artículos a medias.`;
}
