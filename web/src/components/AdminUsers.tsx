"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, RefreshCw, ShieldCheck } from "lucide-react";
import { grantAdmin, listAccounts, type AccountRow } from "@/app/actions/users";

export function AdminUsers({ onBack }: { onBack: () => void }) {
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<AccountRow | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef(0);

  async function load(next: number) {
    const token = ++request.current;
    setBusy(true);
    setError("");
    setNotice("");
    setPending(null);
    try {
      const result = await listAccounts(next);
      if (token !== request.current) return;
      if (!result.ok) {
        setAccounts([]);
        setMore(false);
        return setError(result.error);
      }
      setAccounts((previous) => {
        const rows = next === 1 ? result.accounts : [...previous, ...result.accounts];
        return [...new Map(rows.map((row) => [row.id, row])).values()];
      });
      setMore(result.more);
      setPage(next);
    } catch {
      setError("No se pudo contactar con el servidor. Vuelve a intentarlo.");
    } finally {
      if (token === request.current) setBusy(false);
    }
  }

  useEffect(() => {
    void load(1);
    return () => { request.current++; };
  }, []);

  async function confirm(account: AccountRow) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await grantAdmin(account.id);
      if (!result.ok) return setError(result.error);
      setAccounts((rows) => rows.map((row) => row.id === account.id ? { ...row, admin: true } : row));
      setNotice(`${account.email || account.id} ya tiene permisos de administrador.`);
      setPending(null);
    } catch {
      setError("No se pudo confirmar el cambio. Actualiza la lista para comprobarlo.");
    } finally {
      setBusy(false);
    }
  }

  const search = query.trim().toLowerCase();
  const visible = accounts.filter((row) =>
    [row.name, row.email, row.id].some((value) => value.toLowerCase().includes(search)),
  );

  return (
    <section className="admin-users" aria-labelledby="accounts-heading">
      <header>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ArrowLeft size={16} /> Administración
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => load(1)}>
          <RefreshCw size={15} /> Actualizar
        </button>
      </header>
      <h2 id="accounts-heading">Usuarios y permisos</h2>
      <input className="ctrl" type="search" placeholder="Buscar por nombre, correo o ID"
        aria-label="Buscar usuarios" value={query} onChange={(event) => {
          setQuery(event.target.value);
          setPending(null);
        }} disabled={busy} />
      <small role="status">{busy ? "Cargando…" : notice || `${visible.length} de ${accounts.length} cuentas cargadas`}</small>
      {error && <p role="alert">{error}</p>}
      <ul>
        {visible.map((row) => (
          <li key={row.id}>
            <div>
              <strong>{row.name || row.email || "Sin nombre"}{row.self && " · Tú"}</strong>
              <small>{row.email && row.name ? row.email : row.id}</small>
            </div>
            {row.admin ? (
              <span className="account-role"><ShieldCheck size={16} /> Administrador</span>
            ) : pending?.id === row.id ? (
              <div className="account-confirm">
                <p>¿Dar permisos de administrador a <strong>{row.email || row.id}</strong>? Podrá modificar el catálogo y dar permisos a otras cuentas.</p>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setPending(null)}>Cancelar</button>
                <button type="button" className="btn btn-pink btn-sm" disabled={busy} onClick={() => confirm(row)}>Confirmar</button>
              </div>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                onClick={() => { setNotice(""); setError(""); setPending(row); }}>Hacer administrador</button>
            )}
          </li>
        ))}
      </ul>
      {more && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => load(page + 1)}>Cargar más cuentas</button>}
    </section>
  );
}
