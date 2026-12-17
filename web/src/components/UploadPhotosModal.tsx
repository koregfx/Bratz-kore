"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  ImagePlus,
  Images,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { DollItem, UserPhotoRecord } from "../types";
import { dollMatcher, norm } from "../utils/catalog";
import { ImageFinderModal } from "./ImageFinderModal";

interface UploadPhotosModalProps {
  open: boolean;
  items: DollItem[];
  userPhotos: UserPhotoRecord[];
  allCharacters: string[];
  allLines: string[];
  availableBrands?: string[];
  onClose: () => void;
  onUploadToDoll: (
    dollId: string,
    files: File[],
    options: { caption?: string; markOwned?: boolean; setAsCover?: boolean },
  ) => Promise<number>;
  onCreateCustomDoll: (payload: {
    title: string;
    brand?: string;
    character: string;
    line: string;
    note: string;
    files: File[];
  }) => Promise<string | null>;
  onDeletePhoto: (photoId: string) => void;
  onOpenDollPhoto: (dollId: string, photoId: string) => void;
  onOpenImageFinderForDoll?: (doll: DollItem) => void;
}

type TabKey = "attach" | "custom" | "album";

export const UploadPhotosModal: React.FC<UploadPhotosModalProps> = ({
  open,
  items,
  userPhotos,
  allCharacters,
  allLines,
  availableBrands = [],
  onClose,
  onUploadToDoll,
  onCreateCustomDoll,
  onDeletePhoto,
  onOpenDollPhoto,
  onOpenImageFinderForDoll,
}) => {
  const [tab, setTab] = useState<TabKey>("attach");

  // Tab 1: Attach to existing doll
  const [dollSearch, setDollSearch] = useState("");
  const [selectedDollId, setSelectedDollId] = useState<string>("");
  const [caption, setCaption] = useState("");
  const [markOwned, setMarkOwned] = useState(true);
  const [setAsCover, setSetAsCover] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [dropHover, setDropHover] = useState(false);

  // Tab 2: New custom item
  const [customTitle, setCustomTitle] = useState("");
  const [customBrand, setCustomBrand] = useState("");
  const [customChar, setCustomChar] = useState("");
  const [customLine, setCustomLine] = useState("Mi Colección");
  const [customNote, setCustomNote] = useState("");
  const [customFiles, setCustomFiles] = useState<File[]>([]);

  const [busy, setBusy] = useState(false);
  const [customFinderOpen, setCustomFinderOpen] = useState(false);
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const attachCameraInputRef = useRef<HTMLInputElement | null>(null);
  const customInputRef = useRef<HTMLInputElement | null>(null);
  const customCameraInputRef = useRef<HTMLInputElement | null>(null);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  const filteredDolls = useMemo(() => {
    const q = norm(dollSearch.trim());
    const matches = dollMatcher(q);
    if (!q) return items;
    return items.filter((d) =>
      matches(norm(`${d.title} ${d.character} ${d.line}`)),
    );
  }, [items, dollSearch]);

  if (!open) return null;

  const selectedDoll = selectedDollId ? itemById.get(selectedDollId) : null;

  const addFilesToList = (
    incoming: FileList | File[],
    setter: React.Dispatch<React.SetStateAction<File[]>>,
  ) => {
    const imgs = Array.from(incoming).filter((f) =>
      f.type.startsWith("image/"),
    );
    if (imgs.length) {
      setter((prev) => [...prev, ...imgs]);
    }
  };

  const handleAttachSubmit = async () => {
    if (!selectedDollId || !stagedFiles.length || busy) return;
    setBusy(true);
    try {
      const added = await onUploadToDoll(selectedDollId, stagedFiles, {
        caption,
        markOwned,
        setAsCover,
      });
      if (added > 0) {
        setStagedFiles([]);
        setCaption("");
        setSetAsCover(false);
        setTab("album");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim() || !customFiles.length || busy) return;
    setBusy(true);
    try {
      const newId = await onCreateCustomDoll({
        title: customTitle.trim(),
        brand: customBrand.trim() || undefined,
        character: customChar.trim() || "Otros",
        line: customLine.trim() || "Mi Colección",
        note: customNote.trim(),
        files: customFiles,
      });
      if (newId) {
        setCustomTitle("");
        setCustomBrand("");
        setCustomNote("");
        setCustomFiles([]);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Mis Fotos"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="upload-modal-shell">
        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <Camera size={19} />
            </span>
            <div>
              <h2>Mis Fotos de Colección</h2>
              <p>
                Sube fotos reales de tus piezas, úsalas como portada o registra
                artículos fuera del catálogo
              </p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="upload-tabs">
          <button
            type="button"
            className={`upload-tab ${tab === "attach" ? "active" : ""}`}
            onClick={() => setTab("attach")}
          >
            <ImagePlus size={15} /> Subir a una muñeca
          </button>
          <button
            type="button"
            className={`upload-tab ${tab === "custom" ? "active" : ""}`}
            onClick={() => setTab("custom")}
          >
            <Plus size={15} /> Añadir muñeca propia
          </button>
          <button
            type="button"
            className={`upload-tab ${tab === "album" ? "active" : ""}`}
            onClick={() => setTab("album")}
          >
            <Images size={15} /> Mi álbum ({userPhotos.length})
          </button>
        </div>

        <div className="upload-modal-body">
          {/* TAB 1: ATTACH TO CATALOG DOLL */}
          {tab === "attach" && (
            <div className="upload-attach-grid">
              <div className="upload-step-card">
                <span className="goal-section-label">
                  1. Elige la muñeca del catálogo
                </span>
                <div className="goal-inline-search" style={{ width: "100%" }}>
                  <Search size={14} />
                  <input
                    type="search"
                    style={{ width: "100%" }}
                    value={dollSearch}
                    onChange={(e) => setDollSearch(e.target.value)}
                    placeholder="Buscar por nombre, personaje o línea..."
                  />
                </div>
                <div className="upload-doll-list">
                  {filteredDolls.slice(0, 120).map((doll) => {
                    const active = doll.id === selectedDollId;
                    return (
                      <button
                        key={doll.id}
                        type="button"
                        className={`goal-doll-pick ${active ? "selected" : ""}`}
                        onClick={() => setSelectedDollId(doll.id)}
                      >
                        <img
                          src={doll.cover}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                        <div className="goal-doll-pick-info">
                          <strong>{doll.title}</strong>
                          <span>
                            {doll.brand ? `${doll.brand} · ` : ""}
                            {doll.character} · {doll.line}
                          </span>
                        </div>
                        <span className="goal-pick-check">
                          {active ? <Check size={14} /> : <Plus size={14} />}
                        </span>
                      </button>
                    );
                  })}
                  {filteredDolls.length > 120 && (
                    <div className="kbd-hint" style={{ padding: "8px 4px", textAlign: "center" }}>
                      Mostrando 120 de {filteredDolls.length} muñecas — escribe en el buscador para filtrar.
                    </div>
                  )}
                </div>
              </div>

              <div className="upload-step-card">
                <span className="goal-section-label">
                  2. Sube tus fotos{" "}
                  {selectedDoll ? `para ${selectedDoll.title}` : ""}
                </span>

                {selectedDoll && onOpenImageFinderForDoll && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: "100%", justifyContent: "center" }}
                    onClick={() => onOpenImageFinderForDoll(selectedDoll)}
                  >
                    <Search size={14} /> Buscar fotos en Google y redes
                  </button>
                )}

                <div className="upload-mobile-camera-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => attachCameraInputRef.current?.click()}
                  >
                    <Camera size={15} /> Hacer foto con cámara
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => attachInputRef.current?.click()}
                  >
                    <ImagePlus size={15} /> Elegir de galería
                  </button>
                  <input
                    ref={attachCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    hidden
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        addFilesToList(e.target.files, setStagedFiles);
                      }
                      e.target.value = "";
                    }}
                  />
                </div>

                <div
                  className={`dropzone ${dropHover ? "active" : ""}`}
                  onClick={() => attachInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropHover(true);
                  }}
                  onDragLeave={() => setDropHover(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDropHover(false);
                    if (e.dataTransfer.files?.length) {
                      addFilesToList(e.dataTransfer.files, setStagedFiles);
                    }
                  }}
                >
                  <Upload size={28} />
                  <strong>Haz clic o arrastra tus fotos aquí</strong>
                  <span>
                    JPG, PNG o WebP · Se optimizan automáticamente para ocupar
                    poco espacio
                  </span>
                  <input
                    ref={attachInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        addFilesToList(e.target.files, setStagedFiles);
                      }
                      e.target.value = "";
                    }}
                  />
                </div>

                {stagedFiles.length > 0 && (
                  <div className="staged-files-list">
                    {stagedFiles.map((file, idx) => (
                      <div key={`${file.name}-${idx}`} className="staged-pill">
                        <span>{file.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setStagedFiles((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <label className="goal-field-label" htmlFor="uploadCaption">
                    Pie de foto opcional
                  </label>
                  <input
                    id="uploadCaption"
                    type="text"
                    className="goal-name-input"
                    style={{ fontSize: "0.9rem", fontWeight: 500 }}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Ej. En mi vitrina, con outfit restyle..."
                  />
                </div>

                <div className="upload-checkboxes">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={markOwned}
                      onChange={(e) => setMarkOwned(e.target.checked)}
                    />
                    <span>Marcar automáticamente como "La tengo" (✓)</span>
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={setAsCover}
                      onChange={(e) => setSetAsCover(e.target.checked)}
                    />
                    <span>Usar la primera foto como portada en la galería</span>
                  </label>
                </div>

                <button
                  type="button"
                  className="btn btn-pink"
                  style={{ justifyContent: "center", marginTop: "auto" }}
                  disabled={!selectedDollId || !stagedFiles.length || busy}
                  onClick={() => void handleAttachSubmit()}
                >
                  <Check size={15} />{" "}
                  {busy
                    ? "Procesando fotos..."
                    : `Guardar ${stagedFiles.length || ""} ${
                        stagedFiles.length === 1 ? "foto" : "fotos"
                      }`}
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: ADD CUSTOM / OUT-OF-CATALOG DOLL */}
          {tab === "custom" && (
            <form
              className="custom-doll-form"
              onSubmit={(e) => void handleCreateCustomSubmit(e)}
            >
              <div className="custom-form-fields">
                <div>
                  <label className="goal-field-label" htmlFor="customTitle">
                    Nombre de la pieza *
                  </label>
                  <input
                    id="customTitle"
                    type="text"
                    required
                    className="goal-name-input"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Ej. Edición Vintage (2005) o Pieza Personalizada"
                  />
                </div>

                <div>
                  <label className="goal-field-label" htmlFor="customBrand">
                    Colección (opcional)
                  </label>
                  <input
                    id="customBrand"
                    list="archive-brands-datalist"
                    className="goal-name-input"
                    style={{ fontSize: "0.92rem", fontWeight: 600 }}
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    placeholder="Ej. Mi Colección..."
                  />
                  <datalist id="archive-brands-datalist">
                    {availableBrands.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>

                <div className="custom-two-cols">
                  <div>
                    <label className="goal-field-label" htmlFor="customChar">
                      Personaje / Categoría
                    </label>
                    <input
                      id="customChar"
                      list="archive-chars-datalist"
                      className="goal-name-input"
                      style={{ fontSize: "0.92rem", fontWeight: 600 }}
                      value={customChar}
                      onChange={(e) => setCustomChar(e.target.value)}
                      placeholder="Ej. Personaje o categoría..."
                    />
                    <datalist id="archive-chars-datalist">
                      {allCharacters.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="goal-field-label" htmlFor="customLine">
                      Línea / Colección
                    </label>
                    <input
                      id="customLine"
                      list="archive-lines-datalist"
                      className="goal-name-input"
                      style={{ fontSize: "0.92rem", fontWeight: 600 }}
                      value={customLine}
                      onChange={(e) => setCustomLine(e.target.value)}
                      placeholder="Ej. Serie 1, Edición Especial, Customs..."
                    />
                    <datalist id="archive-lines-datalist">
                      <option value="Mi Colección" />
                      <option value="Restyles y Customs" />
                      {allLines.map((l) => (
                        <option key={l} value={l} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="note-box">
                  <label htmlFor="customNote">Nota opcional</label>
                  <textarea
                    id="customNote"
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    placeholder="Ej. Completa con accesorios originales, comprada en mercadillo..."
                  />
                </div>
              </div>

              <div className="upload-step-card">
                <span className="goal-section-label">
                  Fotos de tu muñeca (mínimo 1) *
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ width: "100%", justifyContent: "center" }}
                  onClick={() => setCustomFinderOpen(true)}
                >
                  <Search size={14} /> Buscar foto en internet
                </button>
                <div className="upload-mobile-camera-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => customCameraInputRef.current?.click()}
                  >
                    <Camera size={15} /> Hacer foto con cámara
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => customInputRef.current?.click()}
                  >
                    <ImagePlus size={15} /> Elegir de galería
                  </button>
                  <input
                    ref={customCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    hidden
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        addFilesToList(e.target.files, setCustomFiles);
                      }
                      e.target.value = "";
                    }}
                  />
                </div>
                <div
                  className="dropzone"
                  onClick={() => customInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files?.length) {
                      addFilesToList(e.dataTransfer.files, setCustomFiles);
                    }
                  }}
                >
                  <ImagePlus size={28} />
                  <strong>Añadir fotos de esta muñeca</strong>
                  <span>La primera foto será su portada en la galería</span>
                  <input
                    ref={customInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        addFilesToList(e.target.files, setCustomFiles);
                      }
                      e.target.value = "";
                    }}
                  />
                </div>

                {customFiles.length > 0 && (
                  <div className="staged-files-list">
                    {customFiles.map((file, idx) => (
                      <div key={`${file.name}-${idx}`} className="staged-pill">
                        <span>{file.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCustomFiles((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="submit"
                  className="btn btn-pink"
                  style={{ justifyContent: "center", marginTop: "auto" }}
                  disabled={!customTitle.trim() || !customFiles.length || busy}
                >
                  <Plus size={15} />{" "}
                  {busy ? "Guardando..." : "Añadir a mi galería"}
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: ALBUM */}
          {tab === "album" && (
            <div>
              {!userPhotos.length ? (
                <div className="empty-state" style={{ padding: "44px 20px" }}>
                  <Camera size={30} color="#8a8178" />
                  <h3>Aún no has subido fotos propias</h3>
                  <p>
                    Sube fotos de tus piezas desde la pestaña &quot;Subir a una
                    muñeca&quot;, registra una pieza propia o arrastra imágenes
                    directamente sobre cualquier ficha abierta.
                  </p>
                  <button
                    type="button"
                    className="btn btn-pink"
                    onClick={() => setTab("attach")}
                  >
                    <ImagePlus size={15} /> Subir mi primera foto
                  </button>
                </div>
              ) : (
                <div className="album-grid">
                  {userPhotos.map((photo) => {
                    const doll = itemById.get(photo.dollId);
                    return (
                      <div key={photo.id} className="album-card">
                        <div
                          className="album-media"
                          onClick={() => {
                            onClose();
                            onOpenDollPhoto(photo.dollId, photo.id);
                          }}
                        >
                          <img
                            src={photo.thumbUrl || photo.dataUrl}
                            alt={photo.caption || doll?.title || photo.name}
                            loading="lazy"
                          />
                        </div>
                        <div className="album-info">
                          <strong>{doll?.title || "Muñeca"}</strong>
                          {photo.caption && (
                            <span className="album-caption">
                              {photo.caption}
                            </span>
                          )}
                          <div className="album-actions">
                            <span className="kbd-hint">
                              {photo.createdAt.slice(0, 10)}
                            </span>
                            <button
                              type="button"
                              className="goal-delete-btn"
                              title="Eliminar foto"
                              onClick={() => onDeletePhoto(photo.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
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

      <ImageFinderModal
        open={open && customFinderOpen}
        targetDoll={null}
        customSearchContext={{
          title: customTitle.trim(),
          brand: customBrand.trim() || undefined,
          character: customChar.trim() || undefined,
          line: customLine.trim() || undefined,
        }}
        saveMode="files"
        onClose={() => setCustomFinderOpen(false)}
        onPickFilesOnly={(files) => {
          setCustomFiles((prev) => [...prev, ...files]);
          setCustomFinderOpen(false);
        }}
      />
    </div>
  );
};
