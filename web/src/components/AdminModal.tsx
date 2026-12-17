"use client";

import { CatalogUpdates } from "./CatalogUpdates";
import { AdminUsers } from "./AdminUsers";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GitMerge,
  ImagePlus,
  Layers,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Unlink,
  Users,
  X,
} from "lucide-react";
import type {
  CatalogOverrideRecord,
  CustomVariantInput,
  DollItem,
  MergeMode,
  VariantDisplayBehavior,
  VariantDisplayMode,
} from "@/types";
import { newestFirst, dollMatcher, norm } from "@/utils/catalog";
import {
  ADMIN_DOLL_PREFIX,
  includeAdminCreatedDolls,
  findPotentialDuplicatePairs,
  inferImageProvider,
  inferVariantLabel,
  toSmartThumbUrl,
  buildStandaloneItemFromBase,
} from "@/utils/overrides";
import { ImageFinderModal } from "@/components/ImageFinderModal";

export type AdminTab = "updates" | "create" | "merge" | "variants" | "meta" | "images" | "summary";

interface AdminModalProps {
  open: boolean;
  embedded?: boolean;
  initialDollId: string | null;
  initialTab?: AdminTab;
  adminEmail?: string;
  baseItems: DollItem[];
  overrides: Record<string, CatalogOverrideRecord>;
  availableBrands: string[];
  availableProviders: string[];
  variantDisplayMode: VariantDisplayMode;
  isLocalOnly: boolean;
  onClose: () => void;
  onChangeVariantDisplayMode: (mode: VariantDisplayMode) => void;
  onOpenCollectionsModal?: () => void;
  onSaveOverride: (record: CatalogOverrideRecord) => Promise<boolean>;
  onDeleteOverride: (dollId: string) => Promise<boolean>;
  onMergeDolls: (
    targetDollId: string,
    entries: {
      childDollId: string;
      mode: MergeMode;
      variantLabel?: string;
    }[],
  ) => Promise<boolean>;
}

function buildEmptyOverride(dollId: string): CatalogOverrideRecord {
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
  };
}

function isVariantMergeMode(mode: MergeMode | null | undefined): boolean {
  return (
    mode === "variant" ||
    mode === "variant-grouped" ||
    mode === "variant-separate"
  );
}

function findMergeCandidates(params: {
  selectedBase: DollItem | null;
  baseItems: DollItem[];
  overrides: Record<string, CatalogOverrideRecord>;
  mergedChildren: { item: DollItem; ov: CatalogOverrideRecord }[];
  rawQuery: string;
  searchAllCollections: boolean;
}): DollItem[] {
  const {
    selectedBase,
    baseItems,
    overrides,
    mergedChildren,
    rawQuery,
    searchAllCollections,
  } = params;
  if (!selectedBase) return [];
  const mergedSet = new Set(mergedChildren.map((m) => m.item.id));
  const q = norm(rawQuery.trim());
  const matches = dollMatcher(q);

  const candidates = baseItems.filter((i) => {
    if (i.id === selectedBase.id || mergedSet.has(i.id)) return false;
    const ov = overrides[i.id];
    if (ov?.mergedIntoId || ov?.hidden) return false;
    if (
      !searchAllCollections &&
      selectedBase.brand &&
      i.brand !== selectedBase.brand
    ) {
      return false;
    }
    if (q) {
      return matches(norm(
        `${i.title} ${i.brand || ""} ${i.character} ${i.line} ${i.source || ""} ${i.year || ""}`,
      ));
    }
    return (
      i.brand === selectedBase.brand &&
      i.character === selectedBase.character &&
      (i.line === selectedBase.line || i.year === selectedBase.year)
    );
  });

  candidates.sort((a, b) => {
    const aSameLine = a.line === selectedBase.line ? 0 : 1;
    const bSameLine = b.line === selectedBase.line ? 0 : 1;
    return aSameLine - bSameLine || newestFirst(a, b);
  });

  return candidates.slice(0, 60);
}

export const AdminModal: React.FC<AdminModalProps> = ({
  open,
  embedded = false,
  initialDollId,
  initialTab = "merge",
  adminEmail,
  baseItems: catalogBaseItems,
  overrides,
  availableBrands,
  availableProviders,
  variantDisplayMode,
  isLocalOnly,
  onClose,
  onChangeVariantDisplayMode,
  onOpenCollectionsModal,
  onSaveOverride,
  onDeleteOverride,
  onMergeDolls,
}) => {
  const baseItems = useMemo(() => includeAdminCreatedDolls(catalogBaseItems, overrides).sort((a, b) =>
    (overrides[b.id]?.year ?? b.year ?? 0) - (overrides[a.id]?.year ?? a.year ?? 0) ||
    a.title.localeCompare(b.title, "es")), [catalogBaseItems, overrides]);
  const [createError, setCreateError] = useState("");
  const [newDoll, setNewDoll] = useState({ title: "", brand: "", character: "", line: "", year: "", releaseDate: "", generation: "", type: "Muñeca", source: "", image: "" });
  const [showUsers, setShowUsers] = useState(false);
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [mobileScreen, setMobileScreen] = useState<"home" | "picker" | "editor">(initialDollId ? "editor" : "home");
  const mobileHeadingRef = useRef<HTMLHeadingElement>(null);

  const chooseTask = (task: AdminTab) => {
    setTab(task);
    setPickerQuery("");
    setMobileScreen(task === "updates" || task === "create" || task === "summary" ? "editor" : "picker");
  };

  useEffect(() => {
    if (open && window.matchMedia("(max-width: 820px)").matches) {
      mobileHeadingRef.current?.focus();
    }
  }, [open, mobileScreen, tab]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [pickerQuery, setPickerQuery] = useState("");
  const [mergeQuery, setMergeQuery] = useState("");
  const [mergeCandidateId, setMergeCandidateId] = useState<string>("");
  const [searchAllCollections, setSearchAllCollections] = useState(false);
  const [duplicatePanelOpen, setDuplicatePanelOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Form draft for the selected item
  const [draft, setDraft] = useState<CatalogOverrideRecord | null>(null);
  const [badgesText, setBadgesText] = useState("");

  // Controlled label drafts for linked child items & variant link candidates
  const [childLabels, setChildLabels] = useState<Record<string, string>>({});
  const [variantLinkQuery, setVariantLinkQuery] = useState("");
  const [variantLinkMode, setVariantLinkMode] = useState<MergeMode>("variant");
  const [variantCandidateLabels, setVariantCandidateLabels] = useState<
    Record<string, string>
  >({});

  // Add extra image form
  const [newImgUrl, setNewImgUrl] = useState("");
  const [newImgProvider, setNewImgProvider] = useState<string>("");
  const [newImgName, setNewImgName] = useState("");

  // Add custom variant form
  const [newVarLabel, setNewVarLabel] = useState("");
  const [newVarYear, setNewVarYear] = useState("");
  const [newVarProvider, setNewVarProvider] = useState<string>("");
  const [newVarBehavior, setNewVarBehavior] =
    useState<VariantDisplayBehavior>("auto");
  const [newVarNotes, setNewVarNotes] = useState("");
  const [newVarUrls, setNewVarUrls] = useState("");

  // Edit existing custom variant inline
  const [editingVarId, setEditingVarId] = useState<string | null>(null);
  const [editVarLabel, setEditVarLabel] = useState("");
  const [editVarYear, setEditVarYear] = useState("");
  const [editVarProvider, setEditVarProvider] = useState("");
  const [editVarBehavior, setEditVarBehavior] =
    useState<VariantDisplayBehavior>("auto");
  const [editVarNotes, setEditVarNotes] = useState("");
  const [editVarUrls, setEditVarUrls] = useState("");
  const [finderMode, setFinderMode] = useState<"images" | "new-variant" | null>(
    null,
  );
  const wasOpenRef = useRef(false);

  const baseById = useMemo(
    () => new Map(baseItems.map((i) => [i.id, i])),
    [baseItems],
  );

  // Sync selected item & initial tab when modal transitions to open
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      setFinderMode(null);
      return;
    }
    const justOpened = !wasOpenRef.current;
    wasOpenRef.current = true;

    if (justOpened) {
      setShowUsers(false);
      setTab(initialTab);
      setMobileScreen(initialDollId ? "editor" : "home");
      setMergeCandidateId("");
      setDuplicatePanelOpen(false);
      if (initialDollId && baseById.has(initialDollId)) {
        setSelectedId(initialDollId);
      } else if (
        baseItems.length > 0 &&
        (!selectedId || !baseById.has(selectedId))
      ) {
        setSelectedId(baseItems[0].id);
      }
    } else if ((!selectedId || !baseById.has(selectedId)) && baseItems.length > 0) {
      setSelectedId(baseItems[0].id);
    }
  }, [open, initialDollId, initialTab, baseById, baseItems, selectedId]);

  const selectedBase = selectedId ? baseById.get(selectedId) || null : null;

  // Hydrate form draft when selectedId or overrides change
  useEffect(() => {
    if (!selectedBase) {
      setDraft(null);
      return;
    }
    const existing = overrides[selectedBase.id];
    const next: CatalogOverrideRecord = existing
      ? {
          ...buildEmptyOverride(selectedBase.id),
          ...existing,
          extraImages: [...(existing.extraImages || [])],
          hiddenImageSrcs: [...(existing.hiddenImageSrcs || [])],
          customVariants: [...(existing.customVariants || [])],
        }
      : buildEmptyOverride(selectedBase.id);

    setDraft(next);
    setBadgesText(
      (Array.isArray(next.badges) ? next.badges : selectedBase.badges).join(
        ", ",
      ),
    );
    const defaultSource =
      selectedBase.source?.split("+")[0]?.trim() || "";
    setNewImgProvider(defaultSource);
    setNewVarProvider(defaultSource);
    setEditingVarId(null);
  }, [selectedBase, overrides]);

  // Items already merged/linked into the currently selected item
  const mergedChildren = useMemo(() => {
    if (!selectedBase) return [];
    const out: { item: DollItem; ov: CatalogOverrideRecord }[] = [];
    for (const [id, ov] of Object.entries(overrides)) {
      if (ov.mergedIntoId === selectedBase.id) {
        const item = baseById.get(id);
        if (item) out.push({ item, ov });
      }
    }
    return out;
  }, [selectedBase, overrides, baseById]);

  const imageMergedChildren = useMemo(
    () => mergedChildren.filter((m) => !isVariantMergeMode(m.ov.mergeMode)),
    [mergedChildren],
  );

  const linkedVariantChildren = useMemo(
    () => mergedChildren.filter((m) => isVariantMergeMode(m.ov.mergeMode)),
    [mergedChildren],
  );

  // Keep controlled child label inputs synced with overrides
  useEffect(() => {
    if (!selectedBase) {
      setChildLabels({});
      return;
    }
    const nextLabels: Record<string, string> = {};
    for (const { item, ov } of mergedChildren) {
      nextLabels[item.id] =
        ov.variantLabel ||
        inferVariantLabel(item.title, draft?.title || selectedBase.title);
    }
    setChildLabels(nextLabels);
  }, [mergedChildren, selectedBase, draft?.title]);

  // Candidates for "Juntar muñecas"
  const mergeSuggestions = useMemo(
    () =>
      findMergeCandidates({
        selectedBase,
        baseItems,
        overrides,
        mergedChildren,
        rawQuery: mergeQuery,
        searchAllCollections,
      }),
    [selectedBase, baseItems, overrides, mergedChildren, mergeQuery, searchAllCollections],
  );

  // Candidates for "Vincular como versión"
  const variantLinkCandidates = useMemo(
    () =>
      findMergeCandidates({
        selectedBase,
        baseItems,
        overrides,
        mergedChildren,
        rawQuery: variantLinkQuery,
        searchAllCollections,
      }),
    [
      selectedBase,
      baseItems,
      overrides,
      mergedChildren,
      variantLinkQuery,
      searchAllCollections,
    ],
  );

  // Automatic duplicate pair detector across the catalog
  const duplicatePairs = useMemo(
    () => (open ? findPotentialDuplicatePairs(baseItems, overrides, 80) : []),
    [open, baseItems, overrides],
  );

  const mergeCandidate = useMemo(() => {
    if (!mergeCandidateId || !selectedBase || mergeCandidateId === selectedBase.id) {
      return null;
    }
    const cand = baseById.get(mergeCandidateId) || null;
    if (!cand) return null;
    const ov = overrides[cand.id];
    if (ov?.mergedIntoId) return null;
    return cand;
  }, [mergeCandidateId, selectedBase, baseById, overrides]);

  // Picker list for choosing which item to edit
  const filteredPickerItems = useMemo(() => {
    const q = norm(pickerQuery.trim());
    const matches = dollMatcher(q);
    const matching = q ? baseItems.filter((d) => {
      const ov = overrides[d.id];
      return matches(norm(`${ov?.title || d.title} ${ov?.brand || d.brand || ""} ${ov?.character || d.character} ${ov?.line || d.line} ${ov?.source || d.source || ""} ${ov?.year || d.year || ""}`));
    }) : baseItems;
    const selected = matching.find((item) => item.id === selectedId);
    return selected ? [selected, ...matching.filter((item) => item.id !== selectedId).slice(0, 79)] : matching.slice(0, 80);
  }, [baseItems, pickerQuery, selectedId, overrides]);

  const overrideList = useMemo(
    () =>
      Object.values(overrides).sort((a, b) =>
        (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      ),
    [overrides],
  );

  if (!open) return null;
  if (showUsers && !isLocalOnly) {
    return <AdminUsers onBack={() => setShowUsers(false)} />;
  }

  const buildRecordWithBadges = (
    nextDraft: CatalogOverrideRecord,
  ): CatalogOverrideRecord => {
    const parsedBadges = badgesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      ...nextDraft,
      badges: parsedBadges,
    };
  };

  const persistDraftImmediately = async (
    nextDraft: CatalogOverrideRecord,
  ): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const record = buildRecordWithBadges(nextDraft);
      const ok = await onSaveOverride(record);
      return ok;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCurrent = async () => {
    if (!draft || !selectedBase || busy) return;
    await persistDraftImmediately(draft);
  };

  const handleMergePair = async (
    targetId: string,
    childId: string,
    mode: MergeMode,
    variantLabel?: string,
  ) => {
    if (!targetId || !childId || targetId === childId || busy) return;
    setBusy(true);
    try {
      const child = baseById.get(childId);
      const target = baseById.get(targetId);
      const suggestedLabel = isVariantMergeMode(mode)
        ? variantLabel?.trim() ||
          inferVariantLabel(
            child?.title || childId,
            draft?.title || target?.title || "",
          )
        : undefined;
      const ok = await onMergeDolls(targetId, [
        { childDollId: childId, mode, variantLabel: suggestedLabel },
      ]);
      if (ok && mergeCandidateId === childId) {
        setMergeCandidateId("");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUnmerge = async (childId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const existing = overrides[childId];
      if (!existing) return;
      const hasOtherEdits = Boolean(
        existing.title ||
          existing.extraImages.length ||
          existing.customVariants.length ||
          existing.hidden,
      );
      if (hasOtherEdits) {
        await onSaveOverride({
          ...existing,
          mergedIntoId: null,
          mergeMode: null,
          variantLabel: null,
        });
      } else {
        await onDeleteOverride(childId);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMergedChild = async (
    childOv: CatalogOverrideRecord,
    patch: Partial<CatalogOverrideRecord>,
  ) => {
    if (busy) return;
    setBusy(true);
    try {
      await onSaveOverride({ ...childOv, ...patch });
    } finally {
      setBusy(false);
    }
  };

  const handleAddExtraImage = () => {
    if (!draft || !newImgUrl.trim()) return;
    const url = newImgUrl.trim();
    if (!url.startsWith("http")) return;
    const provider =
      newImgProvider.trim() ||
      inferImageProvider(url, selectedBase?.source);
    const nextExtra = [
      ...draft.extraImages,
      {
        src: url,
        thumb: toSmartThumbUrl(url),
        name:
          newImgName.trim() || `extra_${draft.extraImages.length + 1}.jpg`,
        provider,
      },
    ];
    setDraft({ ...draft, extraImages: nextExtra });
    setNewImgUrl("");
    setNewImgName("");
  };

  const handleCreateAndSaveVariant = async () => {
    if (!draft || !selectedBase || !newVarLabel.trim() || busy) return;
    const urls = newVarUrls
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith("http"));
    const providerClean = newVarProvider.trim() || undefined;

    const created: CustomVariantInput = {
      id: `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: newVarLabel.trim(),
      year: newVarYear.trim() ? Number(newVarYear.trim()) || null : null,
      provider: providerClean,
      notes: newVarNotes.trim() || undefined,
      displayBehavior: newVarBehavior,
      images: urls.map((u, idx) => ({
        src: u,
        thumb: toSmartThumbUrl(u),
        name: `${newVarLabel.trim()}_${idx + 1}.jpg`,
        provider: providerClean || inferImageProvider(u, selectedBase.source),
      })),
    };

    const nextDraft: CatalogOverrideRecord = {
      ...draft,
      customVariants: [...draft.customVariants, created],
    };
    setDraft(nextDraft);
    const ok = await persistDraftImmediately(nextDraft);
    if (ok) {
      setNewVarLabel("");
      setNewVarYear("");
      setNewVarBehavior("auto");
      setNewVarNotes("");
      setNewVarUrls("");
    }
  };

  const startEditCustomVariant = (cv: CustomVariantInput) => {
    setEditingVarId(cv.id);
    setEditVarLabel(cv.label);
    setEditVarYear(cv.year ? String(cv.year) : "");
    setEditVarProvider(cv.provider || "");
    setEditVarBehavior(cv.displayBehavior || "auto");
    setEditVarNotes(cv.notes || "");
    setEditVarUrls((cv.images || []).map((img) => img.src).join("\n"));
  };

  const saveEditCustomVariant = async () => {
    if (!draft || !editingVarId || !editVarLabel.trim() || busy) return;
    const urls = editVarUrls
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith("http"));
    const providerClean = editVarProvider.trim() || undefined;

    const nextDraft: CatalogOverrideRecord = {
      ...draft,
      customVariants: draft.customVariants.map((cv) => {
        if (cv.id !== editingVarId) return cv;
        const prevByUrl = new Map(cv.images.map((im) => [im.src, im]));
        return {
          ...cv,
          label: editVarLabel.trim(),
          year: editVarYear.trim() ? Number(editVarYear.trim()) || null : null,
          provider: providerClean,
          notes: editVarNotes.trim() || undefined,
          displayBehavior: editVarBehavior,
          images: urls.map((u, idx) => {
            const old = prevByUrl.get(u);
            return {
              src: u,
              thumb: old?.thumb || toSmartThumbUrl(u),
              name: old?.name || `${editVarLabel.trim()}_${idx + 1}.jpg`,
              provider:
                providerClean ||
                old?.provider ||
                inferImageProvider(u, selectedBase?.source),
            };
          }),
        };
      }),
    };
    setDraft(nextDraft);
    const ok = await persistDraftImmediately(nextDraft);
    if (ok) {
      setEditingVarId(null);
    }
  };

  const handleDeleteCustomVariant = async (variantId: string) => {
    if (!draft || busy) return;
    const nextDraft: CatalogOverrideRecord = {
      ...draft,
      customVariants: draft.customVariants.filter((v) => v.id !== variantId),
    };
    setDraft(nextDraft);
    await persistDraftImmediately(nextDraft);
  };

  const allEditableImages =
    selectedBase && draft
      ? [
          ...selectedBase.images.map((img) => ({
            ...img,
            provider:
              img.provider || inferImageProvider(img.src, selectedBase.source),
            isExtra: false,
          })),
          ...draft.extraImages.map((img) => ({
            ...img,
            provider: img.provider || inferImageProvider(img.src),
            isExtra: true,
          })),
        ]
      : [];

  const [photoQuery, setPhotoQuery] = useState("");
  const [sourceId, setSourceId] = useState("");
  const sources = useMemo(() => {
    const query = norm(photoQuery.trim());
    const matches = dollMatcher(query);
    if (!query || tab !== "images") return [];
    return baseItems.filter((item) => {
      const ov = overrides[item.id];
      return item.id !== selectedId && matches(norm([
        ov?.title || item.title, ov?.character || item.character,
        ov?.line || item.line, ov?.year || item.year, item.id,
      ].join(" ")));
    }).slice(0, 80);
  }, [baseItems, overrides, selectedId, photoQuery, tab]);
  const source = sources.find((item) => item.id === sourceId);
  const existing = new Set(allEditableImages.map((img) => img.src));
  const availablePhotos = source
    ? buildStandaloneItemFromBase(source, overrides[source.id]).images.filter((img) => {
        if (img.isUserPhoto || !/^https?:\/\//i.test(img.src) || existing.has(img.src)) return false;
        existing.add(img.src);
        return true;
      })
    : [];

  function copyPhotos(photos: typeof availablePhotos) {
    if (!draft || busy) return;
    setDraft({
      ...draft,
      extraImages: [
        ...draft.extraImages,
        ...photos.map(({ src, thumb, name, provider }) => ({ src, thumb, name, provider })),
      ],
    });
  }

  const renderVariantDisplaySwitch = () => (
    <div className="admin-variant-mode-bar">
      <span className="kbd-hint">
        Vista actual de versiones en la galería:
      </span>
      <div className="segmented">
        <button
          type="button"
          className={variantDisplayMode === "grouped" ? "active" : ""}
          onClick={() => onChangeVariantDisplayMode("grouped")}
        >
          Juntas (en 1 ficha)
        </button>
        <button
          type="button"
          className={variantDisplayMode === "separated" ? "active" : ""}
          onClick={() => onChangeVariantDisplayMode("separated")}
        >
          Separadas (tarjetas propias)
        </button>
      </div>
    </div>
  );

  const youLoveItLink = (
    <a href="https://www.youloveit.com/dolls/" target="_blank" rel="noopener noreferrer">
      Consultar novedades en YouLoveIt ↗
    </a>
  );

  const renderNewDollField = (field: keyof typeof newDoll, label: string, type: "text" | "url" | "number" | "date") => (
    <label>{label}
      <input className="ctrl" type={type} value={newDoll[field]}
        required={field === "title" || field === "brand"}
        min={field === "year" ? 1900 : undefined} max={field === "year" ? 2100 : undefined}
        step={field === "year" ? 1 : undefined}
        pattern={field === "image" ? "https?://.*" : undefined}
        list={field === "brand" ? "admin-collections-datalist" : field === "source" ? "admin-providers-datalist" : undefined}
        onChange={(e) => setNewDoll((prev) => ({ ...prev, [field]: e.target.value }))} />
    </label>
  );

  const taskLabels: Record<AdminTab, string> = {
    create: "Nueva muñeca", meta: "Editar datos", images: "Gestionar fotos",
    updates: "Actualizaciones", variants: "Crear versiones", merge: "Unir duplicados", summary: "Historial de cambios",
  };

  const mergedParent =
    draft?.mergedIntoId ? baseById.get(draft.mergedIntoId) || null : null;

  return (
    <div
      className={embedded ? "admin-page" : "modal-backdrop open"}
      role={embedded ? "region" : "dialog"}
      aria-modal={embedded ? undefined : true}
      aria-label="Panel de Administración del Catálogo"
      onClick={(e) => {
        if (!embedded && e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`admin-modal-shell admin-screen-${mobileScreen} ${embedded ? "admin-page-shell" : ""}`}>
        <datalist id="admin-collections-datalist">
          {availableBrands.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
        <datalist id="admin-providers-datalist">
          {availableProviders.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>

        <div className="goal-modal-header admin-desktop-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge admin-badge-icon">
              <Shield size={19} />
            </span>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2>Administrar catálogo</h2>
                {adminEmail && (
                  <span className="admin-account-pill">{adminEmail}</span>
                )}
              </div>
              <p>
                Crea muñecas, edita sus datos, junta fichas y gestiona versiones.
              </p>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {!isLocalOnly && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowUsers(true)}>
                <Users size={15} /> Usuarios
              </button>
            )}
            {onOpenCollectionsModal && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (!embedded) onClose();
                  onOpenCollectionsModal();
                }}
              >
                <Layers size={14} /> Colecciones
              </button>
            )}
            {!embedded && <button
              type="button"
              className="close-modal"
              aria-label="Cerrar panel admin"
              onClick={onClose}
            >
              <X size={18} />
            </button>}
          </div>
        </div>

        <div className="admin-mobile-header">
          {mobileScreen !== "home" && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
              onClick={() => setMobileScreen("home")}><ArrowLeft size={16} /> Volver</button>
          )}
          <h2 ref={mobileHeadingRef} tabIndex={-1}>
            {mobileScreen === "home" ? "Administrar" : taskLabels[tab]}
          </h2>
          {!embedded && <button type="button" className="close-modal" aria-label="Cerrar administración" onClick={onClose}><X size={18} /></button>}
        </div>

        <div className="admin-mobile-home">
          <p>¿Qué quieres hacer?</p>
          <div className="admin-task-list">
            {!isLocalOnly && (
              <button type="button" className="admin-task-card" onClick={() => setShowUsers(true)}>
                <Users size={22} /><span><strong>Usuarios</strong><small>Gestiona los permisos de administrador.</small></span>
              </button>
            )}
            {([
              ["updates", ListChecks, "Actualizaciones", "Revisa novedades antes de añadirlas."],
              ["create", Plus, "Nueva muñeca", "Añade una muñeca al catálogo."],
              ["meta", Pencil, "Editar una muñeca", "Cambia su nombre, colección y otros datos."],
              ["images", ImagePlus, "Añadir o cambiar fotos", "Busca imágenes y elige una portada."],
            ] as const).map(([task, Icon, title, description]) => (
              <button type="button" key={task} className="admin-task-card" onClick={() => chooseTask(task)}>
                <Icon size={22} /><span><strong>{title}</strong><small>{description}</small></span>
              </button>
            ))}
          </div>
          <details className="admin-more-tools">
            <summary>Más herramientas</summary>
            <div className="admin-task-list">
              {([
                ["variants", Layers, "Crear versiones", "Gestiona variantes de una muñeca."],
                ["merge", GitMerge, "Unir duplicados", "Junta fichas de la misma muñeca."],
                ["summary", ListChecks, "Historial de cambios", "Consulta y deshaz cambios del catálogo."],
              ] as const).map(([task, Icon, title, description]) => (
                <button type="button" key={task} className="admin-task-card" onClick={() => chooseTask(task)}>
                  <Icon size={20} /><span><strong>{title}</strong><small>{description}</small></span>
                </button>
              ))}
              {onOpenCollectionsModal && <button type="button" className="admin-task-card" onClick={onOpenCollectionsModal}>
                <Layers size={20} /><span><strong>Gestionar colecciones</strong><small>Organiza las colecciones del catálogo.</small></span>
              </button>}
            </div>
          </details>
        </div>

        <div className="admin-layout">
          {/* LEFT: ITEM PICKER */}
          <aside className="admin-sidebar">
            <button type="button" className="btn btn-pink admin-desktop-create" onClick={() => setTab("create")}>
              <Plus size={16} /> Nueva muñeca
            </button>
            <p className="admin-mobile-picker-hint">Selecciona la muñeca que quieres {tab === "merge" ? "conservar como ficha principal" : tab === "variants" ? "usar como principal" : "editar"}.</p>
            <div className="goal-inline-search" style={{ width: "100%" }}>
              <Search size={14} />
              <input
                type="search"
                style={{ width: "100%" }}
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                aria-label="Buscar muñeca por nombre, personaje o colección"
                placeholder="Buscar muñeca..."
              />
            </div>

            {filteredPickerItems.length === 0 && <p className="kbd-hint" role="status">No hay muñecas con ese nombre. Prueba otro término.</p>}
            <div className="admin-picker-list">
              {filteredPickerItems.map((item) => {
                const ov = overrides[item.id];
                const isSelected = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`goal-doll-pick ${isSelected ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedId(item.id);
                      setMobileScreen("editor");
                      if (tab === "updates" || tab === "summary" || tab === "create") setTab("meta");
                    }}
                  >
                    <img
                      src={ov?.coverOverride || item.cover || undefined}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    <div className="goal-doll-pick-info">
                      <strong>{ov?.title || item.title}</strong>
                      <span>
                        {item.brand ? `${item.brand} · ` : ""}
                        {item.count} fotos ·{" "}
                        {item.source || inferImageProvider(item.cover)}
                      </span>
                    </div>
                    {ov?.hidden && <span className="pill pill-year">Oculta</span>}
                    {ov?.mergedIntoId && (
                      <span className="pill pill-goal">
                        {isVariantMergeMode(ov.mergeMode)
                          ? "Versión"
                          : "Unida"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* RIGHT: EDITOR WORKSPACE */}
          <div className="admin-editor">
            <div className="admin-tabs" role="tablist">
              <button type="button" className={tab === "updates" ? "active" : ""}
                onClick={() => setTab("updates")}>
                <ListChecks size={14} /> Actualizaciones
              </button>
              <button
                type="button"
                className={tab === "merge" ? "active" : ""}
                onClick={() => setTab("merge")}
              >
                <GitMerge size={14} /> Juntar muñecas ({imageMergedChildren.length})
              </button>
              <button
                type="button"
                className={tab === "variants" ? "active" : ""}
                onClick={() => setTab("variants")}
              >
                <Layers size={14} /> Crear versiones (
                {linkedVariantChildren.length +
                  (draft?.customVariants.length || 0)}
                )
              </button>
              <button
                type="button"
                className={tab === "meta" ? "active" : ""}
                onClick={() => setTab("meta")}
              >
                <Sparkles size={14} /> Datos
              </button>
              <button
                type="button"
                className={tab === "images" ? "active" : ""}
                onClick={() => setTab("images")}
              >
                <ImagePlus size={14} /> Imágenes ({allEditableImages.length})
              </button>
              <button
                type="button"
                className={tab === "summary" ? "active" : ""}
                onClick={() => setTab("summary")}
              >
                <ListChecks size={14} /> Historial ({overrideList.length})
              </button>
            </div>

            {selectedBase && draft && tab !== "updates" && tab !== "summary" && tab !== "create" && (
              <div className="admin-selected-banner">
                <img
                  src={draft.coverOverride || selectedBase.cover || undefined}
                  alt=""
                  referrerPolicy="no-referrer"
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong>{draft.title || selectedBase.title}</strong>
                  <div className="kbd-hint">
                    {selectedBase.brand ? `${selectedBase.brand} · ` : ""}
                    {selectedBase.character} · {selectedBase.line} ·{" "}
                    {selectedBase.count} fotos · {selectedBase.source || "—"}
                  </div>
                </div>
                <div className="admin-selected-actions" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {overrides[selectedBase.id] && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => void onDeleteOverride(selectedBase.id)}
                    >
                      <RotateCcw size={13} /> {selectedBase.id.startsWith(ADMIN_DOLL_PREFIX) ? "Eliminar muñeca" : "Restaurar"}
                    </button>
                  )}
                  {(tab === "meta" || tab === "images") && (
                    <button
                      type="button"
                      className="btn btn-pink btn-sm admin-desktop-save"
                      disabled={busy}
                      onClick={() => void handleSaveCurrent()}
                    >
                      <Save size={13} />{" "}
                      {busy ? "Guardando..." : "Guardar cambios"}
                    </button>
                  )}
                </div>
                <button type="button" className="btn btn-ghost btn-sm admin-mobile-change" disabled={busy}
                  onClick={() => setMobileScreen("picker")}>Cambiar muñeca</button>
              </div>
            )}

            {tab === "updates" && (
              <CatalogUpdates items={baseItems} overrides={overrides} providers={availableProviders}
                busy={busy} setBusy={setBusy}
                save={(row, provider, reviewed) => onSaveOverride({
                  ...buildEmptyOverride(ADMIN_DOLL_PREFIX + row.id),
                  title: row.title, brand: row.brand, year: row.year, type: "Muñeca",
                  source: provider, adminNotes: [reviewed, provider, row.url].filter(Boolean).join(" · "),
                })}
              />
            )}

            {tab === "create" && (
              <form className="admin-pane-scroll admin-create-form" onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
                setCreateError("");
                if (!newDoll.title.trim() || !newDoll.brand.trim()) {
                  setCreateError("Indica el nombre y la colección de la muñeca."); return;
                }
                const record = buildEmptyOverride(`${ADMIN_DOLL_PREFIX}${crypto.randomUUID()}`);
                Object.assign(record, {
                  title: newDoll.title.trim(), brand: newDoll.brand.trim(),
                  character: newDoll.character.trim() || null, line: newDoll.line.trim() || null,
                  releaseDate: newDoll.releaseDate || null,
                  year: newDoll.year ? Number(newDoll.year) : null,
                  generation: newDoll.generation.trim() || null, type: newDoll.type.trim() || "Muñeca",
                  source: newDoll.source.trim() || "Administración",
                  coverOverride: newDoll.image.trim() || null,
                  extraImages: newDoll.image.trim() ? [{ src: newDoll.image.trim(), name: newDoll.title.trim(), provider: newDoll.source.trim() || "Administración" }] : [],
                });
                setBusy(true);
                try {
                  if (await onSaveOverride(record)) {
                    setSelectedId(record.dollId); setTab("meta"); setMobileScreen("editor");
                    setNewDoll({ title: "", brand: "", character: "", line: "", year: "", releaseDate: "", generation: "", type: "Muñeca", source: "", image: "" });
                  } else setCreateError("No se pudo crear la muñeca. Revisa el aviso e inténtalo de nuevo.");
                } catch {
                  setCreateError("No se pudo crear la muñeca. Inténtalo de nuevo.");
                } finally { setBusy(false); }
              }}>
                <h3>Nueva muñeca</h3>
                <p className="admin-intro-note">Añade una ficha al catálogo. Después podrás editar sus datos, añadir fotos y crear versiones.</p>
                <div className="admin-create-fields">
                  {renderNewDollField("title", "Nombre", "text")}
                  {renderNewDollField("brand", "Colección / marca", "text")}
                  {renderNewDollField("image", "URL de imagen (opcional)", "url")}
                </div>
                <details className="admin-optional-fields">
                  <summary>Más datos (opcional)</summary>
                  <div className="admin-create-fields">
                    {renderNewDollField("character", "Personaje", "text")}
                    {renderNewDollField("line", "Línea", "text")}
                    {renderNewDollField("year", "Año", "number")}
                    {renderNewDollField("releaseDate", "Fecha de publicación", "date")}
                    {renderNewDollField("generation", "Generación", "text")}
                    {renderNewDollField("type", "Tipo", "text")}
                    {renderNewDollField("source", "Proveedor / fuente", "text")}
                    {newDoll.source.trim().toLowerCase() === "youloveit" && youLoveItLink}
                  </div>
                </details>
                {createError && <p role="alert">{createError}</p>}
                <button type="submit" className="btn btn-pink" disabled={busy}><Plus size={16} /> {busy ? "Creando..." : "Crear muñeca"}</button>
              </form>
            )}

            {/* TAB 1: MERGE DUPLICATE DOLLS */}
            {tab === "merge" && selectedBase && draft && (
              <div className="admin-pane-scroll">
                <p className="admin-intro-note">
                  Fusiona dos muñecas iguales en una sola ficha: se conserva la
                  principal y se suman todas las fotos de la duplicada.
                </p>

                {draft.mergedIntoId && (
                  <div className="admin-already-merged-alert">
                    <div>
                      <strong>Esta muñeca ya está dentro de otra ficha</strong>
                      <p className="kbd-hint" style={{ margin: "2px 0 0" }}>
                        Actualmente forma parte de{" "}
                        <b>{mergedParent?.title || draft.mergedIntoId}</b>.
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {mergedParent && (
                        <button
                          type="button"
                          className="mini-btn active"
                          onClick={() => setSelectedId(mergedParent.id)}
                        >
                          Ir a la ficha principal
                        </button>
                      )}
                      <button
                        type="button"
                        className="mini-btn"
                        disabled={busy}
                        onClick={() => void handleUnmerge(selectedBase.id)}
                      >
                        <Unlink size={12} /> Separar ahora
                      </button>
                    </div>
                  </div>
                )}

                {/* Visual Side-by-Side Merge Stage */}
                <div className="admin-section-box">
                  <div className="goal-config-head">
                    <span className="goal-section-label">
                      Juntar 2 muñecas en una sola
                    </span>
                  </div>

                  <div className="admin-merge-stage">
                    <div className="admin-merge-slot is-primary">
                      <span className="admin-slot-badge">
                        Principal (se conserva)
                      </span>
                      <div className="admin-slot-body">
                        <img
                          src={draft.coverOverride || selectedBase.cover || undefined}
                          alt=""
                          referrerPolicy="no-referrer"
                        />
                        <div className="admin-slot-meta">
                          <strong>{draft.title || selectedBase.title}</strong>
                          <span>
                            {selectedBase.brand ? `${selectedBase.brand} · ` : ""}
                            {selectedBase.character} · {selectedBase.line}
                          </span>
                          <small>
                            {selectedBase.count} fotos ·{" "}
                            {selectedBase.source ||
                              inferImageProvider(selectedBase.cover)}
                          </small>
                        </div>
                      </div>
                    </div>

                    <div className="admin-merge-swap-col">
                      <button
                        type="button"
                        className="mini-btn"
                        disabled={!mergeCandidate || busy}
                        title="Invertir cuál queda como principal"
                        onClick={() => {
                          if (!mergeCandidate) return;
                          const prevPrimary = selectedBase.id;
                          setSelectedId(mergeCandidate.id);
                          setMergeCandidateId(prevPrimary);
                        }}
                      >
                        <ArrowLeftRight size={13} /> Invertir
                      </button>
                    </div>

                    <div
                      className={`admin-merge-slot ${
                        mergeCandidate ? "is-duplicate" : "is-empty"
                      }`}
                    >
                      <span className="admin-slot-badge">
                        Duplicada (se absorbe)
                      </span>
                      {mergeCandidate ? (
                        <div className="admin-slot-body">
                          <img
                            src={mergeCandidate.cover}
                            alt=""
                            referrerPolicy="no-referrer"
                          />
                          <div className="admin-slot-meta">
                            <strong>{mergeCandidate.title}</strong>
                            <span>
                              {mergeCandidate.brand
                                ? `${mergeCandidate.brand} · `
                                : ""}
                              {mergeCandidate.character} ·{" "}
                              {mergeCandidate.line}
                            </span>
                            <small>
                              {mergeCandidate.count} fotos ·{" "}
                              {mergeCandidate.source ||
                                inferImageProvider(mergeCandidate.cover)}
                            </small>
                          </div>
                          <button
                            type="button"
                            className="mini-btn"
                            title="Quitar selección"
                            onClick={() => setMergeCandidateId("")}
                          >
                            Quitar
                          </button>
                        </div>
                      ) : (
                        <p className="kbd-hint" style={{ margin: 0 }}>
                          Selecciona abajo la muñeca duplicada para ver la vista
                          previa y juntarlas.
                        </p>
                      )}
                    </div>
                  </div>

                  {mergeCandidate && (
                    <div className="admin-merge-preview-foot">
                      <span>
                        Resultado:{" "}
                        <strong>
                          {selectedBase.count} + {mergeCandidate.count} fotos →
                          1 ficha única
                        </strong>
                      </span>
                      <button
                        type="button"
                        className="btn btn-pink btn-sm"
                        disabled={busy}
                        onClick={() =>
                          void handleMergePair(
                            selectedBase.id,
                            mergeCandidate.id,
                            "images",
                          )
                        }
                      >
                        <GitMerge size={14} />{" "}
                        {busy
                          ? "Juntando..."
                          : "Juntar en una sola muñeca"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Search & pick the duplicate doll */}
                <div className="admin-section-box">
                  <div className="goal-config-head">
                    <span className="goal-section-label">
                      Elegir la muñeca duplicada ({mergeSuggestions.length}{" "}
                      {mergeQuery
                        ? "resultados"
                        : "sugerencias de la misma línea"}
                      )
                    </span>
                    <label
                      className="check-row"
                      style={{ margin: 0, fontSize: "0.78rem" }}
                    >
                      <input
                        type="checkbox"
                        checked={searchAllCollections}
                        onChange={(e) =>
                          setSearchAllCollections(e.target.checked)
                        }
                      />
                      <span>Todas las colecciones</span>
                    </label>
                  </div>

                  <div className="goal-inline-search" style={{ width: "100%" }}>
                    <Search size={14} />
                    <input
                      type="search"
                      style={{ width: "100%" }}
                      value={mergeQuery}
                      onChange={(e) => setMergeQuery(e.target.value)}
                      placeholder="Buscar la otra muñeca igual para juntar..."
                    />
                  </div>

                  <div className="admin-candidates-list">
                    {mergeSuggestions.map((cand) => {
                      const isPicked = mergeCandidate?.id === cand.id;
                      return (
                        <div key={cand.id} className="admin-candidate-row">
                          <img
                            src={cand.cover}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <strong>{cand.title}</strong>
                            <div className="kbd-hint">
                              {cand.brand ? `${cand.brand} · ` : ""}
                              {cand.line} · {cand.count} fotos ·{" "}
                              {cand.source || inferImageProvider(cand.cover)}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className={`mini-btn ${isPicked ? "active" : ""}`}
                              disabled={busy}
                              onClick={() =>
                                setMergeCandidateId(isPicked ? "" : cand.id)
                              }
                            >
                              {isPicked ? "Seleccionada ✓" : "Seleccionar"}
                            </button>
                            <button
                              type="button"
                              className="mini-btn active"
                              disabled={busy}
                              title="Juntar directamente con la ficha principal"
                              onClick={() =>
                                void handleMergePair(
                                  selectedBase.id,
                                  cand.id,
                                  "images",
                                )
                              }
                            >
                              <GitMerge size={12} /> Juntar ahora
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {mergeSuggestions.length === 0 && (
                      <p className="kbd-hint" style={{ margin: 0 }}>
                        No hay sugerencias automáticas en esta línea; busca por
                        nombre arriba o activa &quot;Todas las colecciones&quot;.
                      </p>
                    )}
                  </div>
                </div>

                {/* Automatic duplicate detector across catalog */}
                <div className="admin-section-box">
                  <div className="goal-config-head">
                    <span className="goal-section-label">
                      Posibles duplicados automáticos ({duplicatePairs.length})
                    </span>
                    <button
                      type="button"
                      className={`mini-btn ${duplicatePanelOpen ? "active" : ""}`}
                      onClick={() => setDuplicatePanelOpen((v) => !v)}
                    >
                      {duplicatePanelOpen ? (
                        <>
                          Ocultar lista <ChevronUp size={12} />
                        </>
                      ) : (
                        <>
                          Ver posibles pares <ChevronDown size={12} />
                        </>
                      )}
                    </button>
                  </div>

                  {duplicatePanelOpen && (
                    duplicatePairs.length === 0 ? (
                      <p className="kbd-hint" style={{ margin: 0 }}>
                        No se detectaron pares duplicados pendientes en el catálogo.
                      </p>
                    ) : (
                      <div className="admin-dup-panel">
                        {duplicatePairs.map((pair) => (
                          <div
                            key={`${pair.primary.id}::${pair.duplicate.id}`}
                            className="admin-dup-row"
                          >
                            <div className="admin-dup-pair-thumbs">
                              <img
                                src={pair.primary.cover}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                              <img
                                src={pair.duplicate.cover}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            </div>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <strong>{pair.primary.title}</strong>
                              <div className="kbd-hint">
                                {pair.primary.brand ? `${pair.primary.brand} · ` : ""}
                                {pair.primary.count} + {pair.duplicate.count}{" "}
                                fotos · <span className="pill pill-goal">{pair.reason}</span>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                              <button
                                type="button"
                                className="mini-btn"
                                disabled={busy}
                                onClick={() => {
                                  setSelectedId(pair.primary.id);
                                  setMergeCandidateId(pair.duplicate.id);
                                }}
                              >
                                Revisar
                              </button>
                              <button
                                type="button"
                                className="mini-btn active"
                                disabled={busy}
                                onClick={() =>
                                  void handleMergePair(
                                    pair.primary.id,
                                    pair.duplicate.id,
                                    "images",
                                  )
                                }
                              >
                                <GitMerge size={12} /> Juntar
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  )}
                </div>

                {/* Already merged children */}
                <div className="admin-section-box">
                  <div className="goal-config-head">
                    <span className="goal-section-label">
                      Fichas ya unidas en esta muñeca ({mergedChildren.length})
                    </span>
                  </div>
                  {mergedChildren.length === 0 ? (
                    <p className="kbd-hint" style={{ margin: 0 }}>
                      Todavía no hay muñecas fusionadas en esta ficha.
                    </p>
                  ) : (
                    <div className="admin-merged-list">
                      {mergedChildren.map(({ item, ov }) => {
                        const mode = ov.mergeMode || "images";
                        const isVar = isVariantMergeMode(mode);
                        return (
                          <div key={item.id} className="admin-merged-row">
                            <img
                              src={ov?.coverOverride || item.cover || undefined}
                              alt=""
                              referrerPolicy="no-referrer"
                            />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <strong>{item.title}</strong>
                              <div className="kbd-hint">
                                {isVar
                                  ? `Vinculada como versión (${ov.variantLabel || "Variante"})`
                                  : "Unida en 1 sola ficha"}{" "}
                                · {item.count} fotos ·{" "}
                                {item.source || inferImageProvider(item.cover)}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="mini-btn"
                              disabled={busy}
                              onClick={() => void handleUnmerge(item.id)}
                            >
                              <Unlink size={12} /> Separar
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: CREATE / LINK VERSIONS */}
            {tab === "variants" && selectedBase && draft && (
              <div className="admin-pane-scroll">
                <p className="admin-intro-note">
                  Crea versiones o ediciones de esta muñeca (V1/V2,
                  Reproducción, Edición EU...) o vincula otra ficha del catálogo
                  como versión.
                </p>

                {renderVariantDisplaySwitch()}

                {/* Principal version label */}
                <div className="admin-section-box">
                  <span className="goal-section-label">
                    Nombre de la versión original (ficha principal)
                  </span>
                  <div className="admin-version-principal-row">
                    <input
                      type="text"
                      className="ctrl"
                      value={draft.variantLabel ?? ""}
                      onChange={(e) =>
                        setDraft({ ...draft, variantLabel: e.target.value })
                      }
                      placeholder="Ej. Original / V1"
                    />
                    <button
                      type="button"
                      className="btn btn-cyan btn-sm"
                      disabled={busy}
                      onClick={() => void handleSaveCurrent()}
                    >
                      <Save size={13} /> Guardar etiqueta
                    </button>
                  </div>
                </div>

                {/* Existing versions */}
                <div className="admin-section-box">
                  <span className="goal-section-label">
                    Versiones de esta muñeca (
                    {linkedVariantChildren.length + draft.customVariants.length})
                  </span>
                  <div className="admin-merged-list">
                    {linkedVariantChildren.map(({ item, ov }) => {
                      const mode = ov.mergeMode || "variant";
                      const labelDraft =
                        childLabels[item.id] ??
                        (ov.variantLabel ||
                          inferVariantLabel(
                            item.title,
                            draft.title || selectedBase.title,
                          ));
                      return (
                        <div key={item.id} className="admin-merged-row">
                          <img
                            src={ov?.coverOverride || item.cover || undefined}
                            alt=""
                            referrerPolicy="no-referrer"
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <strong>{labelDraft}</strong>
                            <div className="kbd-hint">
                              Desde ficha vinculada: {item.title} ({item.count}{" "}
                              fotos)
                            </div>
                            <div className="admin-merge-inline">
                              <select
                                className="ctrl"
                                style={{ height: 30, fontSize: "0.78rem" }}
                                value={mode}
                                onChange={(e) =>
                                  void handleUpdateMergedChild(ov, {
                                    mergeMode: e.target.value as MergeMode,
                                  })
                                }
                              >
                                <option value="variant">
                                  Según config. (Juntas/Separadas)
                                </option>
                                <option value="variant-grouped">
                                  Siempre agrupada en 1 ficha
                                </option>
                                <option value="variant-separate">
                                  Siempre tarjeta separada
                                </option>
                              </select>
                              <input
                                type="text"
                                className="ctrl"
                                style={{ height: 30, fontSize: "0.78rem" }}
                                value={labelDraft}
                                placeholder="Nombre versión..."
                                onChange={(e) =>
                                  setChildLabels((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                onBlur={() => {
                                  const clean = labelDraft.trim();
                                  if (clean !== (ov.variantLabel || "")) {
                                    void handleUpdateMergedChild(ov, {
                                      variantLabel: clean,
                                    });
                                  }
                                }}
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            className="mini-btn"
                            disabled={busy}
                            onClick={() => void handleUnmerge(item.id)}
                          >
                            <Unlink size={12} /> Quitar
                          </button>
                        </div>
                      );
                    })}

                    {draft.customVariants.map((cv) => {
                      const isEditingVar = editingVarId === cv.id;
                      return (
                        <div
                          key={cv.id}
                          className="admin-merged-row"
                          style={{
                            flexDirection: "column",
                            alignItems: "stretch",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                            }}
                          >
                            {cv.images[0] ? (
                              <img
                                src={cv.images[0].thumb || cv.images[0].src}
                                alt=""
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="admin-thumb-placeholder">
                                <Layers size={16} />
                              </div>
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <strong>{cv.label}</strong>
                              <div className="kbd-hint">
                                Versión creada · {cv.images.length} fotos
                                {cv.year ? ` · ${cv.year}` : ""}
                                {cv.provider ? ` · ${cv.provider}` : ""}
                              </div>
                              {cv.notes && (
                                <div className="kbd-hint">{cv.notes}</div>
                              )}
                              <div className="admin-merge-inline">
                                <select
                                  className="ctrl"
                                  style={{ height: 30, fontSize: "0.78rem" }}
                                  disabled={busy}
                                  value={cv.displayBehavior || "auto"}
                                  onChange={(e) => {
                                    const behavior = e.target
                                      .value as VariantDisplayBehavior;
                                    const nextDraft: CatalogOverrideRecord = {
                                      ...draft,
                                      customVariants: draft.customVariants.map(
                                        (v) =>
                                          v.id === cv.id
                                            ? { ...v, displayBehavior: behavior }
                                            : v,
                                      ),
                                    };
                                    setDraft(nextDraft);
                                    void persistDraftImmediately(nextDraft);
                                  }}
                                >
                                  <option value="auto">
                                    Según config. (Juntas/Separadas)
                                  </option>
                                  <option value="grouped">
                                    Siempre agrupada en 1 ficha
                                  </option>
                                  <option value="separated">
                                    Siempre tarjeta separada
                                  </option>
                                </select>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                className="mini-btn"
                                disabled={busy}
                                onClick={() =>
                                  isEditingVar
                                    ? setEditingVarId(null)
                                    : startEditCustomVariant(cv)
                                }
                              >
                                <Pencil size={12} />{" "}
                                {isEditingVar ? "Cerrar" : "Editar"}
                              </button>
                              <button
                                type="button"
                                className="mini-btn btn-danger-mini"
                                disabled={busy}
                                onClick={() =>
                                  void handleDeleteCustomVariant(cv.id)
                                }
                              >
                                <Trash2 size={12} /> Borrar
                              </button>
                            </div>
                          </div>

                          {isEditingVar && (
                            <div className="collection-inline-edit">
                              <div className="prefs-two-cols">
                                <div className="auth-field">
                                  <label>Nombre *</label>
                                  <input
                                    type="text"
                                    className="ctrl"
                                    value={editVarLabel}
                                    onChange={(e) =>
                                      setEditVarLabel(e.target.value)
                                    }
                                  />
                                </div>
                                <div className="auth-field">
                                  <label>Año</label>
                                  <input
                                    type="text"
                                    className="ctrl"
                                    value={editVarYear}
                                    onChange={(e) =>
                                      setEditVarYear(e.target.value)
                                    }
                                  />
                                </div>
                                <div className="auth-field">
                                  <label>Proveedor</label>
                                  <input
                                    type="text"
                                    className="ctrl"
                                    list="admin-providers-datalist"
                                    value={editVarProvider}
                                    onChange={(e) =>
                                      setEditVarProvider(e.target.value)
                                    }
                                  />
                                </div>
                                <div className="auth-field">
                                  <label>Visibilidad en galería</label>
                                  <select
                                    className="ctrl"
                                    value={editVarBehavior}
                                    onChange={(e) =>
                                      setEditVarBehavior(
                                        e.target
                                          .value as VariantDisplayBehavior,
                                      )
                                    }
                                  >
                                    <option value="auto">
                                      Según config. (Juntas/Separadas)
                                    </option>
                                    <option value="grouped">
                                      Siempre agrupada
                                    </option>
                                    <option value="separated">
                                      Siempre separada
                                    </option>
                                  </select>
                                </div>
                                <div
                                  className="auth-field"
                                  style={{ gridColumn: "1 / -1" }}
                                >
                                  <label>Notas</label>
                                  <input
                                    type="text"
                                    className="ctrl"
                                    value={editVarNotes}
                                    onChange={(e) =>
                                      setEditVarNotes(e.target.value)
                                    }
                                  />
                                </div>
                                <div
                                  className="auth-field"
                                  style={{ gridColumn: "1 / -1" }}
                                >
                                  <label>URLs de imágenes (1 por línea)</label>
                                  <textarea
                                    className="admin-textarea"
                                    value={editVarUrls}
                                    onChange={(e) =>
                                      setEditVarUrls(e.target.value)
                                    }
                                  />
                                </div>
                              </div>
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "flex-end",
                                  gap: 8,
                                }}
                              >
                                <button
                                  type="button"
                                  className="btn btn-pink btn-sm"
                                  disabled={!editVarLabel.trim() || busy}
                                  onClick={() => void saveEditCustomVariant()}
                                >
                                  <Check size={13} />{" "}
                                  {busy ? "Guardando..." : "Guardar versión"}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {linkedVariantChildren.length === 0 &&
                      draft.customVariants.length === 0 && (
                        <p className="kbd-hint" style={{ margin: 0 }}>
                          Esta muñeca aún no tiene versiones adicionales. Crea
                          una nueva abajo o vincula otra ficha existente.
                        </p>
                      )}
                  </div>
                </div>

                {/* Create new version from scratch */}
                <div className="admin-section-box">
                  <span className="goal-section-label">
                    <Plus size={14} /> Crear nueva versión desde cero
                  </span>
                  <div className="prefs-two-cols">
                    <div className="auth-field">
                      <label>Nombre de la versión *</label>
                      <input
                        type="text"
                        className="ctrl"
                        value={newVarLabel}
                        onChange={(e) => setNewVarLabel(e.target.value)}
                        placeholder="Ej. V2, Reproducción 2024, Edición EU..."
                      />
                    </div>
                    <div className="auth-field">
                      <label>Año (opcional)</label>
                      <input
                        type="text"
                        className="ctrl"
                        value={newVarYear}
                        onChange={(e) => setNewVarYear(e.target.value)}
                        placeholder="Ej. 2005"
                      />
                    </div>
                    <div className="auth-field">
                      <label>Proveedor de las fotos</label>
                      <input
                        type="text"
                        className="ctrl"
                        list="admin-providers-datalist"
                        value={newVarProvider}
                        onChange={(e) => setNewVarProvider(e.target.value)}
                        placeholder="Ej. Oficial, Archivo, Externo..."
                      />
                    </div>
                    <div className="auth-field">
                      <label>Mostrar en galería</label>
                      <select
                        className="ctrl"
                        value={newVarBehavior}
                        onChange={(e) =>
                          setNewVarBehavior(
                            e.target.value as VariantDisplayBehavior,
                          )
                        }
                      >
                        <option value="auto">
                          Según config. (Juntas/Separadas)
                        </option>
                        <option value="grouped">
                          Siempre en la misma ficha
                        </option>
                        <option value="separated">
                          Siempre tarjeta independiente
                        </option>
                      </select>
                    </div>
                    <div className="auth-field" style={{ gridColumn: "1 / -1" }}>
                      <label>Notas de diferencias</label>
                      <input
                        type="text"
                        className="ctrl"
                        value={newVarNotes}
                        onChange={(e) => setNewVarNotes(e.target.value)}
                        placeholder="Diferencias de maquillaje, ropa, caja, accesorios..."
                      />
                    </div>
                    <div className="auth-field" style={{ gridColumn: "1 / -1" }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <label style={{ margin: 0 }}>
                          URLs de imágenes de esta versión (1 por línea)
                        </label>
                        <button
                          type="button"
                          className="mini-btn"
                          onClick={() => setFinderMode("new-variant")}
                        >
                          <Search size={12} /> Buscar fotos online
                        </button>
                      </div>
                      <textarea
                        className="admin-textarea"
                        value={newVarUrls}
                        onChange={(e) => setNewVarUrls(e.target.value)}
                        placeholder="https://..."
                      />
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-pink btn-sm"
                      disabled={!newVarLabel.trim() || busy}
                      onClick={() => void handleCreateAndSaveVariant()}
                    >
                      <Plus size={14} />{" "}
                      {busy
                        ? "Guardando..."
                        : "Crear y guardar versión"}
                    </button>
                  </div>
                </div>

                {/* Link existing catalog doll as a version */}
                <div className="admin-section-box">
                  <div className="goal-config-head">
                    <span className="goal-section-label">
                      Vincular otra muñeca existente como versión
                    </span>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        alignItems: "center",
                        flexWrap: "wrap",
                      }}
                    >
                      <select
                        className="ctrl"
                        style={{ height: 30, fontSize: "0.78rem" }}
                        aria-label="Modo al añadir como versión"
                        value={variantLinkMode}
                        onChange={(e) =>
                          setVariantLinkMode(e.target.value as MergeMode)
                        }
                      >
                        <option value="variant">Según Juntas/Separadas</option>
                        <option value="variant-grouped">
                          Siempre en 1 ficha
                        </option>
                        <option value="variant-separate">
                          Siempre separada
                        </option>
                      </select>
                      <label
                        className="check-row"
                        style={{ margin: 0, fontSize: "0.78rem" }}
                      >
                        <input
                          type="checkbox"
                          checked={searchAllCollections}
                          onChange={(e) =>
                            setSearchAllCollections(e.target.checked)
                          }
                        />
                        <span>Todas las colecciones</span>
                      </label>
                    </div>
                  </div>

                  <div className="goal-inline-search" style={{ width: "100%" }}>
                    <Search size={14} />
                    <input
                      type="search"
                      style={{ width: "100%" }}
                      value={variantLinkQuery}
                      onChange={(e) => setVariantLinkQuery(e.target.value)}
                      placeholder="Buscar otra muñeca del catálogo para convertirla en versión..."
                    />
                  </div>

                  <div className="admin-candidates-list">
                    {variantLinkCandidates.map((cand) => {
                      const suggested =
                        variantCandidateLabels[cand.id] ??
                        inferVariantLabel(
                          cand.title,
                          draft.title || selectedBase.title,
                        );
                      return (
                        <div key={cand.id} className="admin-candidate-row">
                          <img
                            src={cand.cover}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <strong>{cand.title}</strong>
                            <div className="kbd-hint">
                              {cand.brand ? `${cand.brand} · ` : ""}
                              {cand.line} · {cand.count} fotos
                            </div>
                          </div>
                          <input
                            type="text"
                            className="ctrl"
                            style={{
                              width: 140,
                              height: 30,
                              fontSize: "0.78rem",
                            }}
                            value={suggested}
                            aria-label={`Nombre de versión para ${cand.title}`}
                            placeholder="Ej. V2"
                            onChange={(e) =>
                              setVariantCandidateLabels((prev) => ({
                                ...prev,
                                [cand.id]: e.target.value,
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="mini-btn active"
                            disabled={busy}
                            onClick={() =>
                              void handleMergePair(
                                selectedBase.id,
                                cand.id,
                                variantLinkMode,
                                suggested,
                              )
                            }
                          >
                            + Añadir como versión
                          </button>
                        </div>
                      );
                    })}
                    {variantLinkCandidates.length === 0 && (
                      <p className="kbd-hint" style={{ margin: 0 }}>
                        No hay sugerencias en esta línea; busca arriba o activa
                        &quot;Todas las colecciones&quot;.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: METADATA */}
            {tab === "meta" && selectedBase && draft && (
              <div className="admin-pane-scroll">
                <div className="prefs-two-cols">
                  <div className="auth-field" style={{ gridColumn: "1 / -1" }}>
                    <label>Título de la ficha</label>
                    <input
                      type="text"
                      className="goal-name-input"
                      style={{ fontSize: "0.94rem" }}
                      value={draft.title ?? selectedBase.title}
                      onChange={(e) =>
                        setDraft({ ...draft, title: e.target.value })
                      }
                    />
                  </div>

                  <div className="auth-field">
                    <label>Colección / Marca</label>
                    <input
                      type="text"
                      className="ctrl"
                      list="admin-collections-datalist"
                      value={draft.brand ?? selectedBase.brand ?? ""}
                      onChange={(e) =>
                        setDraft({ ...draft, brand: e.target.value })
                      }
                      placeholder="Nombre de la colección..."
                    />
                  </div>

                  <div className="auth-field">
                    <label>Personaje / Categoría</label>
                    <input
                      type="text"
                      className="ctrl"
                      value={draft.character ?? selectedBase.character}
                      onChange={(e) =>
                        setDraft({ ...draft, character: e.target.value })
                      }
                    />
                  </div>

                  <div className="auth-field">
                    <label>Línea / Serie</label>
                    <input
                      type="text"
                      className="ctrl"
                      value={draft.line ?? selectedBase.line}
                      onChange={(e) =>
                        setDraft({ ...draft, line: e.target.value })
                      }
                    />
                  </div>

                  <div className="auth-field">
                    <label>Fecha de publicación
                      <input className="ctrl" type="date"
                        value={draft.releaseDate ?? (draft.year && draft.year !== selectedBase.year ? "" : selectedBase.releaseDate || "")}
                        onChange={(e) => setDraft({ ...draft, releaseDate: e.target.value,
                          year: e.target.value ? Number(e.target.value.slice(0, 4)) : draft.year })} />
                    </label>
                  </div>
                  <div className="auth-field">
                    <label>Año</label>
                    <input
                      type="text"
                      className="ctrl"
                      value={
                        draft.year !== null && draft.year !== undefined
                          ? String(draft.year)
                          : selectedBase.year
                            ? String(selectedBase.year)
                            : ""
                      }
                      onChange={(e) => {
                        const n = Number(e.target.value.trim());
                        setDraft({
                          ...draft,
                          releaseDate: "",
                          year:
                            e.target.value.trim() && Number.isFinite(n)
                              ? n
                              : null,
                        });
                      }}
                      placeholder="Ej. 2005"
                    />
                  </div>

                  <div className="auth-field">
                    <label>Era / Generación</label>
                    <input
                      type="text"
                      className="ctrl"
                      value={draft.generation ?? selectedBase.generation ?? ""}
                      onChange={(e) =>
                        setDraft({ ...draft, generation: e.target.value })
                      }
                      placeholder="Ej. Serie 1, G1, Collector, 2005–2010..."
                    />
                  </div>

                  <div className="auth-field">
                    <label>Proveedor principal</label>
                    <input
                      type="text"
                      className="ctrl"
                      list="admin-providers-datalist"
                      value={draft.source ?? selectedBase.source ?? ""}
                      onChange={(e) =>
                        setDraft({ ...draft, source: e.target.value })
                      }
                      placeholder="Ej. Oficial, Archivo, Externo..."
                    />
                    {(draft.source ?? selectedBase.source ?? "").trim().toLowerCase() === "youloveit" && youLoveItLink}
                  </div>

                  <div className="auth-field">
                    <label>
                      Etiqueta de versión principal (si tiene variantes)
                    </label>
                    <input
                      type="text"
                      className="ctrl"
                      value={draft.variantLabel ?? ""}
                      onChange={(e) =>
                        setDraft({ ...draft, variantLabel: e.target.value })
                      }
                      placeholder="Ej. V1 / Edición original"
                    />
                  </div>

                  <div className="auth-field">
                    <label>Badges (separados por coma)</label>
                    <input
                      type="text"
                      className="ctrl"
                      value={badgesText}
                      onChange={(e) => setBadgesText(e.target.value)}
                      placeholder="Collector, Edición Limitada, Reproduction..."
                    />
                  </div>

                  <div className="auth-field" style={{ gridColumn: "1 / -1" }}>
                    <label>
                      Notas editoriales del archivo (visibles en la ficha)
                    </label>
                    <textarea
                      className="admin-textarea"
                      value={draft.adminNotes || ""}
                      onChange={(e) =>
                        setDraft({ ...draft, adminNotes: e.target.value })
                      }
                      placeholder="Ej. Incluye diferencias de edición entre V1 y V2..."
                    />
                  </div>
                </div>

                <label className="check-row" style={{ marginTop: 8 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(draft.hidden)}
                    onChange={(e) =>
                      setDraft({ ...draft, hidden: e.target.checked })
                    }
                  />
                  <span>Ocultar esta ficha del catálogo público</span>
                </label>
              </div>
            )}

            {/* TAB 4: IMAGES & PROVIDERS */}
            {tab === "images" && selectedBase && draft && (
              <div className="admin-pane-scroll">
                <div className="admin-section-box">
                  <label className="goal-section-label" htmlFor="copy-query">Copiar fotos de otra muñeca</label>
                  <input id="copy-query" className="field" placeholder="Busca por nombre, línea o ID"
                    value={photoQuery} onChange={(e) => {
                      setPhotoQuery(e.target.value);
                      setSourceId("");
                    }} />
                  {photoQuery.trim() && (sources.length ? (
                    <select className="field" aria-label="Muñeca de origen" value={source?.id || ""}
                      onChange={(e) => setSourceId(e.target.value)}>
                      <option value="">Elige la muñeca de origen</option>
                      {sources.map((item) => (
                        <option key={item.id} value={item.id}>
                          {overrides[item.id]?.title || item.title} · {item.line} · {item.year} · {item.id}
                        </option>
                      ))}
                    </select>
                  ) : <p className="kbd-hint">Sin coincidencias</p>)}
                  {source && (availablePhotos.length ? (
                    <>
                      <p className="kbd-hint">Pulsa una foto para copiarla. Guarda los cambios para conservar las copias.</p>
                      <div style={{ display: "flex", gap: 6, overflowX: "auto" }}>
                        {availablePhotos.map((img) => (
                          <button key={img.src} type="button" className="mini-btn" disabled={busy}
                            onClick={() => copyPhotos([img])} title="Copiar foto">
                            <img src={img.thumb || img.src} alt={`Copiar ${img.name}`} width={72} height={86}
                              style={{ objectFit: "contain" }} loading="lazy" referrerPolicy="no-referrer" />
                          </button>
                        ))}
                      </div>
                      <button type="button" className="btn btn-sm" disabled={busy}
                        onClick={() => copyPhotos(availablePhotos)}>Copiar todas ({availablePhotos.length})</button>
                    </>
                  ) : <p className="kbd-hint">No quedan fotos nuevas para copiar.</p>)}
                </div>
                <div className="admin-section-box">
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <span className="goal-section-label" style={{ margin: 0 }}>
                      Añadir URL de imagen extra con proveedor
                    </span>
                    <button
                      type="button"
                      className="btn btn-pink btn-sm"
                      onClick={() => setFinderMode("images")}
                    >
                      <Search size={13} /> Buscar en Google y redes
                    </button>
                  </div>
                  <div className="prefs-two-cols">
                    <div className="auth-field" style={{ gridColumn: "1 / -1" }}>
                      <label>URL original de la imagen</label>
                      <input
                        type="text"
                        className="ctrl"
                        value={newImgUrl}
                        onChange={(e) => setNewImgUrl(e.target.value)}
                        placeholder="https://..."
                      />
                    </div>
                    <div className="auth-field">
                      <label>Proveedor</label>
                      <input
                        type="text"
                        className="ctrl"
                        list="admin-providers-datalist"
                        value={newImgProvider}
                        onChange={(e) => setNewImgProvider(e.target.value)}
                        placeholder="Ej. Oficial, Archivo, Externo..."
                      />
                    </div>
                    <div className="auth-field">
                      <label>Nombre / descripción</label>
                      <input
                        type="text"
                        className="ctrl"
                        value={newImgName}
                        onChange={(e) => setNewImgName(e.target.value)}
                        placeholder="Ej. caja_trasera.jpg"
                      />
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="btn btn-cyan btn-sm"
                      disabled={!newImgUrl.trim().startsWith("http")}
                      onClick={handleAddExtraImage}
                    >
                      <ImagePlus size={14} /> Añadir imagen (luego pulsa
                      Guardar)
                    </button>
                  </div>
                </div>

                <div className="admin-images-grid">
                  {allEditableImages.map((img, idx) => {
                    const isHidden = draft.hiddenImageSrcs.includes(img.src);
                    const thumb = img.thumb || img.src;
                    const isCover =
                      draft.coverOverride === thumb ||
                      draft.coverOverride === img.src;
                    return (
                      <div
                        key={`${img.src}-${idx}`}
                        className={`admin-img-card ${isHidden ? "is-hidden" : ""}`}
                      >
                        <div className="admin-img-preview">
                          <img
                            src={thumb}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                          <span className="pill pill-provider">
                            {img.provider}
                          </span>
                        </div>
                        <div className="admin-img-actions">
                          <button
                            type="button"
                            className={`mini-btn ${isCover ? "active" : ""}`}
                            onClick={() =>
                              setDraft({
                                ...draft,
                                coverOverride: isCover ? null : thumb,
                              })
                            }
                          >
                            <Check size={11} />{" "}
                            {isCover ? "Portada" : "Usar portada"}
                          </button>
                          {img.isExtra ? (
                            <button
                              type="button"
                              className="mini-btn btn-danger-mini"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  extraImages: draft.extraImages.filter(
                                    (e) => e.src !== img.src,
                                  ),
                                })
                              }
                            >
                              <Trash2 size={11} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="mini-btn"
                              title={
                                isHidden ? "Mostrar imagen" : "Ocultar imagen"
                              }
                              onClick={() => {
                                const next = isHidden
                                  ? draft.hiddenImageSrcs.filter(
                                      (s) => s !== img.src,
                                    )
                                  : [...draft.hiddenImageSrcs, img.src];
                                setDraft({ ...draft, hiddenImageSrcs: next });
                              }}
                            >
                              {isHidden ? (
                                <Eye size={11} />
                              ) : (
                                <EyeOff size={11} />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 5: ALL OVERRIDES SUMMARY */}
            {tab === "summary" && (
              <div className="admin-pane-scroll">
                <span className="goal-section-label">
                  Historial de ediciones del administrador ({overrideList.length}
                  )
                </span>
                {overrideList.length === 0 ? (
                  <p className="kbd-hint">
                    Aún no has editado, unido ni creado versiones en el catálogo.
                  </p>
                ) : (
                  <div className="admin-merged-list">
                    {overrideList.map((ov) => {
                      const base = baseById.get(ov.dollId);
                      const target = ov.mergedIntoId
                        ? baseById.get(ov.mergedIntoId)
                        : null;
                      return (
                        <div key={ov.dollId} className="admin-merged-row">
                          {base && (
                            <img
                              src={base.cover}
                              alt=""
                              referrerPolicy="no-referrer"
                            />
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <strong>
                              {ov.title || base?.title || ov.dollId}
                            </strong>
                            <div className="kbd-hint">
                              {ov.hidden && "Oculta · "}
                              {target &&
                                `${
                                  isVariantMergeMode(ov.mergeMode)
                                    ? `Versión (${ov.variantLabel || "—"} · ${
                                        ov.mergeMode === "variant-grouped"
                                          ? "siempre juntas"
                                          : ov.mergeMode === "variant-separate"
                                            ? "siempre separada"
                                            : "auto"
                                      })`
                                    : "Unida en 1 ficha (imágenes)"
                                } dentro de "${target.title}" · `}
                              {ov.customVariants.length > 0 &&
                                `${ov.customVariants.length} versiones creadas · `}
                              {ov.extraImages.length > 0 &&
                                `+${ov.extraImages.length} fotos extra`}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              type="button"
                              className="mini-btn"
                              onClick={() => {
                                setSelectedId(ov.dollId);
                                setTab("meta");
                                setMobileScreen("editor");
                              }}
                            >
                              Abrir
                            </button>
                            <button
                              type="button"
                              className="mini-btn btn-danger-mini"
                              disabled={busy}
                              onClick={() => void (ov.hidden ? onSaveOverride({ ...ov, hidden: false }) : onDeleteOverride(ov.dollId))}
                            >
                              <RotateCcw size={12} /> {ov.hidden ? "Restaurar ficha" : "Deshacer"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {selectedBase && draft && (tab === "meta" || tab === "images") && (
              <div className="admin-mobile-savebar">
                <button type="button" className="btn btn-pink" disabled={busy} onClick={() => void handleSaveCurrent()}>
                  <Save size={16} /> {busy ? "Guardando..." : "Guardar cambios"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {selectedBase && draft && (
        <ImageFinderModal
          open={Boolean(finderMode)}
          targetDoll={selectedBase}
          isAdmin={true}
          defaultSaveTarget="catalog"
          saveMode="doll"
          onClose={() => setFinderMode(null)}
          onSaveUrlsToCatalog={async (_dollId, images, options) => {
            if (finderMode === "new-variant") {
              const existingUrls = new Set(
                newVarUrls
                  .split(/\r?\n/)
                  .map((s) => s.trim())
                  .filter(Boolean),
              );
              const added = images
                .map((img) => img.src.trim())
                .filter((src) => src.startsWith("http") && !existingUrls.has(src));
              if (added.length > 0) {
                setNewVarUrls((prev) =>
                  prev.trim() ? `${prev.trim()}\n${added.join("\n")}` : added.join("\n"),
                );
              }
              return true;
            }

            const existingSrcs = new Set([
              ...selectedBase.images.map((i) => i.src),
              ...draft.extraImages.map((i) => i.src),
            ]);
            const toAppend = images.filter((img) => !existingSrcs.has(img.src));
            const nextExtras = [
              ...draft.extraImages,
              ...toAppend.map((img) => ({
                src: img.src,
                thumb: img.thumb || toSmartThumbUrl(img.src),
                name: img.name,
                provider: img.provider || inferImageProvider(img.src),
              })),
            ];
            const firstImg = images[0];
            const nextCover =
              options.setAsCover && firstImg
                ? firstImg.thumb || firstImg.src
                : draft.coverOverride;
            setDraft({
              ...draft,
              extraImages: nextExtras,
              coverOverride: nextCover,
            });
            return true;
          }}
        />
      )}
    </div>
  );
};
