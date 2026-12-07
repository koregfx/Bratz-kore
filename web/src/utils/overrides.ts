import type {
  CatalogImage,
  CatalogOverrideRecord,
  DollItem,
  DollVariant,
} from "@/types";

export const LOCAL_OVERRIDES_KEY = "dolls_archive_admin_overrides_v1";

export const KNOWN_PROVIDERS = [
  "Lookin' Bratz",
  "Bratz.com",
  "MH-Merch Archive",
  "Mattel Creations",
  "Mattel Shop",
  "Externo",
] as const;

export function inferImageProvider(
  url: string,
  fallbackSource?: string,
): string {
  const low = (url || "").toLowerCase();
  if (low.includes("squarespace-cdn.com") || low.includes("lookinbratz")) {
    return "Lookin' Bratz";
  }
  if (low.includes("blogger.googleusercontent.com") || low.includes("blogspot.com")) {
    return "MH-Merch Archive";
  }
  if (low.includes("0461/4452/0344") || low.includes("bratz.com")) {
    return "Bratz.com";
  }
  if (low.includes("0568/1132/3597") || low.includes("creations.mattel.com")) {
    return "Mattel Creations";
  }
  if (low.includes("mattel.com")) {
    return "Mattel Shop";
  }
  if (fallbackSource) {
    const first = fallbackSource.split("+")[0].trim();
    if (first) return first;
  }
  return "Externo";
}

export function getProviderShortLabel(provider: string): string {
  switch (provider) {
    case "Lookin' Bratz":
      return "Lookin' Bratz";
    case "MH-Merch Archive":
      return "MH-Merch";
    case "Mattel Creations":
      return "Mattel Creations";
    case "Mattel Shop":
      return "Mattel Shop";
    case "Bratz.com":
      return "Bratz.com";
    default:
      return provider;
  }
}

export function toSmartThumbUrl(url: string, size = 500): string {
  if (!url || !url.startsWith("http")) return url;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (host.includes("squarespace-cdn.com") || host.includes("squarespace.com")) {
      u.searchParams.set("format", `${size}w`);
      return u.toString();
    }
    if (host.includes("shopify.com") || u.pathname.toLowerCase().includes("/cdn/shop/")) {
      u.searchParams.set("width", String(size));
      return u.toString();
    }
    if (host.includes("blogspot.com") || host.includes("googleusercontent.com")) {
      u.pathname = u.pathname.replace(/\/s0(?=\/[^/]+$)/, `/s${size}`);
      return u.toString();
    }
  } catch {
    // Keep original URL
  }
  return url;
}

export function inferVariantLabel(childTitle: string, parentTitle: string): string {
  const vMatch = childTitle.match(/\b(V\d+|Wave\s*\d+|Edition\s*\d+|2-Pack|3-Pack|4-Pack|Reproduction|Re-?release|20th Anniversary|21st Birthday)\b/i);
  if (vMatch) return vMatch[1];

  const parentClean = parentTitle.toLowerCase().trim();
  const childClean = childTitle.toLowerCase().trim();
  if (childClean.startsWith(parentClean) && childTitle.length > parentTitle.length) {
    const diff = childTitle.slice(parentTitle.length).replace(/^[\s\-–—:]+/, "").trim();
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

export function applyCatalogOverrides(
  baseItems: DollItem[],
  overridesMap: Record<string, CatalogOverrideRecord>,
): DollItem[] {
  const baseById = new Map<string, DollItem>();
  for (const item of baseItems) {
    baseById.set(item.id, item);
  }

  // Group children merged into a parent doll
  const mergedChildrenByParent = new Map<
    string,
    { child: DollItem; ov: CatalogOverrideRecord }[]
  >();
  const mergedChildIds = new Set<string>();

  for (const item of baseItems) {
    const ov = overridesMap[item.id];
    if (!ov || !ov.mergedIntoId) continue;
    const targetId = ov.mergedIntoId;
    if (targetId === item.id || !baseById.has(targetId)) continue;
    // Prevent chaining into a hidden/merged parent
    const targetOv = overridesMap[targetId];
    if (targetOv?.mergedIntoId) continue;

    mergedChildIds.add(item.id);
    const list = mergedChildrenByParent.get(targetId) || [];
    list.push({ child: item, ov });
    mergedChildrenByParent.set(targetId, list);
  }

  const output: DollItem[] = [];

  for (const base of baseItems) {
    if (mergedChildIds.has(base.id)) continue;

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
    const childIds: string[] = [];

    // 3. Children merged into this doll (either as extra images or as variants)
    const children = mergedChildrenByParent.get(base.id) || [];
    for (const { child, ov: childOv } of children) {
      childIds.push(child.id);
      const mode = childOv.mergeMode === "variant" ? "variant" : "images";
      const childSource = childOv.source?.trim() || child.source || "";
      const vLabel =
        childOv.variantLabel?.trim() ||
        inferVariantLabel(child.title, ov?.title || base.title);
      const vId = `merged-${child.id}`;

      const childImgs: CatalogImage[] = child.images
        .filter((img) => !hiddenSrcSet.has(img.src))
        .map((img) => ({
          ...img,
          provider: img.provider || inferImageProvider(img.src, childSource),
          variantId: mode === "variant" ? vId : "base",
          variantLabel:
            mode === "variant"
              ? vLabel
              : ov?.variantLabel?.trim() || "Principal",
        }));

      if (mode === "variant" && childImgs.length > 0) {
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

    // 4. Custom variants authored directly in Admin
    for (const cv of ov?.customVariants || []) {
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

    // Prepend Principal variant if doll has any variants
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

    // Derive unique providers across all images
    const providerSet = new Set<string>();
    for (const img of combinedImages) {
      if (img.provider) providerSet.add(img.provider);
    }
    if (providerSet.size === 0 && effectiveSource) {
      for (const part of effectiveSource.split("+")) {
        const clean = part.trim();
        if (clean) providerSet.add(clean);
      }
    }
    const providers = [...providerSet];

    const coverCandidate =
      ov?.coverOverride?.trim() ||
      combinedImages[0]?.thumb ||
      combinedImages[0]?.src ||
      base.cover;
    const hoverCandidate =
      combinedImages.length > 1
        ? combinedImages[1].thumb || combinedImages[1].src
        : "";

    output.push({
      ...base,
      title: ov?.title?.trim() || base.title,
      brand: ov?.brand?.trim() || base.brand,
      character: ov?.character?.trim() || base.character,
      line: ov?.line?.trim() || base.line,
      type: ov?.type?.trim() || base.type,
      year: ov?.year !== undefined && ov?.year !== null ? ov.year : base.year,
      generation: ov?.generation?.trim() || base.generation,
      source: providers.length > 1 ? providers.join(" + ") : providers[0] || effectiveSource,
      providers,
      variants: finalVariants,
      mergedChildIds: childIds.length ? childIds : undefined,
      hasAdminOverride: Boolean(ov || childIds.length > 0),
      adminNotes: ov?.adminNotes || undefined,
      badges: Array.isArray(ov?.badges) ? ov.badges : base.badges,
      cover: coverCandidate,
      hover: hoverCandidate,
      count: combinedImages.length,
      images: combinedImages,
    });
  }

  return output;
}
