"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Code2,
  Compass,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileUp,
  FolderPlus,
  Layers,
  Pencil,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  CollectionDefinition,
  CollectionPack,
  DollItem,
  StoredCollectionPack,
} from "@/types";
import {
  buildAiCollectionPrompt,
  buildCollectionPackFromItems,
  createSampleCollectionCsv,
  createSampleCollectionPackJson,
  EDITORIAL_PALETTE,
  getBrandShortLabel,
  parseCollectionImport,
  slugifyId,
} from "@/utils/collections";

export type CollectionsTab = "library" | "import" | "ai-prompt" | "format";

interface CollectionsModalProps {
  open: boolean;
  initialTab?: CollectionsTab;
  allCollections: CollectionDefinition[];
  importedPacks: StoredCollectionPack[];
  disabledCollectionIds: Set<string>;
  itemCountsByCollectionId: Map<string, number>;
  imageCountsByCollectionId: Map<string, number>;
  allItemsByCollectionId: Map<string, DollItem[]>;
  onClose: () => void;
  onImportPacks: (
    packs: CollectionPack[],
    conflictMode: "replace" | "merge",
  ) => Promise<void>;
  onToggleCollectionEnabled: (
    collectionId: string,
    enabled: boolean,
  ) => Promise<void>;
  onUpdateImportedMeta: (
    collectionId: string,
    patch: Partial<CollectionDefinition>,
  ) => Promise<void>;
  onDeleteImportedCollection: (collectionId: string) => Promise<void>;
  onSelectCollectionFilter: (collectionName: string) => void;
}

interface PreviewPackDraft {
  originalId: string;
  originalName: string;
  pack: CollectionPack;
  name: string;
  shortLabel: string;
  accentColor: string;
  description: string;
  coreCharsText: string;
}

export const CollectionsModal: React.FC<CollectionsModalProps> = ({
  open,
  initialTab = "library",
  allCollections,
  importedPacks,
  disabledCollectionIds,
  itemCountsByCollectionId,
  imageCountsByCollectionId,
  allItemsByCollectionId,
  onClose,
  onImportPacks,
  onToggleCollectionEnabled,
  onUpdateImportedMeta,
  onDeleteImportedCollection,
  onSelectCollectionFilter,
}) => {
  const [tab, setTab] = useState<CollectionsTab>(initialTab);
  const [busy, setBusy] = useState(false);

  // AI prompt builder state
  const [aiCollectionName, setAiCollectionName] = useState("");
  const [aiScope, setAiScope] = useState("");
  const [aiOfficialSources, setAiOfficialSources] = useState("");
  const [aiFandomSources, setAiFandomSources] = useState("");
  const [copiedAiPrompt, setCopiedAiPrompt] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  const generatedAiPrompt = useMemo(
    () =>
      buildAiCollectionPrompt({
        collectionName: aiCollectionName,
        scope: aiScope,
        officialSources: aiOfficialSources,
        fandomSources: aiFandomSources,
      }),
    [aiCollectionName, aiScope, aiOfficialSources, aiFandomSources],
  );

  // Library inline editor & delete confirmation
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editShortLabel, setEditShortLabel] = useState("");
  const [editAccent, setEditAccent] = useState("#e11d74");
  const [editDesc, setEditDesc] = useState("");
  const [editCoreChars, setEditCoreChars] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Import state
  const [dropHover, setDropHover] = useState(false);
  const [fallbackName, setFallbackName] = useState("");
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [parseError, setParseError] = useState("");
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [previewDrafts, setPreviewDrafts] = useState<PreviewPackDraft[]>([]);
  const [conflictMode, setConflictMode] = useState<"replace" | "merge">(
    "replace",
  );
  const [copiedSchema, setCopiedSchema] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const importedById = useMemo(
    () => new Map(importedPacks.map((p) => [p.id, p])),
    [importedPacks],
  );

  const hasConflict = useMemo(
    () =>
      previewDrafts.some((d) => {
        const finalId =
          d.originalId === slugifyId(d.originalName)
            ? slugifyId(d.name)
            : d.originalId;
        return importedById.has(finalId);
      }),
    [previewDrafts, importedById],
  );

  if (!open) return null;

  const downloadTextFile = (
    filename: string,
    content: string,
    mimeType: string,
  ) => {
    const blob = new Blob([content], { type: mimeType });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  };

  const handleExportCollection = (col: CollectionDefinition) => {
    const colItems = allItemsByCollectionId.get(col.id) || [];
    const pack = buildCollectionPackFromItems(col, colItems);
    downloadTextFile(
      `${col.id || slugifyId(col.name)}.collection.json`,
      JSON.stringify(pack, null, 2),
      "application/json",
    );
  };

  const startEditingCollection = (col: CollectionDefinition) => {
    setEditingId(col.id);
    setEditName(col.name);
    setEditShortLabel(col.shortLabel || "");
    setEditAccent(col.accentColor || EDITORIAL_PALETTE[0]);
    setEditDesc(col.description || "");
    setEditCoreChars((col.coreCharacters || []).join(", "));
  };

  const handleSaveCollectionMeta = async (id: string) => {
    if (!editName.trim() || busy) return;
    setBusy(true);
    try {
      const parsedChars = editCoreChars
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await onUpdateImportedMeta(id, {
        name: editName.trim(),
        shortLabel: editShortLabel.trim() || undefined,
        accentColor: editAccent,
        description: editDesc.trim() || undefined,
        coreCharacters: parsedChars,
      });
      setEditingId(null);
    } finally {
      setBusy(false);
    }
  };

  const analyzeRawText = (raw: string, fileName?: string) => {
    setParseError("");
    setParseWarnings([]);
    const res = parseCollectionImport(raw, {
      fileName,
      fallbackCollectionName: fallbackName.trim() || undefined,
    });
    if (!res.ok) {
      setPreviewDrafts([]);
      setParseError(res.error);
      return;
    }
    setParseWarnings(res.warnings);
    setPreviewDrafts(
      res.packs.map((p) => ({
        originalId: p.collection.id,
        originalName: p.collection.name,
        pack: p,
        name: p.collection.name,
        shortLabel:
          p.collection.shortLabel || getBrandShortLabel(p.collection.name),
        accentColor: p.collection.accentColor || EDITORIAL_PALETTE[0],
        description: p.collection.description || "",
        coreCharsText: (p.collection.coreCharacters || []).join(", "),
      })),
    );
  };

  const handleFilePicked = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      analyzeRawText(text, file.name);
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = async () => {
    if (!previewDrafts.length || busy) return;
    setBusy(true);
    try {
      const packsToSave: CollectionPack[] = previewDrafts.map((d) => {
        const cleanName = d.name.trim() || d.originalName;
        const nextId =
          d.originalId === slugifyId(d.originalName)
            ? slugifyId(cleanName)
            : d.originalId;
        const coreChars = d.coreCharsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

        return {
          schemaVersion: 1,
          collection: {
            ...d.pack.collection,
            id: nextId,
            name: cleanName,
            shortLabel:
              d.shortLabel.trim() || getBrandShortLabel(cleanName),
            accentColor: d.accentColor || EDITORIAL_PALETTE[0],
            description: d.description.trim() || undefined,
            coreCharacters: coreChars.length
              ? coreChars
              : d.pack.collection.coreCharacters,
          },
          items: d.pack.items.map((item) => ({
            ...item,
            brand: cleanName,
            collectionId: nextId,
          })),
        };
      });

      await onImportPacks(packsToSave, conflictMode);
      setPreviewDrafts([]);
      setPasteText("");
      setParseWarnings([]);
      setParseError("");
      setTab("library");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Gestor de Colecciones"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="collections-modal-shell">
        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <Layers size={19} />
            </span>
            <div>
              <h2>Colecciones del Archivo</h2>
              <p>
                Sube nuevas colecciones en JSON o CSV, activa o desactiva las
                existentes y exporta cualquier catálogo en formato estándar
              </p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar gestor de colecciones"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="upload-tabs">
          <button
            type="button"
            className={`upload-tab ${tab === "library" ? "active" : ""}`}
            onClick={() => setTab("library")}
          >
            <Layers size={15} /> Colecciones ({allCollections.length})
          </button>
          <button
            type="button"
            className={`upload-tab ${tab === "import" ? "active" : ""}`}
            onClick={() => setTab("import")}
          >
            <FolderPlus size={15} /> Subir colección
          </button>
          <button
            type="button"
            className={`upload-tab ${tab === "ai-prompt" ? "active" : ""}`}
            onClick={() => setTab("ai-prompt")}
          >
            <Sparkles size={15} /> Generar con IA
          </button>
          <button
            type="button"
            className={`upload-tab ${tab === "format" ? "active" : ""}`}
            onClick={() => setTab("format")}
          >
            <Code2 size={15} /> Formato y plantillas
          </button>
        </div>

        <div className="collections-modal-body">
          {/* TAB 1: LIBRARY */}
          {tab === "library" && (
            <div className="collections-library-list">
              {allCollections.map((col) => {
                const stored = importedById.get(col.id);
                const isImported = Boolean(stored) && !col.isBuiltIn;
                const isDisabled =
                  disabledCollectionIds.has(col.id) ||
                  (stored ? !stored.enabled : false);
                const itemCount = itemCountsByCollectionId.get(col.id) || 0;
                const imgCount = imageCountsByCollectionId.get(col.id) || 0;
                const isEditing = editingId === col.id;

                return (
                  <div
                    key={col.id}
                    className={`collection-card-row ${isDisabled ? "is-disabled" : ""}`}
                  >
                    <div className="collection-row-main">
                      <span
                        className="collection-color-badge"
                        style={{
                          background: col.accentColor || EDITORIAL_PALETTE[0],
                        }}
                      >
                        {col.shortLabel || getBrandShortLabel(col.name)}
                      </span>

                      <div className="collection-row-info">
                        <div className="collection-row-title-line">
                          <strong>{col.name}</strong>
                          <span
                            className={`pill ${isImported ? "pill-goal" : "pill-year"}`}
                          >
                            {isImported ? "Importada" : "Base"}
                          </span>
                          {isDisabled && (
                            <span className="pill pill-year">Oculta</span>
                          )}
                        </div>
                        <div className="kbd-hint">
                          {itemCount} artículos · {imgCount} imágenes
                          {col.coreCharacters && col.coreCharacters.length > 0
                            ? ` · Destacados: ${col.coreCharacters.slice(0, 4).join(", ")}`
                            : ""}
                        </div>
                        {col.description && (
                          <div className="collection-row-desc">
                            {col.description}
                          </div>
                        )}
                      </div>

                      <div className="collection-row-actions">
                        <button
                          type="button"
                          className={`mini-btn ${!isDisabled ? "active" : ""}`}
                          disabled={busy}
                          title={
                            isDisabled
                              ? "Activar en el catálogo"
                              : "Ocultar temporalmente del catálogo"
                          }
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await onToggleCollectionEnabled(
                                col.id,
                                isDisabled,
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          {isDisabled ? (
                            <>
                              <Eye size={12} /> Activar
                            </>
                          ) : (
                            <>
                              <EyeOff size={12} /> Activa
                            </>
                          )}
                        </button>

                        {!isDisabled && (
                          <button
                            type="button"
                            className="mini-btn"
                            onClick={() => {
                              onSelectCollectionFilter(col.name);
                              onClose();
                            }}
                          >
                            <Compass size={12} /> Explorar
                          </button>
                        )}

                        <button
                          type="button"
                          className="mini-btn"
                          title="Exportar esta colección en JSON CollectionPack v1"
                          onClick={() => handleExportCollection(col)}
                        >
                          <Download size={12} /> JSON
                        </button>

                        {isImported && (
                          <>
                            <button
                              type="button"
                              className="mini-btn"
                              onClick={() =>
                                isEditing
                                  ? setEditingId(null)
                                  : startEditingCollection(col)
                              }
                            >
                              <Pencil size={12} />{" "}
                              {isEditing ? "Cancelar" : "Editar"}
                            </button>

                            {confirmDeleteId === col.id ? (
                              <button
                                type="button"
                                className="mini-btn btn-danger-mini"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await onDeleteImportedCollection(col.id);
                                    setConfirmDeleteId(null);
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                <Check size={12} /> Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="mini-btn btn-danger-mini"
                                title="Eliminar colección importada"
                                onClick={() => setConfirmDeleteId(col.id)}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {isEditing && (
                      <div className="collection-inline-edit">
                        <div className="prefs-two-cols">
                          <div className="auth-field">
                            <label>Nombre de la colección</label>
                            <input
                              type="text"
                              className="ctrl"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                            />
                          </div>
                          <div className="auth-field">
                            <label>Etiqueta corta (badge)</label>
                            <input
                              type="text"
                              className="ctrl"
                              maxLength={12}
                              value={editShortLabel}
                              onChange={(e) => setEditShortLabel(e.target.value)}
                            />
                          </div>
                          <div className="auth-field">
                            <label>Color de acento</label>
                            <div className="color-swatch-row">
                              <input
                                type="color"
                                value={editAccent}
                                onChange={(e) => setEditAccent(e.target.value)}
                              />
                              {EDITORIAL_PALETTE.slice(0, 8).map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  className={`swatch-dot-btn ${
                                    editAccent.toLowerCase() === c.toLowerCase()
                                      ? "active"
                                      : ""
                                  }`}
                                  style={{ background: c }}
                                  onClick={() => setEditAccent(c)}
                                  aria-label={`Elegir color ${c}`}
                                />
                              ))}
                            </div>
                          </div>
                          <div className="auth-field">
                            <label>Categorías / personajes destacados (coma)</label>
                            <input
                              type="text"
                              className="ctrl"
                              value={editCoreChars}
                              onChange={(e) => setEditCoreChars(e.target.value)}
                              placeholder="Ej. Alpha, Beta, Gamma"
                            />
                          </div>
                          <div
                            className="auth-field"
                            style={{ gridColumn: "1 / -1" }}
                          >
                            <label>Descripción</label>
                            <input
                              type="text"
                              className="ctrl"
                              value={editDesc}
                              onChange={(e) => setEditDesc(e.target.value)}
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
                            disabled={!editName.trim() || busy}
                            onClick={() => void handleSaveCollectionMeta(col.id)}
                          >
                            <Check size={14} /> Guardar cambios
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="collections-add-cta">
                <button
                  type="button"
                  className="btn btn-pink"
                  onClick={() => setTab("import")}
                >
                  <FolderPlus size={15} /> Subir nueva colección
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: IMPORT */}
          {tab === "import" && (
            <div className="collections-import-pane">
              <div className="auth-field">
                <label htmlFor="importFallbackName">
                  Nombre de la colección (opcional si el archivo ya lo incluye)
                </label>
                <input
                  id="importFallbackName"
                  type="text"
                  className="ctrl"
                  value={fallbackName}
                  onChange={(e) => setFallbackName(e.target.value)}
                  placeholder="Ej. Rainbow High, Pullip, Hot Wheels, Mi Colección..."
                />
              </div>

              <div
                className={`dropzone ${dropHover ? "active" : ""}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropHover(true);
                }}
                onDragLeave={() => setDropHover(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropHover(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFilePicked(file);
                }}
              >
                <FileUp size={28} />
                <strong>Haz clic o arrastra tu archivo .json o .csv aquí</strong>
                <span>
                  Soporta CollectionPack v1, catálogos multi-colección, arrays
                  JSON simples o hojas CSV con cabeceras
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFilePicked(file);
                    e.target.value = "";
                  }}
                />
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => setShowPasteBox((v) => !v)}
                >
                  <Code2 size={13} />{" "}
                  {showPasteBox
                    ? "Ocultar cuadro de texto"
                    : "Pegar JSON o CSV directamente"}
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => setTab("format")}
                >
                  <FileSpreadsheet size={13} /> Ver formato y plantillas
                </button>
              </div>

              {showPasteBox && (
                <div className="admin-section-box">
                  <label className="goal-field-label" htmlFor="pasteCollectionText">
                    Pega aquí el contenido JSON o CSV
                  </label>
                  <textarea
                    id="pasteCollectionText"
                    className="admin-textarea"
                    style={{ minHeight: 140, fontFamily: "var(--font-mono)" }}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder='{"schemaVersion": 1, "collection": {"name": "Mi Colección"}, "items": [...]}'
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="btn btn-cyan btn-sm"
                      disabled={!pasteText.trim()}
                      onClick={() => analyzeRawText(pasteText)}
                    >
                      Analizar texto
                    </button>
                  </div>
                </div>
              )}

              {parseError && (
                <div className="collections-alert-error">
                  <AlertTriangle size={16} />
                  <span>{parseError}</span>
                </div>
              )}

              {parseWarnings.length > 0 && (
                <div className="collections-alert-warn">
                  <AlertTriangle size={15} />
                  <div>
                    <strong>
                      Avisos durante la lectura ({parseWarnings.length}):
                    </strong>
                    <ul>
                      {parseWarnings.slice(0, 6).map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                      {parseWarnings.length > 6 && (
                        <li>...y {parseWarnings.length - 6} avisos más</li>
                      )}
                    </ul>
                  </div>
                </div>
              )}

              {previewDrafts.length > 0 && (
                <div className="collections-preview-wrap">
                  <div className="goal-config-head">
                    <span className="goal-section-label">
                      Vista previa lista para importar ({previewDrafts.length}{" "}
                      {previewDrafts.length === 1 ? "colección" : "colecciones"})
                    </span>
                  </div>

                  {previewDrafts.map((draft, idx) => {
                    const totalImgs = draft.pack.items.reduce(
                      (sum, i) => sum + i.count,
                      0,
                    );
                    const uniqueChars = new Set(
                      draft.pack.items.map((i) => i.character),
                    ).size;
                    const uniqueLines = new Set(
                      draft.pack.items.map((i) => i.line),
                    ).size;

                    return (
                      <div key={draft.originalId + idx} className="admin-section-box">
                        <div className="prefs-two-cols">
                          <div className="auth-field">
                            <label>Nombre de la colección *</label>
                            <input
                              type="text"
                              className="ctrl"
                              value={draft.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPreviewDrafts((prev) =>
                                  prev.map((d, i) =>
                                    i === idx ? { ...d, name: val } : d,
                                  ),
                                );
                              }}
                            />
                          </div>
                          <div className="auth-field">
                            <label>Etiqueta corta</label>
                            <input
                              type="text"
                              className="ctrl"
                              maxLength={12}
                              value={draft.shortLabel}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPreviewDrafts((prev) =>
                                  prev.map((d, i) =>
                                    i === idx ? { ...d, shortLabel: val } : d,
                                  ),
                                );
                              }}
                            />
                          </div>
                          <div className="auth-field">
                            <label>Color de colección</label>
                            <div className="color-swatch-row">
                              <input
                                type="color"
                                value={draft.accentColor}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setPreviewDrafts((prev) =>
                                    prev.map((d, i) =>
                                      i === idx
                                        ? { ...d, accentColor: val }
                                        : d,
                                    ),
                                  );
                                }}
                              />
                              {EDITORIAL_PALETTE.slice(0, 8).map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  className={`swatch-dot-btn ${
                                    draft.accentColor.toLowerCase() ===
                                    c.toLowerCase()
                                      ? "active"
                                      : ""
                                  }`}
                                  style={{ background: c }}
                                  onClick={() =>
                                    setPreviewDrafts((prev) =>
                                      prev.map((d, i) =>
                                        i === idx
                                          ? { ...d, accentColor: c }
                                          : d,
                                      ),
                                    )
                                  }
                                  aria-label={`Color ${c}`}
                                />
                              ))}
                            </div>
                          </div>
                          <div className="auth-field">
                            <label>Destacados para chips rápidos (coma)</label>
                            <input
                              type="text"
                              className="ctrl"
                              value={draft.coreCharsText}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPreviewDrafts((prev) =>
                                  prev.map((d, i) =>
                                    i === idx
                                      ? { ...d, coreCharsText: val }
                                      : d,
                                  ),
                                );
                              }}
                            />
                          </div>
                        </div>

                        <div className="kbd-hint">
                          <strong>{draft.pack.items.length}</strong> artículos ·{" "}
                          <strong>{totalImgs}</strong> imágenes ·{" "}
                          <strong>{uniqueChars}</strong> personajes/categorías ·{" "}
                          <strong>{uniqueLines}</strong> líneas
                        </div>

                        <div className="collections-sample-items">
                          {draft.pack.items.slice(0, 3).map((item) => (
                            <div key={item.id} className="collections-sample-pill">
                              {item.cover && (
                                <img
                                  src={item.cover}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                />
                              )}
                              <div>
                                <strong>{item.title}</strong>
                                <span>
                                  {item.character} · {item.line}
                                  {item.year ? ` · ${item.year}` : ""}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  {hasConflict && (
                    <div className="admin-section-box">
                      <span className="goal-section-label">
                        Ya existe una colección importada con el mismo ID
                      </span>
                      <div className="segmented" style={{ width: "fit-content" }}>
                        <button
                          type="button"
                          className={
                            conflictMode === "replace" ? "active" : ""
                          }
                          onClick={() => setConflictMode("replace")}
                        >
                          Reemplazar existente
                        </button>
                        <button
                          type="button"
                          className={conflictMode === "merge" ? "active" : ""}
                          onClick={() => setConflictMode("merge")}
                        >
                          Fusionar (añadir / actualizar)
                        </button>
                      </div>
                    </div>
                  )}

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        setPreviewDrafts([]);
                        setParseWarnings([]);
                        setParseError("");
                      }}
                    >
                      Descartar
                    </button>
                    <button
                      type="button"
                      className="btn btn-pink"
                      disabled={busy}
                      onClick={() => void handleConfirmImport()}
                    >
                      <Upload size={15} />{" "}
                      {busy
                        ? "Guardando..."
                        : "Importar y activar colección"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: GENERATE WITH AI PROMPT */}
          {tab === "ai-prompt" && (
            <div className="collections-format-pane">
              <div className="admin-section-box">
                <span className="goal-section-label">
                  1. Personaliza el prompt para tu IA (con búsqueda web)
                </span>
                <p className="kbd-hint" style={{ margin: 0 }}>
                  Rellena los datos opcionales abajo, copia el prompt y pásalo a
                  tu IA favorita para que recopile la colección cruzando{" "}
                  <strong>fuentes oficiales</strong> +{" "}
                  <strong>fandom / archivo</strong> en formato{" "}
                  <code>CollectionPack v1</code>.
                </p>

                <div className="prefs-two-cols">
                  <div className="auth-field">
                    <label htmlFor="aiColName">Colección / Franquicia</label>
                    <input
                      id="aiColName"
                      type="text"
                      className="ctrl"
                      value={aiCollectionName}
                      onChange={(e) => setAiCollectionName(e.target.value)}
                      placeholder="Ej. Rainbow High, Pullip, Barbie Signature..."
                    />
                  </div>
                  <div className="auth-field">
                    <label htmlFor="aiScope">Alcance de esta tanda</label>
                    <input
                      id="aiScope"
                      type="text"
                      className="ctrl"
                      value={aiScope}
                      onChange={(e) => setAiScope(e.target.value)}
                      placeholder="Ej. Serie 1 y 2, años 2020–2024, solo Collector..."
                    />
                  </div>
                  <div className="auth-field">
                    <label htmlFor="aiOfficial">Fuentes oficiales</label>
                    <input
                      id="aiOfficial"
                      type="text"
                      className="ctrl"
                      value={aiOfficialSources}
                      onChange={(e) => setAiOfficialSources(e.target.value)}
                      placeholder="Ej. Web oficial, tienda oficial, Mattel Creations..."
                    />
                  </div>
                  <div className="auth-field">
                    <label htmlFor="aiFandom">
                      Fuentes de fandom / archivo
                    </label>
                    <input
                      id="aiFandom"
                      type="text"
                      className="ctrl"
                      value={aiFandomSources}
                      onChange={(e) => setAiFandomSources(e.target.value)}
                      placeholder="Ej. Wiki Fandom, archivo comunitario..."
                    />
                  </div>
                </div>
              </div>

              <div className="admin-section-box">
                <div className="goal-config-head">
                  <span className="goal-section-label">
                    2. Prompt listo para copiar
                  </span>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-pink btn-sm"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            generatedAiPrompt,
                          );
                          setCopiedAiPrompt(true);
                          window.setTimeout(
                            () => setCopiedAiPrompt(false),
                            2200,
                          );
                        } catch {
                          // ignore clipboard errors
                        }
                      }}
                    >
                      <Copy size={14} />{" "}
                      {copiedAiPrompt
                        ? "¡Prompt copiado!"
                        : "Copiar prompt para mi IA"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-cyan btn-sm"
                      onClick={() => {
                        setShowPasteBox(true);
                        setTab("import");
                      }}
                    >
                      Ya tengo el JSON <ArrowRight size={14} />
                    </button>
                  </div>
                </div>

                <pre className="collections-code-block ai-prompt-box">
                  {generatedAiPrompt}
                </pre>

                <p className="kbd-hint" style={{ margin: 0 }}>
                  <strong>Consejo para catálogos grandes:</strong> pide la
                  colección por tandas (por año o línea) manteniendo el mismo{" "}
                  <code>collection.id</code> y <code>collection.name</code>; al
                  importar la siguiente tanda en <strong>Subir colección</strong>
                  , elige <em>Fusionar (añadir / actualizar)</em>.
                </p>
              </div>
            </div>
          )}

          {/* TAB 4: FORMAT & TEMPLATES */}
          {tab === "format" && (
            <div className="collections-format-pane">
              <div className="admin-section-box">
                <span className="goal-section-label">
                  Descargar plantillas listas para editar
                </span>
                <p className="kbd-hint" style={{ margin: 0 }}>
                  Puedes empezar desde cualquiera de estas plantillas,
                  completarla en tu editor o hoja de cálculo y subirla en la
                  pestaña <strong>Subir colección</strong>.
                </p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-pink btn-sm"
                    onClick={() =>
                      downloadTextFile(
                        "plantilla_coleccion.json",
                        createSampleCollectionPackJson(),
                        "application/json",
                      )
                    }
                  >
                    <Download size={14} /> Descargar plantilla JSON
                  </button>
                  <button
                    type="button"
                    className="btn btn-cyan btn-sm"
                    onClick={() =>
                      downloadTextFile(
                        "plantilla_coleccion.csv",
                        createSampleCollectionCsv(),
                        "text/csv;charset=utf-8",
                      )
                    }
                  >
                    <FileSpreadsheet size={14} /> Descargar plantilla CSV
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          createSampleCollectionPackJson(),
                        );
                        setCopiedSchema(true);
                        window.setTimeout(() => setCopiedSchema(false), 2000);
                      } catch {
                        // ignore clipboard errors
                      }
                    }}
                  >
                    <Copy size={14} />{" "}
                    {copiedSchema ? "¡Copiado!" : "Copiar JSON de ejemplo"}
                  </button>
                </div>
              </div>

              <div className="admin-section-box">
                <span className="goal-section-label">
                  Esquema estándar CollectionPack v1 (JSON)
                </span>
                <pre className="collections-code-block">
                  {createSampleCollectionPackJson()}
                </pre>
              </div>

              <div className="admin-section-box">
                <span className="goal-section-label">
                  Columnas admitidas en CSV (separador , o ;)
                </span>
                <p className="kbd-hint" style={{ margin: 0 }}>
                  <strong>Obligatoria:</strong> <code>title</code> (o{" "}
                  <code>titulo</code>, <code>name</code>, <code>nombre</code>).
                  <br />
                  <strong>Opcionales estándar:</strong> <code>id</code>,{" "}
                  <code>brand</code> / <code>collection</code>,{" "}
                  <code>character</code> / <code>categoria</code>,{" "}
                  <code>line</code> / <code>serie</code>, <code>type</code>,{" "}
                  <code>year</code>, <code>generation</code>,{" "}
                  <code>source</code>, <code>badges</code> (separados por{" "}
                  <code>|</code> o <code>,</code>), <code>tags</code>,{" "}
                  <code>cover</code>, <code>images</code> (URLs separadas por{" "}
                  <code>|</code>), <code>url</code>.
                  <br />
                  <strong>Columnas extra:</strong> cualquier otra columna (ej.{" "}
                  <code>Escala</code>, <code>Material</code>,{" "}
                  <code>Rareza</code>) se guarda automáticamente en la tabla de
                  atributos de la ficha.
                </p>
              </div>

              <div className="admin-section-box">
                <span className="goal-section-label">
                  Publicar una colección permanente en Vercel (coste 0 BBDD)
                </span>
                <p className="kbd-hint" style={{ margin: 0 }}>
                  Las colecciones subidas desde aquí se guardan al instante en
                  tu navegador. Si quieres que aparezcan por defecto para todos
                  los visitantes del despliegue, exporta el JSON desde{" "}
                  <strong>Colecciones</strong>, guárdalo en{" "}
                  <code>web/public/collections/mi-coleccion.json</code> y añade
                  su ruta en <code>web/public/collections/index.json</code>.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
