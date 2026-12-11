import { WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <main className="offline-page">
      <style>{`
        .offline-page {
          box-sizing: border-box;
          position: fixed;
          inset: 0;
          display: grid;
          place-items: center;
          overflow: auto;
          padding: max(24px, env(safe-area-inset-top))
            max(24px, env(safe-area-inset-right))
            max(24px, env(safe-area-inset-bottom))
            max(24px, env(safe-area-inset-left));
          background: #f6f3ee;
          color: #242128;
          font: 1rem/1.5 system-ui, sans-serif;
        }
        .offline-page section {
          box-sizing: border-box;
          width: min(100%, 400px);
          padding: 28px 20px;
          border: 1px solid #ded5ce;
          border-radius: 20px;
          background: #fffaf7;
          text-align: center;
        }
        .offline-page svg { color: #a51457; }
        .offline-page h1 { margin: 8px 0; font-size: 1.5rem; }
        .offline-page p { margin: 0; }
        .offline-page a {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          margin-top: 20px;
          padding: 0 16px;
          border-radius: 999px;
          background: #a51457;
          color: white;
          font-weight: 700;
          text-decoration: none;
        }
      `}</style>
      <section>
        <WifiOff size={28} aria-hidden="true" />
        <h1>Sin conexión</h1>
        <p>Vuelve a conectarte a internet para abrir Collector Archive.</p>
        <a href="/">Volver al archivo</a>
      </section>
    </main>
  );
}
