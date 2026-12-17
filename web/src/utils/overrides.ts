import type {
  CatalogImage,
  CatalogOverrideRecord,
  CustomVariantInput,
  DollItem,
  DollVariant,
  MergeMode,
  SiblingVariantLink,
  VariantDisplayBehavior,
  VariantDisplayMode,
} from "@/types";
import { toSmartThumbUrl } from "@/utils/collections";

export { toSmartThumbUrl };

export const LOCAL_OVERRIDES_KEY = "dolls_archive_admin_overrides_v1";

export const DEFAULT_PROVIDER_SUGGESTIONS = [
  "Oficial",
  "Archivo",
  "Catálogo",
  "Comunidad",
  "YouLoveIt",
  "Externo",
] as const;

export function collectAvailableProviders(items: DollItem[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const p of item.providers || []) {
      const clean = p.trim();
      if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
    }
    if (item.source) {
      for (const part of item.source.split("+")) {
        const clean = part.trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
  }
  for (const fallback of DEFAULT_PROVIDER_SUGGESTIONS) {
    if (!counts.has(fallback)) counts.set(fallback, 0);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))
    .map(([name]) => name);
}

export function inferImageProvider(
  url: string,
  fallbackSource?: string,
): string {
  if (fallbackSource?.trim()) {
    const first = fallbackSource.split("+")[0].trim();
    if (first) return first;
  }
  if (url) {
    try {
      const host = new URL(url).hostname
        .toLowerCase()
        .replace(/^(?:www|images|img|cdn|media|static)\./, "");
      if (host) return host;
    } catch {
      // Fall through to Externo
    }
  }
  return "Externo";
}

export function getProviderShortLabel(provider: string): string {
  const clean = (provider || "").trim();
  if (clean.length <= 18) return clean;
  return `${clean.slice(0, 16)}…`;
}

export function inferVariantLabel(
  childTitle: string,
  parentTitle: string,
): string {
  const vMatch = childTitle.match(
    /\b(V\d+|Wave\s*\d+|Edition\s*\d+|2-Pack|3-Pack|4-Pack|Reproduction|Re-?release|20th Anniversary|21st Birthday)\b/i,
  );
  if (vMatch) return vMatch[1];

  const parentClean = parentTitle.toLowerCase().trim();
  const childClean = childTitle.toLowerCase().trim();
  if (
    childClean.startsWith(parentClean) &&
    childTitle.length > parentTitle.length
  ) {
    const diff = childTitle
      .slice(parentTitle.length)
      .replace(/^[\s\-–—:]+/, "")
      .trim();
    if (diff) return diff;
  }
  return childTitle;
}

export function loadLocalOverrides(): Record<string, CatalogOverrideRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CatalogOverrideRecord>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalOverrides(
  overrides: Record<string, CatalogOverrideRecord>,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore quota errors
  }
}

type ResolvedChildMode = "images" | "grouped-variant" | "separated-variant";

function resolveChildMode(
  mergeMode: MergeMode | null | undefined,
  globalMode: VariantDisplayMode,
): ResolvedChildMode {
  switch (mergeMode) {
    case "variant-grouped":
      return "grouped-variant";
    case "variant-separate":
      return "separated-variant";
    case "variant":
      return globalMode === "separated"
        ? "separated-variant"
        : "grouped-variant";
    case "images":
    default:
      return "images";
  }
}

function resolveCustomVariantSeparated(
  behavior: VariantDisplayBehavior | undefined,
  globalMode: VariantDisplayMode,
): boolean {
  if (behavior === "grouped") return false;
  if (behavior === "separated") return true;
  return globalMode === "separated";
}

function deriveProviders(
  images: CatalogImage[],
  effectiveSource: string,
): string[] {
  const providerSet = new Set<string>();
  for (const img of images) {
    if (img.provider) providerSet.add(img.provider);
  }
  if (providerSet.size === 0 && effectiveSource) {
    for (const part of effectiveSource.split("+")) {
      const clean = part.trim();
      if (clean) providerSet.add(clean);
    }
  }
  return [...providerSet];
}

export function buildStandaloneItemFromBase(
  base: DollItem,
  ov: CatalogOverrideRecord | undefined,
  extraMeta?: {
    isVariantCard?: boolean;
    variantGroupId?: string;
    variantLabel?: string;
    hasForcedOverride?: boolean;
  },
): DollItem {
  const effectiveSource = ov?.source?.trim() || base.source || "";
  const hiddenSrcSet = new Set(ov?.hiddenImageSrcs || []);
  const vLabel =
    extraMeta?.variantLabel?.trim() ||
    ov?.variantLabel?.trim() ||
    "Principal";

  const baseImages: CatalogImage[] = base.images
    .filter((img) => !hiddenSrcSet.has(img.src))
    .map((img) => ({
      ...img,
      provider: img.provider || inferImageProvider(img.src, effectiveSource),
      variantId: "base",
      variantLabel: vLabel,
    }));

  const extraImages: CatalogImage[] = (ov?.extraImages || [])
    .filter((e) => Boolean(e?.src) && !hiddenSrcSet.has(e.src))
    .map((e, idx) => ({
      src: e.src,
      thumb: e.thumb || toSmartThumbUrl(e.src),
      name: e.name || `extra_${idx + 1}.jpg`,
      provider: e.provider || inferImageProvider(e.src, effectiveSource),
      variantId: "base",
      variantLabel: vLabel,
    }));

  const combinedImages = [...baseImages, ...extraImages];
  const providers = deriveProviders(combinedImages, effectiveSource);
  const coverCandidate =
    ov?.coverOverride?.trim() ||
    combinedImages[0]?.thumb ||
    combinedImages[0]?.src ||
    base.cover;
  const hoverCandidate =
    combinedImages.length > 1
      ? combinedImages[1].thumb || combinedImages[1].src
      : "";

  return {
    ...base,
    releaseDate: ov?.releaseDate || (ov?.year && ov.year !== base.year ? null : base.releaseDate),
    title: ov?.title?.trim() || base.title,
    brand: ov?.brand?.trim() || base.brand,
    character: ov?.character?.trim() || base.character,
    line: ov?.line?.trim() || base.line,
    type: ov?.type?.trim() || base.type,
    year:
      ov?.year !== undefined && ov?.year !== null ? ov.year : base.year,
    generation: ov?.generation?.trim() || base.generation,
    source:
      providers.length > 1
        ? providers.join(" + ")
        : providers[0] || effectiveSource,
    providers,
    badges: Array.isArray(ov?.badges) ? ov.badges : base.badges,
    adminNotes: ov?.adminNotes || undefined,
    hasAdminOverride: Boolean(ov || extraMeta?.hasForcedOverride),
    isVariantCard: extraMeta?.isVariantCard || undefined,
    variantGroupId: extraMeta?.variantGroupId || undefined,
    variantLabel: extraMeta?.variantLabel || undefined,
    cover: coverCandidate,
    hover: hoverCandidate,
    count: combinedImages.length,
    images: combinedImages,
  };
}

function buildVirtualVariantCard(
  parentCard: DollItem,
  cv: CustomVariantInput,
  hiddenSrcSet: Set<string>,
): DollItem {
  const effectiveSource = cv.provider?.trim() || parentCard.source || "";
  let cvImgs: CatalogImage[] = (cv.images || [])
    .filter((img) => Boolean(img?.src) && !hiddenSrcSet.has(img.src))
    .map((img, idx) => ({
      src: img.src,
      thumb: img.thumb || toSmartThumbUrl(img.src),
      name: img.name || `${cv.label}_${idx + 1}.jpg`,
      provider:
        img.provider ||
        cv.provider ||
        inferImageProvider(img.src, effectiveSource),
      variantId: cv.id,
      variantLabel: cv.label,
    }));

  if (cvImgs.length === 0 && (parentCard.cover || parentCard.images[0]?.src)) {
    const fallbackSrc = parentCard.images[0]?.src || parentCard.cover;
    const fallbackThumb = parentCard.cover || fallbackSrc;
    cvImgs = [
      {
        src: fallbackSrc,
        thumb: fallbackThumb,
        name: `${cv.label}.jpg`,
        provider: effectiveSource || "Catálogo",
        variantId: cv.id,
        variantLabel: cv.label,
      },
    ];
  }

  const providers = deriveProviders(cvImgs, effectiveSource);
  const cover =
    cvImgs[0]?.thumb || cvImgs[0]?.src || parentCard.cover || "";
  const hover =
    cvImgs.length > 1 ? cvImgs[1].thumb || cvImgs[1].src || "" : "";

  return {
    ...parentCard,
    id: `${parentCard.id}::var::${cv.id}`,
    title: `${parentCard.title} · ${cv.label}`,
    releaseDate: cv.year && cv.year !== parentCard.year ? null : parentCard.releaseDate,
    year: cv.year !== undefined && cv.year !== null ? cv.year : parentCard.year,
    source:
      providers.length > 1
        ? providers.join(" + ")
        : providers[0] || effectiveSource,
    providers,
    variants: undefined,
    mergedChildIds: undefined,
    siblingVariants: undefined,
    isVariantCard: true,
    isVirtualVariant: true,
    variantGroupId: parentCard.id,
    variantLabel: cv.label,
    hasAdminOverride: true,
    adminNotes: cv.notes || parentCard.adminNotes,
    cover,
    hover,
    count: cvImgs.length,
    images: cvImgs,
  };
}

// Catalog deletions remain reversible through the admin override history.
export function buildGalleryRemovalOverride(
  item: DollItem,
  overrides: Record<string, CatalogOverrideRecord>,
): CatalogOverrideRecord {
  const id = item.isVirtualVariant ? item.variantGroupId || item.id : item.id;
  const existing = overrides[id];
  const record: CatalogOverrideRecord = existing ? { ...existing } : {
    dollId: id, extraImages: [], hiddenImageSrcs: [], customVariants: [],
  };
  if (item.isVirtualVariant) {
    const variantId = item.id.slice(`${id}::var::`.length);
    return { ...record, customVariants: record.customVariants.filter((variant) => variant.id !== variantId) };
  }
  return { ...record, hidden: true };
}

// Reserved IDs let new catalog entries use the existing public, admin-writable
// overrides table, including local mode, without changing the database schema.
export const ADMIN_DOLL_PREFIX = "admin-doll:";

export function includeAdminCreatedDolls(
  baseItems: DollItem[],
  overrides: Record<string, CatalogOverrideRecord>,
): DollItem[] {
  const ids = new Set(baseItems.map((item) => item.id));
  const created: DollItem[] = [];
  for (const ov of Object.values(overrides)) {
    if (!ov.dollId.startsWith(ADMIN_DOLL_PREFIX) || ids.has(ov.dollId)) continue;
    created.push({
      id: ov.dollId, title: ov.title?.trim() || "Muñeca sin nombre", brand: ov.brand || undefined,
      character: ov.character || "Sin personaje", line: ov.line || "Sin línea",
      type: ov.type || "Muñeca", year: ov.year, releaseDate: ov.releaseDate, generation: ov.generation || undefined,
      source: ov.source || "Administración", badges: [], tags: [],
      url: "", folder: "", cover: "", hover: "", count: 0, images: [],
    });
  }
  return [...baseItems, ...created];
}

export function applyCatalogOverrides(
  baseItems: DollItem[],
  overridesMap: Record<string, CatalogOverrideRecord>,
  options?: { variantDisplayMode?: VariantDisplayMode },
): DollItem[] {
  baseItems = includeAdminCreatedDolls(baseItems, overridesMap);
  const globalMode: VariantDisplayMode =
    options?.variantDisplayMode === "separated" ? "separated" : "grouped";

  const baseById = new Map<string, DollItem>();
  for (const item of baseItems) {
    baseById.set(item.id, item);
  }

  // Partition children merged into a parent doll into folded vs separated
  const foldedChildrenByParent = new Map<
    string,
    { child: DollItem; ov: CatalogOverrideRecord; mode: "images" | "grouped-variant" }[]
  >();
  const separatedChildrenByParent = new Map<
    string,
    { child: DollItem; ov: CatalogOverrideRecord }[]
  >();
  const allLinkedChildrenByParent = new Map<string, string[]>();
  const suppressedChildIds = new Set<string>();

  for (const item of baseItems) {
    const ov = overridesMap[item.id];
    if (!ov || !ov.mergedIntoId) continue;
    const targetId = ov.mergedIntoId;
    if (targetId === item.id || !baseById.has(targetId)) continue;
    // Prevent chaining into a merged parent
    const targetOv = overridesMap[targetId];
    if (targetOv?.mergedIntoId) continue;

    const allList = allLinkedChildrenByParent.get(targetId) || [];
    allList.push(item.id);
    allLinkedChildrenByParent.set(targetId, allList);

    const resolved = resolveChildMode(ov.mergeMode, globalMode);
    suppressedChildIds.add(item.id);

    if (resolved === "separated-variant") {
      const sepList = separatedChildrenByParent.get(targetId) || [];
      sepList.push({ child: item, ov });
      separatedChildrenByParent.set(targetId, sepList);
    } else {
      const foldList = foldedChildrenByParent.get(targetId) || [];
      foldList.push({ child: item, ov, mode: resolved });
      foldedChildrenByParent.set(targetId, foldList);
    }
  }

  const output: DollItem[] = [];

  for (const base of baseItems) {
    // Children (either folded or emitted alongside their parent family) are handled via parent pass
    if (suppressedChildIds.has(base.id)) continue;

    const ov = overridesMap[base.id];
    if (ov?.hidden) continue;

    const effectiveSource = ov?.source?.trim() || base.source || "";
    const hiddenSrcSet = new Set(ov?.hiddenImageSrcs || []);

    // 1. Base images tagged with provider
    const baseImages: CatalogImage[] = base.images
      .filter((img) => !hiddenSrcSet.has(img.src))
      .map((img) => ({
        ...img,
        provider: img.provider || inferImageProvider(img.src, effectiveSource),
        variantId: "base",
        variantLabel: ov?.variantLabel?.trim() || "Principal",
      }));

    // 2. Extra images added by admin
    const extraImages: CatalogImage[] = (ov?.extraImages || [])
      .filter((e) => Boolean(e?.src) && !hiddenSrcSet.has(e.src))
      .map((e, idx) => ({
        src: e.src,
        thumb: e.thumb || toSmartThumbUrl(e.src),
        name: e.name || `extra_${idx + 1}.jpg`,
        provider: e.provider || inferImageProvider(e.src, effectiveSource),
        variantId: "base",
        variantLabel: ov?.variantLabel?.trim() || "Principal",
      }));

    const combinedImages: CatalogImage[] = [...baseImages, ...extraImages];
    const seenSrcs = new Set(combinedImages.map((i) => i.src));
    const variants: DollVariant[] = [];

    // 3. Folded children merged into this doll ("images" or "grouped-variant")
    const foldedChildren = foldedChildrenByParent.get(base.id) || [];
    for (const { child, ov: childOv, mode } of foldedChildren) {
      const childSource = childOv.source?.trim() || child.source || "";
      const childHiddenSrcSet = new Set(childOv.hiddenImageSrcs || []);
      const vLabel =
        childOv.variantLabel?.trim() ||
        inferVariantLabel(child.title, ov?.title || base.title);
      const vId = `merged-${child.id}`;

      const rawChildImages = [
        ...child.images,
        ...(childOv.extraImages || []).map((e, idx) => ({
          src: e.src,
          thumb: e.thumb || toSmartThumbUrl(e.src),
          name: e.name || `extra_${idx + 1}.jpg`,
          provider: e.provider || inferImageProvider(e.src, childSource),
        })),
      ];

      const childImgs: CatalogImage[] = rawChildImages
        .filter(
          (img) =>
            Boolean(img?.src) &&
            !hiddenSrcSet.has(img.src) &&
            !childHiddenSrcSet.has(img.src),
        )
        .map((img) => ({
          ...img,
          provider: img.provider || inferImageProvider(img.src, childSource),
          variantId: mode === "grouped-variant" ? vId : "base",
          variantLabel:
            mode === "grouped-variant"
              ? vLabel
              : ov?.variantLabel?.trim() || "Principal",
        }));

      if (mode === "grouped-variant" && childImgs.length > 0) {
        variants.push({
          id: vId,
          label: vLabel,
          sourceDollId: child.id,
          year: childOv.year ?? child.year,
          provider: childSource || childImgs[0]?.provider,
          notes: childOv.adminNotes || "",
          cover: childImgs[0].thumb || childImgs[0].src,
          images: childImgs,
        });
      }

      for (const img of childImgs) {
        if (!seenSrcs.has(img.src)) {
          seenSrcs.add(img.src);
          combinedImages.push(img);
        }
      }
    }

    // 4. Custom variants authored in Admin (partitioned by grouped vs separated)
    const groupedCustomVariants: CustomVariantInput[] = [];
    const separatedCustomVariants: CustomVariantInput[] = [];
    for (const cv of ov?.customVariants || []) {
      if (resolveCustomVariantSeparated(cv.displayBehavior, globalMode)) {
        separatedCustomVariants.push(cv);
      } else {
        groupedCustomVariants.push(cv);
      }
    }

    for (const cv of groupedCustomVariants) {
      const cvImgs: CatalogImage[] = (cv.images || [])
        .filter((img) => Boolean(img?.src) && !hiddenSrcSet.has(img.src))
        .map((img, idx) => ({
          src: img.src,
          thumb: img.thumb || toSmartThumbUrl(img.src),
          name: img.name || `${cv.label}_${idx + 1}.jpg`,
          provider:
            img.provider ||
            cv.provider ||
            inferImageProvider(img.src, effectiveSource),
          variantId: cv.id,
          variantLabel: cv.label,
        }));

      variants.push({
        id: cv.id,
        label: cv.label,
        year: cv.year ?? null,
        provider: cv.provider || cvImgs[0]?.provider,
        notes: cv.notes || "",
        cover: cvImgs[0]?.thumb || cvImgs[0]?.src || "",
        images: cvImgs,
      });

      for (const img of cvImgs) {
        if (!seenSrcs.has(img.src)) {
          seenSrcs.add(img.src);
          combinedImages.push(img);
        }
      }
    }

    // Prepend Principal variant if parent retains folded variants
    const finalVariants: DollVariant[] | undefined =
      variants.length > 0
        ? [
            {
              id: "base",
              label: ov?.variantLabel?.trim() || "Principal",
              year: ov?.year ?? base.year,
              provider: effectiveSource || baseImages[0]?.provider,
              cover:
                baseImages[0]?.thumb ||
                baseImages[0]?.src ||
                extraImages[0]?.thumb ||
                extraImages[0]?.src ||
                base.cover,
              images: [...baseImages, ...extraImages],
            },
            ...variants,
          ]
        : undefined;

    const providers = deriveProviders(combinedImages, effectiveSource);
    const coverCandidate =
      ov?.coverOverride?.trim() ||
      combinedImages[0]?.thumb ||
      combinedImages[0]?.src ||
      base.cover;
    const hoverCandidate =
      combinedImages.length > 1
        ? combinedImages[1].thumb || combinedImages[1].src
        : "";

    const linkedChildIds = allLinkedChildrenByParent.get(base.id) || [];

    const parentCard: DollItem = {
      ...base,
      releaseDate: ov?.releaseDate || (ov?.year && ov.year !== base.year ? null : base.releaseDate),
      title: ov?.title?.trim() || base.title,
      brand: ov?.brand?.trim() || base.brand,
      character: ov?.character?.trim() || base.character,
      line: ov?.line?.trim() || base.line,
      type: ov?.type?.trim() || base.type,
      year:
        ov?.year !== undefined && ov?.year !== null ? ov.year : base.year,
      generation: ov?.generation?.trim() || base.generation,
      source:
        providers.length > 1
          ? providers.join(" + ")
          : providers[0] || effectiveSource,
      providers,
      variants: finalVariants,
      mergedChildIds: linkedChildIds.length ? linkedChildIds : undefined,
      hasAdminOverride: Boolean(ov || linkedChildIds.length > 0),
      adminNotes: ov?.adminNotes || undefined,
      badges: Array.isArray(ov?.badges) ? ov.badges : base.badges,
      cover: coverCandidate,
      hover: hoverCandidate,
      count: combinedImages.length,
      images: combinedImages,
    };

    // Build separated variant cards (from merged child dolls & separated custom variants)
    const separatedChildCards: DollItem[] = [];
    for (const { child, ov: childOv } of separatedChildrenByParent.get(base.id) || []) {
      if (childOv.hidden) continue;
      const vLabel =
        childOv.variantLabel?.trim() ||
        inferVariantLabel(child.title, parentCard.title);
      separatedChildCards.push(
        buildStandaloneItemFromBase(child, childOv, {
          isVariantCard: true,
          variantGroupId: base.id,
          variantLabel: vLabel,
          hasForcedOverride: true,
        }),
      );
    }

    const separatedCustomCards = separatedCustomVariants.map((cv) =>
      buildVirtualVariantCard(parentCard, cv, hiddenSrcSet),
    );

    const familySeparatedCards = [
      ...separatedChildCards,
      ...separatedCustomCards,
    ];

    if (familySeparatedCards.length > 0) {
      const rawFamilyLinks: Omit<SiblingVariantLink, "isCurrent">[] = [
        {
          id: parentCard.id,
          label: ov?.variantLabel?.trim() || "Principal",
          cover: parentCard.cover,
          year: parentCard.year,
          isParent: true,
        },
        ...familySeparatedCards.map((card) => ({
          id: card.id,
          label: card.variantLabel || card.title,
          cover: card.cover,
          year: card.year,
        })),
      ];

      parentCard.siblingVariants = rawFamilyLinks.map((link) => ({
        ...link,
        isCurrent: link.id === parentCard.id,
      }));
      for (const sepCard of familySeparatedCards) {
        sepCard.siblingVariants = rawFamilyLinks.map((link) => ({
          ...link,
          isCurrent: link.id === sepCard.id,
        }));
      }
    }

    output.push(parentCard, ...familySeparatedCards);
  }

  return output;
}

export interface DuplicatePairSuggestion {
  primary: DollItem;
  duplicate: DollItem;
  score: number;
  reason: string;
}

function normPlainText(raw: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCoreTitle(raw: string): string {
  const withoutYearParens = normPlainText(raw).replace(
    /\((?:19|20)\d{2}\)/g,
    " ",
  );
  const cleaned = withoutYearParens
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const withoutStandaloneYear = cleaned
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return withoutStandaloneYear.length >= 4 ? withoutStandaloneYear : cleaned;
}

function richnessScore(item: DollItem): number {
  return (
    item.count * 10 +
    (item.images.length > 0 ? 5 : 0) +
    (item.year ? 3 : 0) +
    (item.generation ? 2 : 0)
  );
}

function pickPrimaryPair(a: DollItem, b: DollItem): [DollItem, DollItem] {
  return richnessScore(b) > richnessScore(a) ? [b, a] : [a, b];
}

export function findPotentialDuplicatePairs(
  baseItems: DollItem[],
  overridesMap: Record<string, CatalogOverrideRecord>,
  limit = 80,
): DuplicatePairSuggestion[] {
  const eligible = baseItems.filter((item) => {
    const ov = overridesMap[item.id];
    return !ov?.hidden && !ov?.mergedIntoId;
  });

  const coreById = new Map<string, string>();
  const byExactKey = new Map<string, DollItem[]>();
  const byLineKey = new Map<string, DollItem[]>();

  for (const item of eligible) {
    const brandKey = normPlainText(item.brand || "");
    const charKey = normPlainText(item.character);
    const lineKey = normPlainText(item.line);
    const core = normalizeCoreTitle(item.title);
    coreById.set(item.id, core);

    if (core.length >= 3) {
      const exactKey = `${brandKey}|${charKey}|${core}`;
      const bucket = byExactKey.get(exactKey) || [];
      bucket.push(item);
      byExactKey.set(exactKey, bucket);
    }

    if (lineKey.length >= 2) {
      const lKey = `${brandKey}|${charKey}|${lineKey}`;
      const lBucket = byLineKey.get(lKey) || [];
      lBucket.push(item);
      byLineKey.set(lKey, lBucket);
    }
  }

  const seenPairs = new Set<string>();
  const results: DuplicatePairSuggestion[] = [];

  for (const bucket of byExactKey.values()) {
    if (bucket.length < 2 || bucket.length > 12) continue;
    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        const a = bucket[i];
        const b = bucket[j];
        const pairKey = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const [primary, duplicate] = pickPrimaryPair(a, b);
        const diffSource =
          (primary.source || "").trim() !== (duplicate.source || "").trim();
        results.push({
          primary,
          duplicate,
          score: diffSource ? 100 : 98,
          reason: diffSource
            ? "Mismo título · distinto proveedor"
            : "Mismo título",
        });
      }
    }
  }

  for (const bucket of byLineKey.values()) {
    if (bucket.length < 2 || bucket.length > 30) continue;
    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        const a = bucket[i];
        const b = bucket[j];
        const pairKey = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`;
        if (seenPairs.has(pairKey)) continue;

        const coreA = coreById.get(a.id) || "";
        const coreB = coreById.get(b.id) || "";
        if (!coreA || !coreB) continue;

        let similarity = 0;
        let reason = "";
        if (
          Math.min(coreA.length, coreB.length) >= 8 &&
          (coreA.includes(coreB) || coreB.includes(coreA))
        ) {
          similarity = 0.88;
          reason = "Título casi idéntico · mismo personaje y línea";
        } else {
          const tokensA = new Set(
            coreA.split(" ").filter((t) => t.length >= 2 || /\d/.test(t)),
          );
          const tokensB = new Set(
            coreB.split(" ").filter((t) => t.length >= 2 || /\d/.test(t)),
          );
          if (tokensA.size < 2 || tokensB.size < 2) continue;
          let intersection = 0;
          for (const t of tokensA) {
            if (tokensB.has(t)) intersection++;
          }
          const union = tokensA.size + tokensB.size - intersection;
          const jaccard = union > 0 ? intersection / union : 0;
          if (intersection >= 2 && jaccard >= 0.72) {
            similarity = jaccard;
            reason = "Título muy similar · mismo personaje y línea";
          }
        }

        if (similarity > 0) {
          seenPairs.add(pairKey);
          const [primary, duplicate] = pickPrimaryPair(a, b);
          results.push({
            primary,
            duplicate,
            score: Math.round(78 + similarity * 18),
            reason,
          });
        }
      }
    }
  }

  results.sort(
    (a, b) =>
      b.score - a.score ||
      b.primary.count + b.duplicate.count - (a.primary.count + a.duplicate.count) ||
      a.primary.title.localeCompare(b.primary.title, "es"),
  );

  return results.slice(0, limit);
}
