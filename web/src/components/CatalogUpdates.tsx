import { providerNews } from "@/utils/providerNews";
import { useState } from "react";
import { reviewUpdates } from "@/utils/catalogUpdates";
import type { DollItem, CatalogOverrideRecord } from "@/types";

type Row = ReturnType<typeof reviewUpdates>[number] & {
  source: string;
  id: string;
  selected: boolean;
  status: "" | "Guardada" | "Error al guardar";
};

function configuredFeeds(): Map<string, string> {
  const feeds = new Map<string, string>();
  try {
    const config = JSON.parse(process.env.NEXT_PUBLIC_CATALOG_FEEDS || "{}");
    for (const [name, url] of Object.entries(config)) {
      if (name.trim() && typeof url === "string" && /^https:\/\//i.test(url) && URL.canParse(url))
        feeds.set(name, url);
    }
  } catch { /* Without a valid feed, allow file and pasted data only. */ }
  return feeds;
}
const feeds = configuredFeeds();

export function CatalogUpdates({ items, overrides, providers, save, busy, setBusy }: {
  items: DollItem[];
  overrides: Record<string, CatalogOverrideRecord>;
  providers: string[];
  save: (row: Row, provider: string, reviewed: string) => Promise<boolean>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [provider, setProvider] = useState("");
  const [input, setInput] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [message, setMessage] = useState("");
  const [reviewed, setReviewed] = useState("");
  const feed = feeds.get(provider);
  const pending = rows.filter(row => !row.reason && !row.duplicate && row.status !== "Guardada");
  const selected = pending.filter(row => row.selected);

  function reset(value: string) {
    setInput(value);
    setRows([]);
    setMessage("");
  }

  async function review(source?: File | string | true) {
    setBusy(true);
    setRows([]);
    setMessage("");
    try {
      let data = input;
      const origins: string[] = [];
      if (source === true) {
        const response = await fetch("/api/catalog-updates", { method: "POST" });
        if (!response.ok) throw Error(response.status === 429 ? "Espera un minuto para actualizar." : "No se pudieron consultar los canales. Revisa tu sesión.");
        const results: { name: string; xml: string }[] = await response.json();
        const lines: string[] = [];
        const summary = results.map(({ name, xml }) => {
          try {
            const entries = providerNews(name, xml);
            lines.push(...entries);
            origins.push(...entries.map(() => name));
            return name + " (" + entries.length + ")";
          } catch { return name + " (no disponible)"; }
        });
        setMessage(summary.join(" · "));
        if (!lines.length) return;
        data = lines.join("\n");
      } else if (source) {
        setInput("");
        let file: Blob;
        if (typeof source === "string") {
          const response = await fetch(source, { credentials: "omit", redirect: "error", cache: "no-store",
            referrerPolicy: "no-referrer", signal: AbortSignal.timeout(15000) });
          if (!response.ok) throw Error("No se pudo consultar el proveedor.");
          file = await response.blob();
        } else file = source;
        if (file.size > 500000) throw Error("El archivo supera 500 KB.");
        data = await file.text();
        setInput(data);
      }
      const catalog = items.map(item => {
        const edit = overrides[item.id];
        return { title: edit?.title || item.title, brand: edit?.brand || item.brand, year: edit?.year ?? item.year };
      });
      setRows(reviewUpdates(data, catalog).map((row, index) => ({
        ...row, source: origins[index] || provider, id: crypto.randomUUID(), selected: false, status: "",
      })));
      setReviewed(new Date().toISOString());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo leer el lote.");
    } finally { setBusy(false); }
  }

  async function apply() {
    if (busy || !selected.length || !window.confirm(`¿Añadir ${selected.length} fichas al catálogo?`)) return;
    setBusy(true);
    let count = 0;
    try {
      for (const row of selected) {
        const ok = await save(row, row.source, reviewed).catch(() => false);
        if (ok) count++;
        setRows(current => current.map(r => r.id === row.id ? {
          ...r, status: ok ? "Guardada" : "Error al guardar", selected: !ok,
        } : r));
      }
      setMessage(`Guardadas: ${count}. Errores: ${selected.length - count}.`);
    } finally { setBusy(false); }
  }

  return <section className="admin-pane-scroll catalog-updates">
    <h3>Actualizaciones</h3>
    <p>Solo se añaden fichas nuevas que confirmes. No se descargan imágenes ni se modifican fichas existentes.</p>
    <button type="button" className="btn btn-pink" disabled={busy} onClick={() => review(true)}>Actualizar</button>
    <small>Busca muñecas Bratz y Monster High en Bratz, Mattel Creations y YouLoveIt. Los anuncios de YouLoveIt pueden incluir varias muñecas. Comprueba el enlace antes de añadirlos.</small>
    <details>
    <summary>Otras fuentes e importación manual</summary>
    <label>Proveedor
      <select className="ctrl" disabled={busy} value={provider} onChange={e => { setProvider(e.target.value); reset(""); }}>
        <option value="">Elige una fuente</option>
        {Array.from(new Set([...providers, ...feeds.keys()])).map(name => <option key={name}>{name}</option>)}
      </select>
    </label>
    {provider === "YouLoveIt" && <a href="https://www.youloveit.com/dolls/" target="_blank" rel="noreferrer">Consultar novedades de YouLoveIt ↗</a>}
    {feed && <button className="btn btn-ghost" disabled={busy} onClick={() => review(feed)}>Consultar proveedor y revisar</button>}
    {provider && !feed && <small>Sin fuente automática configurada. Usa datos propios o autorizados.</small>}
    <label>Una ficha por línea, separada por | o tabulaciones. Año y enlace opcionales.
      <textarea className="ctrl" rows={4} disabled={busy || !provider} value={input} onChange={e => reset(e.target.value)}
        placeholder="Nombre | Marca | Año | Enlace HTTPS" />
    </label>
    <label>Cargar y revisar archivo TSV o TXT sin cabecera
      <input type="file" accept=".tsv,.txt" disabled={!provider || busy} onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void review(file);
      }} />
    </label>
    <button className="btn btn-ghost" disabled={busy || !provider || !input.trim()} onClick={() => review()}>Revisar novedades</button>
    </details>
    <div role="status">{busy ? "Procesando…" : message}</div>
    {!!rows.length && <>
      <strong>{pending.length} pendientes · {rows.filter(r => r.duplicate).length} posibles duplicadas · {rows.filter(r => r.reason).length} inválidas · {rows.filter(r => r.status === "Guardada").length} guardadas</strong>
      <div className="update-actions">
        <button className="btn btn-ghost btn-sm" disabled={busy || !pending.length} onClick={() =>
          setRows(rows.map(r => pending.includes(r) ? { ...r, selected: selected.length !== pending.length } : r))
        }>{selected.length === pending.length ? "Desmarcar todas" : "Seleccionar nuevas"}</button>
        <button className="btn btn-pink btn-sm" disabled={busy || !selected.length} onClick={apply}>Añadir seleccionadas ({selected.length})</button>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => reset("")}>Descartar lote</button>
      </div>
      {rows.map(row => <div key={row.id} className="admin-section-box">
        <label><input type="checkbox" disabled={busy || !pending.includes(row)} checked={row.selected}
          onChange={() => setRows(rows.map(r => r === row ? { ...r, selected: !r.selected } : r))} />
          {" "}{row.title} · {row.source} · {row.brand} {row.year || ""}</label>
        <div>{row.reason || (row.duplicate ? "Posible duplicada · omitida" : row.status || "Nueva")}
          {!row.reason && row.url && <> · <a href={row.url} target="_blank" rel="noreferrer">Ver fuente ↗</a></>}
        </div>
      </div>)}
    </>}
  </section>;
}
