"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { GitMerge, Layers, Pencil, Search, Trash2, X } from "lucide-react";
import type { DollItem, MergeMode } from "@/types";
import { norm } from "@/utils/catalog";

export interface GalleryAdminSelection { item: DollItem; x: number; y: number }

interface Props {
  selection: GalleryAdminSelection;
  candidates: DollItem[];
  onClose: () => void;
  onEdit: () => void;
  onMerge: (targetId: string, mode: MergeMode) => Promise<boolean>;
  onRemove: () => Promise<boolean>;
}

export function GalleryAdminMenu({ selection, candidates, onClose, onEdit, onMerge, onRemove }: Props) {
  const { item } = selection;
  const [action, setAction] = useState<"menu" | "merge" | "variant" | "remove">("menu");
  const [query, setQuery] = useState("");
  const [targetId, setTargetId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    openerRef.current = document.activeElement as HTMLElement | null;
    return () => { if (openerRef.current?.isConnected) openerRef.current.focus(); };
  }, []);
  useEffect(() => {
    containerRef.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, [action]);
  const targets = useMemo(() => candidates.filter((candidate) =>
    candidate.id !== item.id && !candidate.isVirtualVariant &&
    norm(`${candidate.title} ${candidate.brand || ""} ${candidate.character} ${candidate.line}`).includes(norm(query))
  ).slice(0, 60), [candidates, item.id, query]);
  const target = candidates.find((candidate) => candidate.id === targetId);
  const run = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const ok = action === "remove" ? await onRemove() : target && await onMerge(target.id, action === "variant" ? "variant" : "images");
      if (ok) closeRef.current();
      else setError("No se pudo guardar el cambio. Inténtalo de nuevo.");
    } catch { setError("No se pudo guardar el cambio. Inténtalo de nuevo."); }
    finally { setBusy(false); }
  };
  const isMenu = action === "menu";
  return (
    <div className={isMenu ? "gallery-admin-backdrop" : "modal-backdrop open"}
      onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}
      onContextMenu={(event) => event.preventDefault()}>
      <div ref={containerRef} className={isMenu ? "gallery-admin-menu" : "gallery-admin-dialog"}
        role={isMenu ? "menu" : "dialog"} aria-modal={isMenu ? undefined : true}
        aria-label={isMenu ? `Administrar ${item.title}` : action === "remove" ? "Eliminar del catálogo" : action === "variant" ? "Hacer versión de otra muñeca" : "Mezclar con otra muñeca"}
        style={isMenu ? { left: Math.max(8, Math.min(selection.x, window.innerWidth - 296)), top: Math.max(8, Math.min(selection.y, window.innerHeight - 310)) } : undefined}
        onKeyDown={(event) => {
          if (event.key === "Escape") { event.stopPropagation(); if (!busy) onClose(); }
          const controls = Array.from(containerRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input") || []);
          const index = controls.indexOf(document.activeElement as HTMLElement);
          if (isMenu && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault(); controls[(index + (event.key === "ArrowDown" ? 1 : -1) + controls.length) % controls.length]?.focus();
          }
          if (event.key === "Tab" && controls.length) {
            if (event.shiftKey && index <= 0) { event.preventDefault(); controls[controls.length - 1]?.focus(); }
            else if (!event.shiftKey && index === controls.length - 1) { event.preventDefault(); controls[0].focus(); }
          }
        }}>
        {isMenu ? <>
          <p className="gallery-admin-menu-title">{item.title}</p>
          <button type="button" role="menuitem" onClick={onEdit}><Pencil size={16} /> Editar ficha</button>
          {!item.isVirtualVariant && <>
            <button type="button" role="menuitem" onClick={() => setAction("merge")}><GitMerge size={16} /> Mezclar con otra…</button>
            <button type="button" role="menuitem" onClick={() => setAction("variant")}><Layers size={16} /> Hacer versión de otra…</button>
          </>}
          <button type="button" role="menuitem" className="gallery-admin-danger" onClick={() => setAction("remove")}><Trash2 size={16} /> Eliminar del catálogo…</button>
          <button type="button" role="menuitem" onClick={onClose}><X size={16} /> Cerrar</button>
        </> : <>
          <header><h2>{action === "remove" ? "Eliminar del catálogo" : action === "variant" ? "Hacer versión de otra" : "Mezclar con otra"}</h2>
            <button type="button" className="close-modal" disabled={busy} onClick={onClose} aria-label="Cerrar"><X size={18} /></button></header>
          <p><strong>{item.title}</strong></p>
          {action === "remove" ? <p>{item.isVirtualVariant ? "Se eliminará esta versión de su ficha principal." : "La ficha dejará de aparecer en el catálogo. Podrás recuperarla desde Administrar → Historial de cambios."}</p> : <>
            <p>{action === "variant" ? "Elige la muñeca principal a la que pertenecerá esta versión." : "Elige la ficha que se conservará. Las fotos de esta muñeca se añadirán a ella."}</p>
            <label className="goal-inline-search"><Search size={16} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar otra muñeca…" aria-label="Buscar muñeca principal" /></label>
            <div className="gallery-admin-targets">
              {targets.map((candidate) => <button type="button" key={candidate.id} className={`goal-doll-pick ${candidate.id === targetId ? "selected" : ""}`} aria-pressed={candidate.id === targetId} disabled={busy} onClick={() => setTargetId(candidate.id)}>
                {candidate.cover && <img src={candidate.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                <span className="goal-doll-pick-info"><strong>{candidate.title}</strong><span>{candidate.brand} · {candidate.character}</span></span>
              </button>)}
              {!targets.length && <p role="status">No hay muñecas que coincidan.</p>}
            </div>
            {target && <p role="status">Se conserva <strong>{target.title}</strong>. {action === "variant" ? "La muñeca seleccionada será una versión de esta ficha." : "Las dos fichas se mostrarán como una sola."}</p>}
          </>}
          {error && <p role="alert">{error}</p>}
          <footer><button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancelar</button>
            <button type="button" className="btn btn-pink" disabled={busy || (action !== "remove" && !target)} onClick={() => void run()}>{busy ? "Guardando…" : action === "remove" ? "Eliminar" : action === "variant" ? "Convertir en versión" : "Mezclar fichas"}</button></footer>
        </>}
      </div>
    </div>
  );
}
