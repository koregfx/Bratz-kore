"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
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
import { norm } from "@/utils/catalog";
import {
  inferImageProvider,
  inferVariantLabel,
  toSmartThumbUrl,
} from "@/utils/overrides";
import { ImageFinderModal } from "@/components/ImageFinderModal";

interface AdminModalProps {
  open: boolean;
  initialDollId: string | null;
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

type AdminTab = "meta" | "merge" | "variants" | "images" | "summary";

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

export const AdminModal: React.FC<AdminModalProps> = ({
  open,
  initialDollId,
  baseItems,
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
  const [tab, setTab] = useState<AdminTab>("meta");
  const [selectedId, setSelectedId] = useState<string>("");
  const [pickerQuery, setPickerQuery] = useState("");
  const [mergeQuery, setMergeQuery] = useState("");
  const [searchAllCollections, setSearchAllCollections] = useState(false);
  const [busy, setBusy] = useState(false);

  // Form draft for the selected item
  const [draft, setDraft] = useState<CatalogOverrideRecord | null>(null);
  const [badgesText, setBadgesText] = useState("");

  // Controlled label drafts for linked child items
  const [childLabels, setChildLabels] = useState<Record<string, string>>({});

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
  const [finderOpen, setFinderOpen] = useState(false);

  const baseById = useMemo(
    () => new Map(baseItems.map((i) => [i.id, i])),
    [baseItems],
  );

  // Sync selected item when modal opens
  useEffect(() => {
    if (!open) {
      setFinderOpen(false);
      return;
    }
    if (initialDollId && baseById.has(initialDollId)) {
      setSelectedId(initialDollId);
      setTab("meta");
    } else if ((!selectedId || !baseById.has(selectedId)) && baseItems.length > 0) {
      setSelectedId(baseItems[0].id);
    }
  }, [open, initialDollId, baseById, baseItems, selectedId]);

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

  // Smart sibling suggestions for grouping / merging
  const mergeSuggestions = useMemo(() => {
    if (!selectedBase) return [];
    const mergedSet = new Set(mergedChildren.map((m) => m.item.id));
    const q = norm(mergeQuery.trim());

    const candidates = baseItems.filter((i) => {
      if (i.id === selectedBase.id || mergedSet.has(i.id)) return false;
      const ov = overrides[i.id];
      if (ov?.mergedIntoId) return false;
      if (!searchAllCollections && selectedBase.brand && i.brand !== selectedBase.brand) {
        return false;
      }
      if (q) {
        return norm(
          `${i.title} ${i.brand || ""} ${i.character} ${i.line} ${i.source || ""} ${i.year || ""}`,
        ).includes(q);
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
      return aSameLine - bSameLine || a.title.localeCompare(b.title, "es");
    });

    return candidates.slice(0, 60);
  }, [
    selectedBase,
    baseItems,
    overrides,
    mergedChildren,
    mergeQuery,
    searchAllCollections,
  ]);

  // Picker list for choosing which item to edit
  const filteredPickerItems = useMemo(() => {
    const q = norm(pickerQuery.trim());
    if (!q) return baseItems.slice(0, 80);
    return baseItems
      .filter((d) =>
        norm(
          `${d.title} ${d.brand || ""} ${d.character} ${d.line} ${d.source || ""} ${d.year || ""}`,
        ).includes(q),
      )
      .slice(0, 80);
  }, [baseItems, pickerQuery]);

  const overrideList = useMemo(
    () =>
      Object.values(overrides).sort((a, b) =>
        (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      ),
    [overrides],
  );

  if (!open) return null;

  const handleSaveCurrent = async () => {
    if (!draft || !selectedBase || busy) return;
    setBusy(true);
    try {
      const parsedBadges = badgesText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const record: CatalogOverrideRecord = {
        ...draft,
        badges: parsedBadges,
      };
      await onSaveOverride(record);
    } finally {
      setBusy(false);
    }
  };

  const handleMergeOne = async (child: DollItem, mode: MergeMode) => {
    if (!selectedBase || busy) return;
    setBusy(true);
    try {
      const suggestedLabel = isVariantMergeMode(mode)
        ? inferVariantLabel(child.title, draft?.title || selectedBase.title)
        : undefined;
      await onMergeDolls(selectedBase.id, [
        { childDollId: child.id, mode, variantLabel: suggestedLabel },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleMergeAllSuggestedAsVariants = async () => {
    if (!selectedBase || !mergeSuggestions.length || busy) return;
    const sameLine = mergeSuggestions.filter(
      (c) =>
        c.line === selectedBase.line && c.character === selectedBase.character,
    );
    const pool = sameLine.length ? sameLine : mergeSuggestions.slice(0, 8);
    setBusy(true);
    try {
      await onMergeDolls(
        selectedBase.id,
        pool.map((child) => ({
          childDollId: child.id,
          mode: "variant" as MergeMode,
          variantLabel: inferVariantLabel(
            child.title,
            draft?.title || selectedBase.title,
          ),
        })),
      );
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

  const handleAddCustomVariant = () => {
    if (!draft || !newVarLabel.trim()) return;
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
        provider: providerClean || inferImageProvider(u, selectedBase?.source),
      })),
    };

    setDraft({
      ...draft,
      customVariants: [...draft.customVariants, created],
    });
    setNewVarLabel("");
    setNewVarYear("");
    setNewVarBehavior("auto");
    setNewVarNotes("");
    setNewVarUrls("");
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

  const saveEditCustomVariant = () => {
    if (!draft || !editingVarId || !editVarLabel.trim()) return;
    const urls = editVarUrls
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith("http"));
    const providerClean = editVarProvider.trim() || undefined;

    setDraft({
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
    });
    setEditingVarId(null);
  };

  const linkedVariantChildren = mergedChildren.filter((m) =>
    isVariantMergeMode(m.ov.mergeMode),
  );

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

  const renderVariantDisplaySwitch = () => (
    <div className="admin-variant-mode-bar">
      <span className="kbd-hint">
        Vista actual de variantes en la galería:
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

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Panel de Administración del Catálogo"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="admin-modal-shell">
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

        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge admin-badge-icon">
              <Shield size={19} />
            </span>
            <div>
              <h2>Panel Admin · Editor de Catálogo</h2>
              <p>
                Edita metadatos, une dos fichas en una o configura variantes para
                mostrarlas juntas o separadas
                {isLocalOnly
                  ? " (guardado local en este navegador)"
                  : " (Supabase)"}
              </p>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {onOpenCollectionsModal && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  onClose();
                  onOpenCollectionsModal();
                }}
              >
                <Layers size={14} /> Colecciones
              </button>
            )}
            <button
              type="button"
              className="close-modal"
              aria-label="Cerrar panel admin"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="admin-layout">
          {/* LEFT: ITEM PICKER */}
          <aside className="admin-sidebar">
            <div className="goal-inline-search" style={{ width: "100%" }}>
              <Search size={14} />
              <input
                type="search"
                style={{ width: "100%" }}
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Buscar pieza a editar..."
              />
            </div>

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
                      if (tab === "summary") setTab("meta");
                    }}
                  >
                    <img
                      src={item.cover}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    <div className="goal-doll-pick-info">
                      <strong>{ov?.title || item.title}</strong>
                      <span>
                        {item.brand ? `${item.brand} · ` : ""}
                        {item.source || inferImageProvider(item.cover)}
                      </span>
                    </div>
                    {ov?.hidden && <span className="pill pill-year">Oculta</span>}
                    {ov?.mergedIntoId && (
                      <span className="pill pill-goal">
                        {isVariantMergeMode(ov.mergeMode)
                          ? "Variante"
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
              <button
                type="button"
                className={tab === "meta" ? "active" : ""}
                onClick={() => setTab("meta")}
              >
                <Sparkles size={14} /> Datos
              </button>
              <button
                type="button"
                className={tab === "merge" ? "active" : ""}
                onClick={() => setTab("merge")}
              >
                <GitMerge size={14} /> Unir / Agrupar ({mergedChildren.length})
              </button>
              <button
                type="button"
                className={tab === "variants" ? "active" : ""}
                onClick={() => setTab("variants")}
              >
                <Layers size={14} /> Variantes (
                {linkedVariantChildren.length +
                  (draft?.customVariants.length || 0)}
                )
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
                <ListChecks size={14} /> Cambios ({overrideList.length})
              </button>
            </div>

            {selectedBase && draft && tab !== "summary" && (
              <div className="admin-selected-banner">
                <img
                  src={draft.coverOverride || selectedBase.cover}
                  alt=""
                  referrerPolicy="no-referrer"
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong>{draft.title || selectedBase.title}</strong>
                  <div className="kbd-hint">
                    ID: <code>{selectedBase.id}</code> · Proveedor base:{" "}
                    {selectedBase.source || "—"}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {overrides[selectedBase.id] && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => void onDeleteOverride(selectedBase.id)}
                    >
                      <RotateCcw size={13} /> Restaurar
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-pink btn-sm"
                    disabled={busy}
                    onClick={() => void handleSaveCurrent()}
                  >
                    <Save size={13} />{" "}
                    {busy ? "Guardando..." : "Guardar cambios"}
                  </button>
                </div>
              </div>
            )}

            {/* TAB 1: METADATA */}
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
                  </div>

                  <div className="auth-field">
                    <label>Etiqueta de versión principal (si tiene variantes)</label>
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

            {/* TAB 2: MERGE / GROUP ITEMS */}
            {tab === "merge" && selectedBase && draft && (
              <div className="admin-pane-scroll">
                {renderVariantDisplaySwitch()}

                <div className="admin-section-box">
                  <div className="goal-config-head">
                    <span className="goal-section-label">
                      Fichas unidas o vinculadas aquí ({mergedChildren.length})
                    </span>
                  </div>
                  {mergedChildren.length === 0 ? (
                    <p className="kbd-hint" style={{ margin: 0 }}>
                      Todavía no hay otras fichas vinculadas aquí. Usa{" "}
                      <strong>+ Unir (1 ficha)</strong> para fusionar duplicados
                      en una sola ficha, o <strong>+ Variante</strong> para
                      vincular versiones que puedan mostrarse juntas o separadas.
                    </p>
                  ) : (
                    <div className="admin-merged-list">
                      {mergedChildren.map(({ item, ov }) => {
                        const mode = ov.mergeMode || "images";
                        const showVariantLabel = isVariantMergeMode(mode);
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
                              src={item.cover}
                              alt=""
                              referrerPolicy="no-referrer"
                            />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <strong>{item.title}</strong>
                              <div className="kbd-hint">
                                {item.brand ? `${item.brand} · ` : ""}
                                {item.count} fotos ·{" "}
                                {item.source || inferImageProvider(item.cover)}
                              </div>
                              <div className="admin-merge-inline">
                                <select
                                  className="ctrl"
                                  style={{ height: 30, fontSize: "0.78rem" }}
                                  value={mode}
                                  onChange={(e) => {
                                    const nextMode = e.target
                                      .value as MergeMode;
                                    void handleUpdateMergedChild(ov, {
                                      mergeMode: nextMode,
                                      variantLabel: isVariantMergeMode(nextMode)
                                        ? labelDraft
                                        : ov.variantLabel,
                                    });
                                  }}
                                >
                                  <option value="images">
                                    Unidas en 1 ficha (solo fotos · siempre
                                    juntas)
                                  </option>
                                  <option value="variant">
                                    Variante (según config. Juntas/Separadas)
                                  </option>
                                  <option value="variant-grouped">
                                    Variante (siempre agrupada)
                                  </option>
                                  <option value="variant-separate">
                                    Variante (siempre separada)
                                  </option>
                                </select>
                                {showVariantLabel && (
                                  <div
                                    style={{
                                      display: "flex",
                                      gap: 4,
                                      flex: 1,
                                      minWidth: 160,
                                    }}
                                  >
                                    <input
                                      type="text"
                                      className="ctrl"
                                      style={{ height: 30, fontSize: "0.78rem" }}
                                      value={labelDraft}
                                      placeholder="Nombre variante..."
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
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          void handleUpdateMergedChild(ov, {
                                            variantLabel: labelDraft.trim(),
                                          });
                                        }
                                      }}
                                    />
                                  </div>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="mini-btn"
                              disabled={busy}
                              onClick={() => void handleUnmerge(item.id)}
                            >
                              <Unlink size={12} /> Desvincular
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="admin-section-box">
                  <div className="goal-config-head">
                    <span className="goal-section-label">
                      Unir otra ficha aquí ({mergeSuggestions.length}{" "}
                      {mergeQuery
                        ? "resultados"
                        : "sugerencias de la misma línea"}
                      )
                    </span>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <label className="check-row" style={{ margin: 0, fontSize: "0.78rem" }}>
                        <input
                          type="checkbox"
                          checked={searchAllCollections}
                          onChange={(e) =>
                            setSearchAllCollections(e.target.checked)
                          }
                        />
                        <span>Todas las colecciones</span>
                      </label>
                      {!mergeQuery && mergeSuggestions.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-cyan btn-sm"
                          disabled={busy}
                          onClick={() =>
                            void handleMergeAllSuggestedAsVariants()
                          }
                        >
                          <Layers size={13} /> Vincular sugeridas como variantes
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="goal-inline-search" style={{ width: "100%" }}>
                    <Search size={14} />
                    <input
                      type="search"
                      style={{ width: "100%" }}
                      value={mergeQuery}
                      onChange={(e) => setMergeQuery(e.target.value)}
                      placeholder="Buscar otra ficha del catálogo para unir o vincular..."
                    />
                  </div>

                  <div className="admin-candidates-list">
                    {mergeSuggestions.map((cand) => (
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
                            className="mini-btn"
                            disabled={busy}
                            title="Fusiona ambas piezas en 1 sola ficha sumando sus fotos"
                            onClick={() => void handleMergeOne(cand, "images")}
                          >
                            + Unir (1 ficha)
                          </button>
                          <button
                            type="button"
                            className="mini-btn active"
                            disabled={busy}
                            title="Vincula como variante (configurable juntas o separadas)"
                            onClick={() => void handleMergeOne(cand, "variant")}
                          >
                            + Variante
                          </button>
                        </div>
                      </div>
                    ))}
                    {mergeSuggestions.length === 0 && (
                      <p className="kbd-hint">
                        No hay sugerencias automáticas; usa el buscador arriba o
                        activa &quot;Todas las colecciones&quot;.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: VARIANTS */}
            {tab === "variants" && selectedBase && draft && (
              <div className="admin-pane-scroll">
                {renderVariantDisplaySwitch()}

                <div className="admin-section-box">
                  <span className="goal-section-label">
                    Variantes configuradas en esta ficha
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
                            src={item.cover}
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
                                  Siempre agrupada
                                </option>
                                <option value="variant-separate">
                                  Siempre separada
                                </option>
                              </select>
                              <input
                                type="text"
                                className="ctrl"
                                style={{ height: 30, fontSize: "0.78rem" }}
                                value={labelDraft}
                                placeholder="Nombre variante..."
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
                          style={{ flexDirection: "column", alignItems: "stretch" }}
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
                                Variante manual · {cv.images.length} fotos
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
                                  value={cv.displayBehavior || "auto"}
                                  onChange={(e) => {
                                    const behavior = e.target
                                      .value as VariantDisplayBehavior;
                                    setDraft({
                                      ...draft,
                                      customVariants: draft.customVariants.map(
                                        (v) =>
                                          v.id === cv.id
                                            ? { ...v, displayBehavior: behavior }
                                            : v,
                                      ),
                                    });
                                  }}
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
                            </div>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                className="mini-btn"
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
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    customVariants:
                                      draft.customVariants.filter(
                                        (v) => v.id !== cv.id,
                                      ),
                                  })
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
                                  className="btn btn-cyan btn-sm"
                                  disabled={!editVarLabel.trim()}
                                  onClick={saveEditCustomVariant}
                                >
                                  <Check size={13} /> Aplicar cambios (luego pulsa Guardar)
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
                          Esta ficha aún no tiene variantes. Puedes crear una
                          abajo o vincular otras fichas desde la pestaña{" "}
                          <strong>Unir / Agrupar</strong>.
                        </p>
                      )}
                  </div>
                </div>

                <div className="admin-section-box">
                  <span className="goal-section-label">
                    <Plus size={14} /> Añadir variante manual
                  </span>
                  <div className="prefs-two-cols">
                    <div className="auth-field">
                      <label>Nombre de la variante *</label>
                      <input
                        type="text"
                        className="ctrl"
                        value={newVarLabel}
                        onChange={(e) => setNewVarLabel(e.target.value)}
                        placeholder="Ej. V2, Edición EU, Variante B..."
                      />
                    </div>
                    <div className="auth-field">
                      <label>Año (opcional)</label>
                      <input
                        type="text"
                        className="ctrl"
                        value={newVarYear}
                        onChange={(e) => setNewVarYear(e.target.value)}
                        placeholder="Ej. 2002"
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
                        <option value="grouped">Siempre agrupada</option>
                        <option value="separated">Siempre separada</option>
                      </select>
                    </div>
                    <div className="auth-field" style={{ gridColumn: "1 / -1" }}>
                      <label>Notas de la variante</label>
                      <input
                        type="text"
                        className="ctrl"
                        value={newVarNotes}
                        onChange={(e) => setNewVarNotes(e.target.value)}
                        placeholder="Diferencias de acabado, caja, accesorios..."
                      />
                    </div>
                    <div className="auth-field" style={{ gridColumn: "1 / -1" }}>
                      <label>
                        URLs de imágenes de esta variante (1 por línea)
                      </label>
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
                      className="btn btn-cyan btn-sm"
                      disabled={!newVarLabel.trim()}
                      onClick={handleAddCustomVariant}
                    >
                      <Plus size={14} /> Añadir variante (luego pulsa Guardar)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: IMAGES & PROVIDERS */}
            {tab === "images" && selectedBase && draft && (
              <div className="admin-pane-scroll">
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
                      onClick={() => setFinderOpen(true)}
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
                      <ImagePlus size={14} /> Añadir imagen (luego pulsa Guardar)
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
                    Aún no has editado, unido ni ocultado ninguna ficha.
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
                                    ? `Variante (${ov.variantLabel || "—"} · ${
                                        ov.mergeMode === "variant-grouped"
                                          ? "siempre juntas"
                                          : ov.mergeMode === "variant-separate"
                                            ? "siempre separada"
                                            : "auto"
                                      })`
                                    : "Unida en 1 ficha (imágenes)"
                                } dentro de "${target.title}" · `}
                              {ov.customVariants.length > 0 &&
                                `${ov.customVariants.length} variantes manuales · `}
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
                              }}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="mini-btn btn-danger-mini"
                              disabled={busy}
                              onClick={() => void onDeleteOverride(ov.dollId)}
                            >
                              <RotateCcw size={12} /> Deshacer
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {selectedBase && draft && (
        <ImageFinderModal
          open={finderOpen}
          targetDoll={selectedBase}
          isAdmin={true}
          defaultSaveTarget="catalog"
          saveMode="doll"
          onClose={() => setFinderOpen(false)}
          onSaveUrlsToCatalog={async (_dollId, images, options) => {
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
