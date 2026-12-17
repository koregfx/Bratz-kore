"use client";

import React, { useState } from "react";
import { Cloud, Lock, Mail, Sparkles, User, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

interface AuthModalProps {
  initialError?: string;
  open: boolean;
  supabaseConfigured: boolean;
  onClose: () => void;
  onAuthSuccess: (message: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  initialError = "",
  open,
  supabaseConfigured,
  onClose,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [pending, setPending] = useState<"email" | "google" | null>(null);
  const busy = pending !== null;
  const [errorMsg, setErrorMsg] = useState(initialError);
  const [infoMsg, setInfoMsg] = useState("");

  React.useEffect(() => {
    const reset = () => setPending(null);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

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

    setPending("email");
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
      setPending(null);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg("");
    const supabase = getSupabaseBrowserClient();
    setInfoMsg("");
    if (!supabase) return setErrorMsg("El acceso con Google no está disponible.");
    setPending("google");
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) throw error;
    } catch {
      setPending(null);
      setErrorMsg("No se pudo abrir Google. Comprueba tu conexión e inténtalo de nuevo.");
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

            {errorMsg && <div role="alert" className="auth-alert error">{errorMsg}</div>}
            {infoMsg && <div className="auth-alert info">{infoMsg}</div>}

            <button
              type="submit"
              className="btn btn-pink"
              style={{ width: "100%", justifyContent: "center" }}
              disabled={busy || !supabaseConfigured}
            >
              <Sparkles size={15} />
              {pending === "email"
                ? "Conectando..."
                : mode === "login"
                  ? "Entrar en mi colección"
                  : "Crear cuenta"}
            </button>
          </form>

          {supabaseConfigured && (
            <>
              <div className="auth-divider">
                <span>o</span>
              </div>
              <button
                type="button"
                className="google-login"
                aria-busy={pending === "google"}
                disabled={busy}
                onClick={() => void handleGoogleLogin()}
              >
                <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
                  <path fill="#4285F4" d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.715v2.258h2.909c1.702-1.567 2.683-3.875 2.683-6.613Z" />
                  <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.957-2.182l-2.909-2.258c-.806.54-1.836.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A9 9 0 0 0 9 18Z" />
                  <path fill="#FBBC05" d="M3.964 10.709A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.709V4.959H.957a9.01 9.01 0 0 0 0 8.082Z" />
                  <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.346l2.582-2.58C13.463.892 11.426 0 9 0A9 9 0 0 0 .957 4.959l3.007 2.332C4.672 5.164 6.656 3.58 9 3.58Z" />
                </svg>
                {pending === "google" ? "Abriendo Google…" : "Continuar con Google"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
