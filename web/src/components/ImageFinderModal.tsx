"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  ExternalLink,
  Eye,
  Globe,
  ImageOff,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Search,
  Shield,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type {
  DollItem,
  DollSearchContext,
  ImageSearchPlatformScope,
  ImageSearchQueryPreset,
  ImageSearchResponse,
  ImageSearchResult,
} from "@/types";
import { norm } from "@/utils/catalog";
import {
  buildDollImageQuery,
  buildExternalSearchLaunchers,
} from "@/utils/imageSearch";

export interface ImageFinderCatalogImageInput {
  src: string;
  thumb?: string;
  name: string;
  provider?: string;
}

interface PastedFinderItem {
  id: string;
  file: File;
  objectUrl: string;
  title: string;
  sourceName: string;
}

type FinderTab = ImageSearchPlatformScope | "url";

interface ImageFinderModalProps {
  open: boolean;
  targetDoll: DollItem | null;
  customSearchContext?: DollSearchContext | null;
  availableDolls?: DollItem[];
  isAdmin?: boolean;
  defaultSaveTarget?: "user" | "catalog";
  saveMode?: "doll" | "files";
  onClose: () => void;
  onSelectTargetDoll?: (doll: DollItem) => void;
  onImportFilesToDoll?: (
    dollId: string,
    files: File[],
    options: { markOwned: boolean; setAsCover: boolean },
  ) => Promise<number>;
  onSaveUrlsToCatalog?: (
    dollId: string,
    images: ImageFinderCatalogImageInput[],
    options: { setAsCover: boolean },
  ) => Promise<boolean>;
  onPickFilesOnly?: (files: File[]) => void;
}

const PRIMARY_LAUNCHER_IDS = new Set([
  "google-images",
  "youloveit",
  "pinterest",
  "instagram",
  "tiktok",
  "reddit",
  "ebay",
  "vinted",
]);

const PRESET_OPTIONS: { id: ImageSearchQueryPreset; label: string }[] = [
  { id: "default", label: "Base" },
  { id: "nib", label: "En caja (NIB)" },
  { id: "oob", label: "Fuera de caja" },
  { id: "stock", label: "Stock / Promo" },
  { id: "real", label: "Foto real" },
];

function mimeToExt(mime: string): string {
  const m = (mime || "").toLowerCase();
  if (m.includes("png")) return "png";
  if (m.includes("webp")) return "webp";
  if (m.includes("gif")) return "gif";
  if (m.includes("avif")) return "avif";
  return "jpg";
}

function makeCleanFilename(title: string, idx: number, mime: string): string {
  const slug = (title || "doll")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug || "doll"}-${idx + 1}.${mimeToExt(mime)}`;
}

interface FinderThumbImageProps {
  src: string;
  fallbackProxySrc?: string;
  alt: string;
  className?: string;
}

const FinderThumbImage: React.FC<FinderThumbImageProps> = ({
  src,
  fallbackProxySrc,
  alt,
  className,
}) => {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [triedProxy, setTriedProxy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setCurrentSrc(src);
    setTriedProxy(false);
    setFailed(false);
  }, [src]);

  if (failed || !currentSrc) {
    return (
      <div className="img-finder-thumb-fallback">
        <ImageOff size={22} />
        <span>Vista bloqueada</span>
      </div>
    );
  }

  return (
    <img
      src={currentSrc}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (!triedProxy && fallbackProxySrc && currentSrc !== fallbackProxySrc) {
          setTriedProxy(true);
          setCurrentSrc(fallbackProxySrc);
        } else {
          setFailed(true);
        }
      }}
    />
  );
};

export const ImageFinderModal: React.FC<ImageFinderModalProps> = ({
  open,
  targetDoll,
  customSearchContext = null,
  availableDolls = [],
  isAdmin = false,
  defaultSaveTarget = "user",
  saveMode = "doll",
  onClose,
  onSelectTargetDoll,
  onImportFilesToDoll,
  onSaveUrlsToCatalog,
  onPickFilesOnly,
}) => {
  const [activeTab, setActiveTab] = useState<FinderTab>("all");
  const [preset, setPreset] = useState<ImageSearchQueryPreset>("default");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchResponse, setSearchResponse] =
    useState<ImageSearchResponse | null>(null);

  const [urlInput, setUrlInput] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState("");
  const [extractedItems, setExtractedItems] = useState<ImageSearchResult[]>([]);
  const [pastedItems, setPastedItems] = useState<PastedFinderItem[]>([]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saveTarget, setSaveTarget] = useState<"user" | "catalog">(
    defaultSaveTarget,
  );
  const [setAsCover, setSetAsCover] = useState(false);
  const [markOwned, setMarkOwned] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveProgressText, setSaveProgressText] = useState("");
  const [saveError, setSaveError] = useState("");
  const [previewItem, setPreviewItem] = useState<{
    imageUrl: string;
    proxyUrl?: string;
    title: string;
    sourceName: string;
    pageUrl?: string;
    width?: number;
    height?: number;
  } | null>(null);
  const [showApiHelp, setShowApiHelp] = useState(false);

  const [dollPickerQuery, setDollPickerQuery] = useState("");
  const [showStandalonePicker, setShowStandalonePicker] = useState(false);
  const [showAllLaunchers, setShowAllLaunchers] = useState(false);
  const [dropActive, setDropActive] = useState(false);

  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const pastedItemsRef = useRef<PastedFinderItem[]>([]);
  pastedItemsRef.current = pastedItems;
  const knownRemoteByIdRef = useRef<Map<string, ImageSearchResult>>(new Map());
  const wasOpenRef = useRef(false);
  const prevTargetIdRef = useRef<string | null>(null);

  const searchContext: DollSearchContext | null = useMemo(() => {
    if (targetDoll) {
      return {
        id: targetDoll.id,
        title: targetDoll.title,
        brand: targetDoll.brand,
        character: targetDoll.character,
        line: targetDoll.line,
        year: targetDoll.year,
        type: targetDoll.type,
      };
    }
    return customSearchContext;
  }, [targetDoll, customSearchContext]);

  const effectiveSaveTarget: "user" | "catalog" = useMemo(() => {
    if (saveMode === "files") return "user";
    if (!onImportFilesToDoll && onSaveUrlsToCatalog) return "catalog";
    if (isAdmin && onSaveUrlsToCatalog) return saveTarget;
    return "user";
  }, [saveMode, onImportFilesToDoll, onSaveUrlsToCatalog, isAdmin, saveTarget]);

  const clearPastedObjectUrls = useCallback((itemsToClear: PastedFinderItem[]) => {
    for (const item of itemsToClear) {
      try {
        URL.revokeObjectURL(item.objectUrl);
      } catch {
        // Ignore revoke errors
      }
    }
  }, []);

  // Cleanup pasted object URLs on unmount
  useEffect(() => {
    return () => {
      clearPastedObjectUrls(pastedItemsRef.current);
    };
  }, [clearPastedObjectUrls]);

  const runSearch = useCallback(
    async (
      rawQuery: string,
      scope: ImageSearchPlatformScope,
      brand?: string,
    ) => {
      const cleanQ = rawQuery.trim();
      if (cleanQ.length < 2) {
        setSearchError("Escribe al menos 2 caracteres para buscar.");
        return;
      }

      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;

      setLoading(true);
      setSearchError("");
      try {
        const endpoint = new URL("/api/image-search", window.location.origin);
        endpoint.searchParams.set("q", cleanQ);
        endpoint.searchParams.set("scope", scope);
        if (brand?.trim()) {
          endpoint.searchParams.set("brand", brand.trim());
        }

        const res = await fetch(endpoint.toString(), {
          method: "GET",
          signal: ctrl.signal,
        });
        const data = (await res.json()) as ImageSearchResponse & {
          error?: string;
        };
        if (!res.ok) {
          setSearchError(
            data.error || "No se pudo completar la búsqueda de imágenes.",
          );
          return;
        }
        setSearchResponse(data);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setSearchError("Error de red al consultar los buscadores.");
      } finally {
        if (searchAbortRef.current === ctrl) {
          setLoading(false);
        }
      }
    },
    [],
  );

  // Initialize state when modal opens or target doll changes
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      prevTargetIdRef.current = null;
      searchAbortRef.current?.abort();
      setPreviewItem(null);
      return;
    }

    const justOpened = !wasOpenRef.current;
    const nextDollId = targetDoll?.id ?? null;
    const dollChanged = nextDollId !== prevTargetIdRef.current;
    wasOpenRef.current = true;
    prevTargetIdRef.current = nextDollId;

    if (justOpened) {
      clearPastedObjectUrls(pastedItemsRef.current);
      knownRemoteByIdRef.current.clear();
      setPastedItems([]);
      setExtractedItems([]);
      setSelectedIds([]);
      setUrlInput("");
      setExtractError("");
      setSearchError("");
      setSaveError("");
      setSaveProgressText("");
      setPreviewItem(null);
      setActiveTab("all");
      setPreset("default");
      setShowApiHelp(false);
      setShowAllLaunchers(false);
      setDropActive(false);
      setMarkOwned(false);

      const nextTarget =
        !onImportFilesToDoll && onSaveUrlsToCatalog
          ? "catalog"
          : isAdmin && defaultSaveTarget === "catalog"
            ? "catalog"
            : "user";
      setSaveTarget(nextTarget);

      const shouldShowPicker =
        !targetDoll && !customSearchContext && saveMode === "doll";
      setShowStandalonePicker(shouldShowPicker);
      setDollPickerQuery("");
    }

    if (justOpened || dollChanged) {
      const needsCover = Boolean(
        targetDoll && (targetDoll.count === 0 || !targetDoll.cover),
      );
      setSetAsCover(needsCover);

      const initialQ = searchContext
        ? buildDollImageQuery(searchContext, "default")
        : "";
      if (justOpened || initialQ) {
        setQuery(initialQ);
        setPreset("default");
        if (initialQ.trim().length >= 2) {
          void runSearch(initialQ, "all", searchContext?.brand);
        } else if (justOpened) {
          setSearchResponse(null);
        }
      }
    }
  }, [
    open,
    targetDoll,
    searchContext,
    customSearchContext,
    defaultSaveTarget,
    isAdmin,
    saveMode,
    onImportFilesToDoll,
    onSaveUrlsToCatalog,
    clearPastedObjectUrls,
    runSearch,
  ]);

  // Capture-phase Escape key handler (closes preview lightbox first, then modal)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (previewItem) {
          setPreviewItem(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, previewItem, onClose]);

  const addLocalFilesToPasted = useCallback((files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    const created: PastedFinderItem[] = imgs.map((file, idx) => ({
      id: `pasted-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      objectUrl: URL.createObjectURL(file),
      title: file.name || `Imagen pegada ${idx + 1}`,
      sourceName: "Portapapeles / Archivo",
    }));
    setPastedItems((prev) => [...created, ...prev]);
    setSelectedIds((prev) => [...created.map((c) => c.id), ...prev]);
  }, []);

  const handleExtractUrl = useCallback(async (rawUrl: string) => {
    const clean = rawUrl.trim();
    if (!clean) return;
    setExtracting(true);
    setExtractError("");
    try {
      const res = await fetch("/api/image-search/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: clean }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        results?: ImageSearchResult[];
        error?: string;
      };
      if (!res.ok || !data.results) {
        setExtractError(
          data.error || "No se pudieron extraer imágenes de esta URL.",
        );
        return;
      }
      setExtractedItems((prev) => {
        const seen = new Set(prev.map((x) => x.imageUrl));
        const next = data.results!.filter((r) => !seen.has(r.imageUrl));
        return [...next, ...prev];
      });
      if (data.results.length === 1) {
        setSelectedIds((prev) =>
          prev.includes(data.results![0].id)
            ? prev
            : [data.results![0].id, ...prev],
        );
      }
    } catch {
      setExtractError("Error de red al analizar la URL.");
    } finally {
      setExtracting(false);
    }
  }, []);

  // Global paste (Ctrl+V) handler while modal is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const clipboard = e.clipboardData;
      if (!clipboard) return;

      const imageFiles: File[] = [];
      for (const item of Array.from(clipboard.items || [])) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }

      if (imageFiles.length > 0) {
        e.preventDefault();
        addLocalFilesToPasted(imageFiles);
        return;
      }

      const activeTag = (document.activeElement?.tagName || "").toUpperCase();
      const inTextInput =
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeTag === "SELECT";
      if (inTextInput) return;

      const text = clipboard.getData("text/plain")?.trim() || "";
      if (/^https?:\/\/\S+$/i.test(text)) {
        e.preventDefault();
        setActiveTab("url");
        setUrlInput(text);
        void handleExtractUrl(text);
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, addLocalFilesToPasted, handleExtractUrl]);

  const handleReadClipboardButton = async () => {
    setExtractError("");
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.read !== "function"
    ) {
      setExtractError(
        "Tu navegador no permite lectura directa por botón. Pulsa Ctrl+V (o Cmd+V) en cualquier parte de esta ventana.",
      );
      return;
    }

    try {
      const items = await navigator.clipboard.read();
      const foundFiles: File[] = [];
      let foundUrl = "";
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith("image/"));
        if (imgType) {
          const blob = await item.getType(imgType);
          foundFiles.push(
            new File([blob], `portapapeles.${mimeToExt(imgType)}`, {
              type: imgType,
            }),
          );
        } else if (!foundUrl && item.types.includes("text/plain")) {
          const textBlob = await item.getType("text/plain");
          const txt = (await textBlob.text()).trim();
          if (/^https?:\/\/\S+$/i.test(txt)) {
            foundUrl = txt;
          }
        }
      }

      if (foundFiles.length > 0) {
        addLocalFilesToPasted(foundFiles);
        return;
      }
      if (foundUrl) {
        setUrlInput(foundUrl);
        void handleExtractUrl(foundUrl);
        return;
      }
      setExtractError(
        "No hay ninguna imagen ni URL copiada en el portapapeles.",
      );
    } catch {
      setExtractError(
        "Permiso de portapapeles denegado. Usa Ctrl+V (o Cmd+V) directamente en esta ventana.",
      );
    }
  };

  const launchers = useMemo(() => buildExternalSearchLaunchers(query), [query]);

  const { primaryLaunchers, secondaryLaunchers, primaryGoogleUrl } =
    useMemo(() => {
      const primary = launchers.filter((l) => PRIMARY_LAUNCHER_IDS.has(l.id));
      const secondary = launchers.filter((l) => !PRIMARY_LAUNCHER_IDS.has(l.id));
      const googleUrl =
        primary.find((l) => l.id === (activeTab === "youloveit" ? "youloveit" : "google-images"))?.url ||
        launchers[0]?.url ||
        "";
      return {
        primaryLaunchers: primary,
        secondaryLaunchers: secondary,
        primaryGoogleUrl: googleUrl,
      };
    }, [launchers, activeTab]);

  const filteredPickerDolls = useMemo(() => {
    if (!availableDolls.length) return [];
    const q = norm(dollPickerQuery.trim());
    const base = q
      ? availableDolls.filter((d) =>
          norm(
            `${d.title} ${d.brand || ""} ${d.character} ${d.line} ${d.year || ""}`,
          ).includes(q),
        )
      : availableDolls;

    return [...base]
      .sort((a, b) => {
        const aMissing = a.count === 0 || !a.cover ? 0 : 1;
        const bMissing = b.count === 0 || !b.cover ? 0 : 1;
        if (aMissing !== bMissing) return aMissing - bMissing;
        return a.title.localeCompare(b.title, "es");
      })
      .slice(0, 60);
  }, [availableDolls, dollPickerQuery]);

  const allKnownResults = useMemo(() => {
    const map = knownRemoteByIdRef.current;
    for (const r of searchResponse?.results || []) {
      map.set(r.id, r);
    }
    for (const r of extractedItems) {
      map.set(r.id, r);
    }
    return map;
  }, [searchResponse, extractedItems]);

  const pastedById = useMemo(
    () => new Map(pastedItems.map((p) => [p.id, p])),
    [pastedItems],
  );

  if (!open) return null;

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSelectPreset = (nextPreset: ImageSearchQueryPreset) => {
    setPreset(nextPreset);
    let nextQ = "";
    if (searchContext) {
      nextQ = buildDollImageQuery(searchContext, nextPreset);
    } else {
      const stripped = query
        .replace(/\b(in box|out of box|stock photo|collection photo)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
      const suffixMap: Record<ImageSearchQueryPreset, string> = {
        default: "",
        nib: "in box",
        oob: "out of box",
        stock: "stock photo",
        real: "collection photo",
        year: "",
      };
      nextQ = suffixMap[nextPreset]
        ? `${stripped} ${suffixMap[nextPreset]}`.trim()
        : stripped;
    }

    if (nextQ) {
      setQuery(nextQ);
      const scope: ImageSearchPlatformScope =
        activeTab === "url" ? "all" : activeTab;
      if (activeTab === "url") setActiveTab("all");
      void runSearch(nextQ, scope, searchContext?.brand);
    }
  };

  const handleTabChange = (nextTab: FinderTab) => {
    setActiveTab(nextTab);
    if (nextTab !== "url" && query.trim().length >= 2) {
      void runSearch(query, nextTab, searchContext?.brand);
    }
  };

  const handleSaveSelected = async () => {
    if (selectedIds.length === 0 || saving) return;
    if (saveMode === "doll" && !targetDoll) {
      setShowStandalonePicker(true);
      setSaveError("Elige primero la muñeca destino arriba para guardar las fotos.");
      return;
    }

    setSaving(true);
    setSaveError("");
    setSaveProgressText("");

    try {
      const selectedRemote = selectedIds
        .map((id) => allKnownResults.get(id))
        .filter((x): x is ImageSearchResult => Boolean(x));
      const selectedPasted = selectedIds
        .map((id) => pastedById.get(id))
        .filter((x): x is PastedFinderItem => Boolean(x));

      if (effectiveSaveTarget === "catalog") {
        if (!targetDoll || !onSaveUrlsToCatalog) return;
        if (selectedPasted.length > 0) {
          setSaveError(
            "Las imágenes pegadas del portapapeles no tienen URL pública. Deselecciónalas o cambia el destino a 'Mis fotos (copia guardada)'.",
          );
          return;
        }
        if (selectedRemote.length === 0) {
          setSaveError("Selecciona al menos una imagen con URL para guardar en el catálogo.");
          return;
        }

        const mapped: ImageFinderCatalogImageInput[] = selectedRemote.map(
          (r, idx) => ({
            src: r.imageUrl,
            thumb: r.thumbUrl || r.imageUrl,
            name: makeCleanFilename(
              targetDoll.title,
              idx,
              r.imageUrl.toLowerCase().includes(".png") ? "image/png" : "image/jpeg",
            ),
            provider: r.sourceName,
          }),
        );

        const ok = await onSaveUrlsToCatalog(targetDoll.id, mapped, {
          setAsCover,
        });
        if (ok) {
          onClose();
        } else {
          setSaveError("No se pudieron guardar las imágenes en el catálogo.");
        }
        return;
      }

      // User / Files mode: download remote images via /api/image-search/fetch
      const filesToImport: File[] = selectedPasted.map((p) => p.file);
      let failedDownloads = 0;
      let lastFailReason = "";

      for (let i = 0; i < selectedRemote.length; i += 1) {
        const item = selectedRemote[i];
        setSaveProgressText(
          `Descargando ${i + 1} de ${selectedRemote.length}...`,
        );
        const candidates =
          item.thumbUrl && item.thumbUrl !== item.imageUrl
            ? [item.imageUrl, item.thumbUrl]
            : [item.imageUrl];
        let downloadedBlob: Blob | null = null;
        let candidateErr = "";

        for (const candidateUrl of candidates) {
          try {
            const res = await fetch("/api/image-search/fetch", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                url: candidateUrl,
                referer: item.pageUrl || undefined,
              }),
            });
            if (!res.ok) {
              const errJson = (await res
                .json()
                .catch(() => ({}))) as { error?: string };
              candidateErr = errJson.error || `HTTP ${res.status}`;
              continue;
            }
            downloadedBlob = await res.blob();
            break;
          } catch {
            candidateErr = "Error de conexión";
          }
        }

        if (!downloadedBlob) {
          failedDownloads += 1;
          lastFailReason = candidateErr;
          continue;
        }

        const baseTitle =
          targetDoll?.title || customSearchContext?.title || item.title;
        const fileName = makeCleanFilename(
          baseTitle,
          i,
          downloadedBlob.type,
        );
        filesToImport.push(
          new File([downloadedBlob], fileName, {
            type: downloadedBlob.type || "image/jpeg",
          }),
        );
      }

      if (filesToImport.length === 0) {
        setSaveError(
          `No se pudo descargar ninguna de las imágenes seleccionadas (${lastFailReason || "servidor bloqueado"}). Prueba con otra fuente o pégala con Ctrl+V.`,
        );
        return;
      }

      if (saveMode === "files" && onPickFilesOnly) {
        onPickFilesOnly(filesToImport);
        onClose();
        return;
      }

      if (targetDoll && onImportFilesToDoll) {
        setSaveProgressText("Guardando en tu colección...");
        const added = await onImportFilesToDoll(targetDoll.id, filesToImport, {
          markOwned,
          setAsCover,
        });
        if (added > 0) {
          onClose();
        } else {
          setSaveError("No se pudieron guardar las fotos descargadas.");
        }
      }
    } finally {
      setSaving(false);
      setSaveProgressText("");
    }
  };

  const visibleResults =
    activeTab === "url" ? extractedItems : searchResponse?.results || [];
  const hasGoogleApi = (searchResponse?.configuredWebEngines.length || 0) > 0;
  const googleUnconfigured =
    activeTab === "google" ||
    searchResponse?.providers.some(
      (p) => p.id === "google_web" && p.status === "unconfigured",
    );

  return (
    <div
      className="modal-backdrop open modal-top"
      role="dialog"
      aria-modal="true"
      aria-label="Buscador de Imágenes"
      onClick={(e) => {
        if (e.target === e.currentTarget && !previewItem) {
          onClose();
        }
      }}
    >
      <div className="img-finder-shell">
        {/* HEADER */}
        <div className="goal-modal-header img-finder-header">
          <div className="goal-modal-title-wrap">
            {targetDoll?.cover ? (
              <img
                src={targetDoll.cover}
                alt=""
                className="img-finder-doll-avatar"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="goal-icon-badge">
                <Search size={19} />
              </span>
            )}
            <div style={{ minWidth: 0 }}>
              <div className="img-finder-title-row">
                <h2>
                  {targetDoll
                    ? targetDoll.title
                    : customSearchContext?.title?.trim()
                      ? `Buscar fotos para "${customSearchContext.title.trim()}"`
                      : "Buscador de Imágenes"}
                </h2>
                {targetDoll && (
                  <span
                    className={`pill ${
                      targetDoll.count === 0 || !targetDoll.cover
                        ? "pill-warning"
                        : "pill-photos"
                    }`}
                  >
                    {targetDoll.count === 0
                      ? "Sin fotos"
                      : `${targetDoll.count} ${targetDoll.count === 1 ? "foto" : "fotos"}`}
                  </span>
                )}
              </div>
              <p>
                {targetDoll
                  ? [
                      targetDoll.brand,
                      targetDoll.character,
                      targetDoll.line,
                      targetDoll.year,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "Google, redes sociales, wikis o pega una URL / imagen"}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {saveMode === "doll" && availableDolls.length > 0 && onSelectTargetDoll && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowStandalonePicker((v) => !v)}
              >
                <Layers size={13} />{" "}
                {targetDoll ? "Cambiar muñeca" : "Elegir muñeca"}
              </button>
            )}
            <button
              type="button"
              className="close-modal"
              aria-label="Cerrar buscador de imágenes"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* OPTIONAL STANDALONE TARGET DOLL PICKER */}
        {showStandalonePicker &&
          saveMode === "doll" &&
          availableDolls.length > 0 &&
          onSelectTargetDoll && (
            <div className="img-finder-doll-picker">
              <div className="img-finder-doll-picker-top">
                <span className="goal-section-label" style={{ margin: 0 }}>
                  Muñeca destino (sin fotos primero)
                </span>
                <div className="goal-inline-search" style={{ flex: 1, maxWidth: 340 }}>
                  <Search size={13} />
                  <input
                    type="search"
                    value={dollPickerQuery}
                    onChange={(e) => setDollPickerQuery(e.target.value)}
                    placeholder="Filtrar muñeca por nombre, personaje o línea..."
                  />
                </div>
              </div>
              <div className="img-finder-doll-picker-strip">
                {filteredPickerDolls.map((doll) => {
                  const selected = doll.id === targetDoll?.id;
                  const missing = doll.count === 0 || !doll.cover;
                  return (
                    <button
                      key={doll.id}
                      type="button"
                      className={`img-finder-doll-chip ${selected ? "selected" : ""} ${
                        missing ? "missing" : ""
                      }`}
                      onClick={() => {
                        onSelectTargetDoll(doll);
                        setShowStandalonePicker(false);
                        setSaveError("");
                      }}
                    >
                      {doll.cover ? (
                        <img src={doll.cover} alt="" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="img-finder-doll-chip-empty">
                          <ImageOff size={13} />
                        </span>
                      )}
                      <div>
                        <strong>{doll.title}</strong>
                        <span>
                          {missing ? "Sin fotos · " : ""}
                          {doll.brand || doll.character}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        {/* PLATFORM SCOPE TABS */}
        <div className="upload-tabs img-finder-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "all"}
            className={`upload-tab ${activeTab === "all" ? "active" : ""}`}
            onClick={() => handleTabChange("all")}
          >
            <Sparkles size={14} /> Todas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "google"}
            className={`upload-tab ${activeTab === "google" ? "active" : ""}`}
            onClick={() => handleTabChange("google")}
          >
            <Globe size={14} /> Google / Web
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "youloveit"}
            className={`upload-tab ${activeTab === "youloveit" ? "active" : ""}`}
            onClick={() => handleTabChange("youloveit")}
          >
            <Search size={14} /> YouLoveIt
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "social"}
            className={`upload-tab ${activeTab === "social" ? "active" : ""}`}
            onClick={() => handleTabChange("social")}
          >
            <Search size={14} /> Redes sociales
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "wikis"}
            className={`upload-tab ${activeTab === "wikis" ? "active" : ""}`}
            onClick={() => handleTabChange("wikis")}
          >
            <Layers size={14} /> Wikis y archivo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "url"}
            className={`upload-tab ${activeTab === "url" ? "active" : ""}`}
            onClick={() => handleTabChange("url")}
          >
            <Link2 size={14} /> URL / Pegar
            {extractedItems.length + pastedItems.length > 0 && (
              <span className="filter-count-badge">
                {extractedItems.length + pastedItems.length}
              </span>
            )}
          </button>
        </div>

        {/* SEARCH FORM + PRESETS (only on live search tabs) */}
        {activeTab !== "url" && (
          <div className="img-finder-search-bar">
            <form
              className="img-finder-form"
              onSubmit={(e) => {
                e.preventDefault();
                void runSearch(query, activeTab, searchContext?.brand);
              }}
            >
              <div className="img-finder-input-wrap">
                <Search size={15} />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ej. Bratz Cloe Slumber Party doll..."
                  aria-label="Términos de búsqueda de imágenes"
                />
                {query && (
                  <button
                    type="button"
                    className="search-clear visible"
                    aria-label="Limpiar consulta"
                    onClick={() => setQuery("")}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="btn btn-pink btn-sm"
                disabled={loading || query.trim().length < 2}
              >
                {loading ? (
                  <>
                    <Loader2 size={14} className="spin" /> Buscando...
                  </>
                ) : (
                  <>
                    <Search size={14} /> Buscar
                  </>
                )}
              </button>
            </form>

            <div className="img-finder-presets">
              {PRESET_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`mini-btn ${preset === p.id ? "active" : ""}`}
                  onClick={() => handleSelectPreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
              {searchContext?.year && (
                <button
                  type="button"
                  className={`mini-btn ${preset === "year" ? "active" : ""}`}
                  onClick={() => handleSelectPreset("year")}
                >
                  + {searchContext.year}
                </button>
              )}
            </div>
          </div>
        )}

        {/* SCROLLABLE BODY */}
        <div className="img-finder-body">
          {/* COMPACT EXTERNAL LAUNCH STRIP (SEARCH TABS) */}
          {activeTab !== "url" && launchers.length > 0 && (
            <div className="img-finder-quick-strip">
              <div className="img-finder-quick-row">
                <span className="img-finder-launch-label">Abrir fuera:</span>
                {primaryLaunchers.map((l) => (
                  <a
                    key={l.id}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`img-finder-launch-pill ${
                      l.id === "google-images" ? "is-primary" : ""
                    }`}
                    title={l.hint}
                  >
                    {l.label} <ExternalLink size={10} />
                  </a>
                ))}
                {secondaryLaunchers.length > 0 && (
                  <button
                    type="button"
                    className={`mini-btn img-finder-more-btn ${
                      showAllLaunchers ? "active" : ""
                    }`}
                    onClick={() => setShowAllLaunchers((v) => !v)}
                  >
                    {showAllLaunchers ? "Menos" : `+ Más (${secondaryLaunchers.length})`}
                  </button>
                )}
              </div>
              {showAllLaunchers && secondaryLaunchers.length > 0 && (
                <div className="img-finder-quick-row is-secondary">
                  {secondaryLaunchers.map((l) => (
                    <a
                      key={l.id}
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="img-finder-launch-pill"
                      title={l.hint}
                    >
                      {l.label} <ExternalLink size={10} />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PROVIDER STATUS PILLS */}
          {activeTab !== "url" && searchResponse && (
            <div className="img-finder-status-bar">
              <div className="img-finder-status-pills">
                {searchResponse.providers.map((p) => (
                  <span
                    key={`${p.id}-${p.label}`}
                    className={`img-finder-provider-pill status-${p.status}`}
                    title={p.message || p.label}
                  >
                    {p.status === "ok" && `✓ ${p.label} (${p.count})`}
                    {p.status === "empty" && `${p.label}: 0`}
                    {p.status === "rate_limited" && `${p.label}: límite`}
                    {p.status === "error" && `${p.label}: error`}
                    {p.status === "unconfigured" && `${p.label}: sin API key`}
                  </span>
                ))}
              </div>
              {!hasGoogleApi && googleUnconfigured && (
                <button
                  type="button"
                  className="mini-btn img-finder-api-toggle"
                  onClick={() => setShowApiHelp((v) => !v)}
                >
                  {showApiHelp ? "Ocultar ayuda API" : "Configurar Google API"}
                </button>
              )}
            </div>
          )}

          {activeTab !== "url" && showApiHelp && !hasGoogleApi && (
            <div className="img-finder-api-help">
              <strong>
                Búsqueda directa de Google / Instagram / TikTok en servidor (opcional)
              </strong>
              <p>
                Los resultados de <strong>Wikis Fandom, Reddit, Bluesky, Wikimedia y Openverse</strong>{" "}
                ya funcionan sin configuración, igual que los accesos directos y el pegado{" "}
                <code>Ctrl+V</code> o extracción por URL. Si además quieres ver imágenes de{" "}
                Google Imágenes / Instagram / Pinterest / TikTok directamente dentro de esta rejilla,
                añade en la configuración del proyecto cualquiera de estas claves gratuitas/opcionales:
              </p>
              <ul>
                <li>
                  <code>SERPER_API_KEY</code> (Google Images vía Serper.dev)
                </li>
                <li>
                  <code>GOOGLE_CSE_API_KEY</code> + <code>GOOGLE_CSE_CX</code> (Google Custom Search API)
                </li>
                <li>
                  <code>BRAVE_SEARCH_API_KEY</code> (Brave Image Search)
                </li>
                <li>
                  <code>SERPAPI_API_KEY</code> (SerpAPI Google Images) o{" "}
                  <code>SEARXNG_BASE_URL</code> (instancia SearXNG propia)
                </li>
              </ul>
            </div>
          )}

          {/* URL EXTRACT & CLIPBOARD WORKSPACE */}
          {activeTab === "url" && (
            <div className="img-finder-url-workspace">
              <div className="img-finder-import-split">
                {/* LEFT CARD: INTERACTIVE PASTE & DROP ZONE */}
                <div
                  className={`img-finder-dropzone ${dropActive ? "active" : ""}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => localFileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      localFileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropActive(true);
                  }}
                  onDragLeave={(e) => {
                    if (e.currentTarget === e.target) setDropActive(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDropActive(false);
                    if (e.dataTransfer.files?.length) {
                      addLocalFilesToPasted(e.dataTransfer.files);
                    }
                  }}
                >
                  <span className="img-finder-dropzone-icon">
                    <ClipboardPaste size={22} />
                  </span>
                  <strong>Pega con Ctrl+V o arrastra fotos</strong>
                  <span>
                    Copia cualquier imagen desde Google, Instagram, Pinterest o
                    TikTok y pégala aquí.
                  </span>
                  <div
                    className="img-finder-dropzone-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn btn-pink btn-sm"
                      onClick={() => void handleReadClipboardButton()}
                    >
                      <ClipboardPaste size={14} /> Pegar portapapeles
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => localFileInputRef.current?.click()}
                    >
                      <Upload size={14} /> Elegir archivo
                    </button>
                  </div>
                  <input
                    ref={localFileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        addLocalFilesToPasted(e.target.files);
                      }
                      e.target.value = "";
                    }}
                  />
                </div>

                {/* RIGHT CARD: EXTRACT FROM URL */}
                <div className="img-finder-url-card">
                  <div className="img-finder-url-card-head">
                    <strong>Extraer desde enlace</strong>
                    <span>
                      URL directa de imagen o página de wiki, Pinterest, eBay,
                      Vinted, Reddit…
                    </span>
                  </div>
                  <form
                    className="img-finder-url-card-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleExtractUrl(urlInput);
                    }}
                  >
                    <div className="img-finder-input-wrap">
                      <Link2 size={15} />
                      <input
                        type="url"
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                        placeholder="https://..."
                        aria-label="URL de página o imagen"
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-pink btn-sm"
                      disabled={extracting || !urlInput.trim()}
                    >
                      {extracting ? (
                        <>
                          <Loader2 size={14} className="spin" /> Analizando...
                        </>
                      ) : (
                        <>
                          <Search size={14} /> Extraer fotos
                        </>
                      )}
                    </button>
                  </form>
                  {extractError && (
                    <div className="img-finder-error-banner">
                      <AlertCircle size={15} />
                      <span>{extractError}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* QUICK OUTBOUND LAUNCH BAR WITH EDITABLE QUERY */}
              <div className="img-finder-quick-strip is-url-strip">
                <div className="img-finder-quick-query-row">
                  <span className="img-finder-launch-label">Buscar fuera:</span>
                  <div className="img-finder-inline-query">
                    <Search size={12} />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Término para abrir en Google o redes..."
                      aria-label="Término para accesos externos"
                    />
                  </div>
                </div>
                {launchers.length > 0 && (
                  <div className="img-finder-quick-row">
                    {primaryLaunchers.map((l) => (
                      <a
                        key={l.id}
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`img-finder-launch-pill ${
                          l.id === "google-images" ? "is-primary" : ""
                        }`}
                        title={l.hint}
                      >
                        {l.label} <ExternalLink size={10} />
                      </a>
                    ))}
                    {secondaryLaunchers.length > 0 && (
                      <button
                        type="button"
                        className={`mini-btn img-finder-more-btn ${
                          showAllLaunchers ? "active" : ""
                        }`}
                        onClick={() => setShowAllLaunchers((v) => !v)}
                      >
                        {showAllLaunchers
                          ? "Menos"
                          : `+ Más (${secondaryLaunchers.length})`}
                      </button>
                    )}
                  </div>
                )}
                {showAllLaunchers && secondaryLaunchers.length > 0 && (
                  <div className="img-finder-quick-row is-secondary">
                    {secondaryLaunchers.map((l) => (
                      <a
                        key={l.id}
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="img-finder-launch-pill"
                        title={l.hint}
                      >
                        {l.label} <ExternalLink size={10} />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PASTED / LOCAL IMAGES STRIP (visible on any tab when present) */}
          {pastedItems.length > 0 && (
            <div className="img-finder-pasted-section">
              <span className="goal-section-label">
                <ClipboardPaste size={13} /> Imágenes pegadas o seleccionadas ({pastedItems.length})
              </span>
              <div className="img-finder-grid">
                {pastedItems.map((p) => {
                  const selected = selectedIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      className={`img-finder-card ${selected ? "selected" : ""}`}
                      onClick={() => toggleSelectId(p.id)}
                    >
                      <div className="img-finder-card-media">
                        <img src={p.objectUrl} alt={p.title} />
                        <span className="img-finder-source-badge is-local">
                          {p.sourceName}
                        </span>
                        <button
                          type="button"
                          className={`img-finder-check ${selected ? "checked" : ""}`}
                          aria-label={
                            selected ? "Deseleccionar imagen" : "Seleccionar imagen"
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectId(p.id);
                          }}
                        >
                          {selected && <Check size={13} />}
                        </button>
                        <button
                          type="button"
                          className="img-finder-zoom-btn"
                          title="Ampliar vista previa"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewItem({
                              imageUrl: p.objectUrl,
                              title: p.title,
                              sourceName: p.sourceName,
                            });
                          }}
                        >
                          <Eye size={13} />
                        </button>
                      </div>
                      <div className="img-finder-card-info">
                        <strong title={p.title}>{p.title}</strong>
                        <span>Lista para guardar sin descarga externa</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SEARCH ERROR */}
          {activeTab !== "url" && searchError && (
            <div className="img-finder-error-banner">
              <AlertCircle size={15} />
              <span>{searchError}</span>
            </div>
          )}

          {/* LOADING STATE */}
          {activeTab !== "url" && loading && (
            <div className="img-finder-loading">
              <Loader2 size={24} className="spin" />
              <span>Buscando imágenes en plataformas, wikis y redes...</span>
            </div>
          )}

          {/* REMOTE RESULTS GRID */}
          {!loading && visibleResults.length > 0 && (
            <div className="img-finder-grid">
              {visibleResults.map((item) => {
                const selected = selectedIds.includes(item.id);
                const proxyUrl = `/api/image-search/fetch?url=${encodeURIComponent(
                  item.thumbUrl || item.imageUrl,
                )}${
                  item.pageUrl
                    ? `&referer=${encodeURIComponent(item.pageUrl)}`
                    : ""
                }`;
                const fullProxyUrl = `/api/image-search/fetch?url=${encodeURIComponent(
                  item.imageUrl,
                )}${
                  item.pageUrl
                    ? `&referer=${encodeURIComponent(item.pageUrl)}`
                    : ""
                }`;

                return (
                  <div
                    key={item.id}
                    className={`img-finder-card ${selected ? "selected" : ""}`}
                    onClick={() => toggleSelectId(item.id)}
                  >
                    <div className="img-finder-card-media">
                      <FinderThumbImage
                        src={item.thumbUrl || item.imageUrl}
                        fallbackProxySrc={proxyUrl}
                        alt={item.title}
                      />
                      <span
                        className={`img-finder-source-badge cat-${item.platformCategory}`}
                      >
                        {item.sourceName}
                      </span>
                      <button
                        type="button"
                        className={`img-finder-check ${selected ? "checked" : ""}`}
                        aria-label={
                          selected ? "Deseleccionar imagen" : "Seleccionar imagen"
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelectId(item.id);
                        }}
                      >
                        {selected && <Check size={13} />}
                      </button>
                      <div
                        className="img-finder-card-overlay-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="img-finder-zoom-btn"
                          title="Ver en grande"
                          onClick={() =>
                            setPreviewItem({
                              imageUrl: item.imageUrl,
                              proxyUrl: fullProxyUrl,
                              title: item.title,
                              sourceName: item.sourceName,
                              pageUrl: item.pageUrl,
                              width: item.width,
                              height: item.height,
                            })
                          }
                        >
                          <Eye size={13} />
                        </button>
                        {item.pageUrl && (
                          <a
                            href={item.pageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="img-finder-zoom-btn"
                            title="Abrir publicación original"
                          >
                            <ExternalLink size={13} />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="img-finder-card-info">
                      <strong title={item.title}>{item.title}</strong>
                      <span>
                        {[
                          item.width && item.height
                            ? `${item.width}×${item.height}`
                            : null,
                          item.author || item.domain,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Imagen encontrada"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* EMPTY STATE (ONLY ON LIVE SEARCH TABS) */}
          {activeTab !== "url" &&
            !loading &&
            visibleResults.length === 0 && (
              <div className="empty-state img-finder-empty">
                <Search size={24} color="#8a8178" />
                <h3>
                  {activeTab === "google" && !hasGoogleApi
                    ? "Búsqueda directa de Google sin API key"
                    : "Sin resultados automáticos para esta consulta"}
                </h3>
                <p>
                  {activeTab === "google" && !hasGoogleApi
                    ? "Abre Google Imágenes arriba, copia la foto que quieras y pégala aquí con Ctrl+V."
                    : "Acorta el término, cambia los presets o abre Google Imágenes arriba y pega la foto aquí con Ctrl+V."}
                </p>
                <div className="img-finder-empty-actions">
                  {primaryGoogleUrl && (
                    <a
                      href={primaryGoogleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-pink btn-sm"
                    >
                      <Globe size={14} /> {"Abrir " + (activeTab === "youloveit" ? "YouLoveIt en Google Imágenes" : "en Google Imágenes")}{" "}
                      <ExternalLink size={12} />
                    </a>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setActiveTab("url")}
                  >
                    <Link2 size={14} /> Ir a URL / Pegar
                  </button>
                </div>
              </div>
            )}
        </div>

        {/* STREAMLINED STICKY SELECTION FOOTER */}
        <div className="img-finder-footer">
          {saveError && (
            <div className="img-finder-error-banner">
              <AlertCircle size={14} />
              <span>{saveError}</span>
            </div>
          )}

          <div className="img-finder-footer-bar">
            <div className="img-finder-selection-summary">
              {selectedIds.length > 0 ? (
                <>
                  <div className="img-finder-selected-thumbs" aria-hidden="true">
                    {selectedIds.slice(0, 4).map((selId) => {
                      const pasted = pastedById.get(selId);
                      const remote = allKnownResults.get(selId);
                      const thumbSrc = pasted
                        ? pasted.objectUrl
                        : remote?.thumbUrl || remote?.imageUrl || "";
                      if (!thumbSrc) return null;
                      return (
                        <img
                          key={selId}
                          src={thumbSrc}
                          alt=""
                          referrerPolicy="no-referrer"
                        />
                      );
                    })}
                    {selectedIds.length > 4 && (
                      <span className="img-finder-selected-more">
                        +{selectedIds.length - 4}
                      </span>
                    )}
                  </div>
                  <strong>
                    {selectedIds.length}{" "}
                    {selectedIds.length === 1
                      ? "seleccionada"
                      : "seleccionadas"}
                  </strong>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => setSelectedIds([])}
                  >
                    Limpiar
                  </button>
                </>
              ) : (
                <span className="img-finder-footer-muted">
                  Selecciona fotos o pega con <kbd>Ctrl+V</kbd>
                </span>
              )}
            </div>

            <div className="img-finder-footer-options">
              {saveMode !== "files" && (
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={setAsCover}
                    onChange={(e) => setSetAsCover(e.target.checked)}
                  />
                  <span>Portada</span>
                </label>
              )}
              {saveMode !== "files" && effectiveSaveTarget === "user" && (
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={markOwned}
                    onChange={(e) => setMarkOwned(e.target.checked)}
                  />
                  <span>La tengo</span>
                </label>
              )}
              {saveMode === "doll" &&
                isAdmin &&
                onSaveUrlsToCatalog &&
                onImportFilesToDoll && (
                  <div className="segmented img-finder-target-segmented">
                    <button
                      type="button"
                      className={effectiveSaveTarget === "user" ? "active" : ""}
                      onClick={() => setSaveTarget("user")}
                    >
                      Mis fotos
                    </button>
                    <button
                      type="button"
                      className={
                        effectiveSaveTarget === "catalog" ? "active" : ""
                      }
                      onClick={() => setSaveTarget("catalog")}
                    >
                      <Shield size={11} /> Catálogo
                    </button>
                  </div>
                )}
            </div>

            <div className="img-finder-footer-cta">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onClose}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-pink btn-sm"
                disabled={selectedIds.length === 0 || saving}
                onClick={() => void handleSaveSelected()}
              >
                {saving ? (
                  <>
                    <Loader2 size={14} className="spin" />{" "}
                    {saveProgressText || "Guardando..."}
                  </>
                ) : (
                  <>
                    <ImagePlus size={14} />{" "}
                    {saveMode === "files"
                      ? `Añadir ${selectedIds.length || ""} ${
                          selectedIds.length === 1 ? "foto" : "fotos"
                        }`
                      : effectiveSaveTarget === "catalog"
                        ? `Guardar ${selectedIds.length || ""} en Catálogo`
                        : `Guardar ${selectedIds.length || ""} en muñeca`}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* LIGHTBOX PREVIEW */}
        {previewItem && (
          <div
            className="img-finder-lightbox"
            onClick={() => setPreviewItem(null)}
          >
            <div
              className="img-finder-lightbox-inner"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="img-finder-lightbox-bar">
                <div style={{ minWidth: 0 }}>
                  <strong>{previewItem.title}</strong>
                  <div className="kbd-hint">
                    {previewItem.sourceName}
                    {previewItem.width && previewItem.height
                      ? ` · ${previewItem.width}×${previewItem.height} px`
                      : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  {previewItem.pageUrl && (
                    <a
                      href={previewItem.pageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-ghost btn-sm"
                    >
                      <ExternalLink size={13} /> Fuente
                    </a>
                  )}
                  <button
                    type="button"
                    className="close-modal"
                    aria-label="Cerrar vista previa"
                    onClick={() => setPreviewItem(null)}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
              <div className="img-finder-lightbox-stage">
                <FinderThumbImage
                  src={previewItem.imageUrl}
                  fallbackProxySrc={previewItem.proxyUrl}
                  alt={previewItem.title}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
