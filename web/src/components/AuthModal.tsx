"use client";

import React, { useState } from "react";
import { Cloud, Lock, Mail, Sparkles, User, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

interface AuthModalProps {
  open: boolean;
  supabaseConfigured: boolean;
  onClose: () => void;
  onAuthSuccess: (message: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  supabaseConfigured,
  onClose,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setErrorMsg(
        "Faltan las variables NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY en .env.local.",
      );
      return;
    }

    setBusy(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        onAuthSuccess("Sesión iniciada · Sincronizando tu colección ☁️");
        onClose();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              display_name: displayName.trim() || email.split("@")[0],
            },
          },
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.session) {
          onAuthSuccess("¡Cuenta creada! Tu colección ya se guarda en la nube ✦");
          onClose();
        } else {
          setInfoMsg(
            "Cuenta creada. Revisa tu correo para confirmar el registro y luego inicia sesión.",
          );
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg("");
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) setErrorMsg(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Cuenta y sincronización"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="account-modal-shell">
        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <Cloud size={19} />
            </span>
            <div>
              <h2>{mode === "login" ? "Iniciar sesión" : "Crear cuenta gratis"}</h2>
              <p>
                Guarda tu colección, objetivos, notas, fotos y preferencias en
                la nube con Supabase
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

        <div className="account-modal-body">
          {!supabaseConfigured && (
            <div className="setup-callout">
              <strong>Supabase aún no configurado en este entorno</strong>
              <p>
                Para entorno local ejecuta <code>npm run supabase:start</code> y{" "}
                <code>npm run supabase:env</code> dentro de <code>web/</code>, o
                copia <code>web/.env.example</code> a <code>web/.env.local</code>{" "}
                con tu proyecto en la nube y aplica{" "}
                <code>web/supabase/schema.sql</code>. Mientras tanto puedes
                usar la app en modo local.
              </p>
            </div>
          )}

          <div className="segmented" style={{ width: "100%" }}>
            <button
              type="button"
              style={{ flex: 1 }}
              className={mode === "login" ? "active" : ""}
              onClick={() => {
                setMode("login");
                setErrorMsg("");
                setInfoMsg("");
              }}
            >
              Ya tengo cuenta
            </button>
            <button
              type="button"
              style={{ flex: 1 }}
              className={mode === "signup" ? "active" : ""}
              onClick={() => {
                setMode("signup");
                setErrorMsg("");
                setInfoMsg("");
              }}
            >
              Registrarme
            </button>
          </div>

          <form className="auth-form" onSubmit={(e) => void handleSubmit(e)}>
            {mode === "signup" && (
              <div className="auth-field">
                <label htmlFor="authDisplayName">Nombre o apodo</label>
                <div className="auth-input-wrap">
                  <User size={15} />
                  <input
                    id="authDisplayName"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ej. Kore, MiColeccion..."
                    autoComplete="nickname"
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="authEmail">Correo electrónico</label>
              <div className="auth-input-wrap">
                <Mail size={15} />
                <input
                  id="authEmail"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@email.com"
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="authPassword">Contraseña</label>
              <div className="auth-input-wrap">
                <Lock size={15} />
                <input
                  id="authPassword"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                />
              </div>
            </div>

            {errorMsg && <div className="auth-alert error">{errorMsg}</div>}
            {infoMsg && <div className="auth-alert info">{infoMsg}</div>}

            <button
              type="submit"
              className="btn btn-pink"
              style={{ width: "100%", justifyContent: "center" }}
              disabled={busy || !supabaseConfigured}
            >
              <Sparkles size={15} />
              {busy
                ? "Conectando..."
                : mode === "login"
                  ? "Entrar en mi colección"
                  : "Crear cuenta"}
            </button>
          </form>

          {supabaseConfigured && (
            <>
              <div className="auth-divider">
                <span>o continúa con</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ width: "100%", justifyContent: "center" }}
                disabled={busy}
                onClick={() => void handleGoogleLogin()}
              >
                Continuar con Google (si está activado en Supabase)
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
