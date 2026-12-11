"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Coins,
  Copy,
  CreditCard,
  Nfc,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type { LinkedRfidCard, OwnShopState, RfidCardStyle } from "@/types";
import { getNfcEnvironmentInfo, startWebNfcScan, writeWebNfcUrlTag } from "@/utils/nfc";
import {
  formatPoints,
  generateCardToken,
  maskRfidUid,
  normalizeRfidUid,
} from "@/utils/shop";
import { RfidCardVisual } from "@/components/RfidCardVisual";

interface ShopSettingsModalProps {
  open: boolean;
  shop: OwnShopState;
  holderName: string;
  onClose: () => void;
  onSaveShopConfig: (patch: Partial<OwnShopState>) => void;
  onAdjustPoints: (delta: number, note: string) => void;
}

const CARD_STYLES: { id: RfidCardStyle; label: string; color: string }[] = [
  { id: "obsidian", label: "Obsidiana", color: "#1c1917" },
  { id: "crimson", label: "Carmesí", color: "#881337" },
  { id: "champagne", label: "Champán", color: "#926823" },
  { id: "pearl", label: "Perla", color: "#e7e5e4" },
];

export const ShopSettingsModal: React.FC<ShopSettingsModalProps> = ({
  open,
  shop,
  holderName,
  onClose,
  onSaveShopConfig,
  onAdjustPoints,
}) => {
  const nfcEnv = useMemo(() => getNfcEnvironmentInfo(), []);
  const [tab, setTab] = useState<"store" | "rfid">("store");

  // Store settings draft
  const [enabled, setEnabled] = useState(shop.enabled);
  const [shopName, setShopName] = useState(shop.shopName);
  const [dailyPoints, setDailyPoints] = useState(String(shop.dailyPoints));
  const [defaultDollPrice, setDefaultDollPrice] = useState(
    String(shop.defaultDollPrice),
  );

  // Manual points adjustment
  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustDelta, setAdjustDelta] = useState("100");
  const [adjustNote, setAdjustNote] = useState("");

  // RFID card draft
  const [cardLabel, setCardLabel] = useState(
    shop.linkedCard?.label || "Tarjeta Collector",
  );
  const [cardStyle, setCardStyle] = useState<RfidCardStyle>(
    shop.linkedCard?.style || "obsidian",
  );
  const [manualUid, setManualUid] = useState(shop.linkedCard?.uid || "");
  const [requireLinkedCard, setRequireLinkedCard] = useState(
    shop.requireLinkedCard,
  );
  const [requirePhysicalRfid, setRequirePhysicalRfid] = useState(
    shop.requirePhysicalRfid,
  );
  const [acceptNonNdefTap, setAcceptNonNdefTap] = useState(
    shop.acceptNonNdefTap,
  );
  const [soundEnabled, setSoundEnabled] = useState(shop.soundEnabled);

  // Live NFC scan/write feedback
  const [nfcBusy, setNfcBusy] = useState<"scan" | "write" | null>(null);
  const [nfcStatus, setNfcStatus] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setNfcBusy(null);
      return;
    }
    setEnabled(shop.enabled);
    setShopName(shop.shopName);
    setDailyPoints(String(shop.dailyPoints));
    setDefaultDollPrice(String(shop.defaultDollPrice));
    setCardLabel(shop.linkedCard?.label || "Tarjeta Collector");
    setCardStyle(shop.linkedCard?.style || "obsidian");
    setManualUid(shop.linkedCard?.uid || "");
    setRequireLinkedCard(shop.requireLinkedCard);
    setRequirePhysicalRfid(shop.requirePhysicalRfid);
    setAcceptNonNdefTap(shop.acceptNonNdefTap);
    setSoundEnabled(shop.soundEnabled);
    setNfcStatus("");
    setShowAdjust(false);
    setCopiedUrl(false);
  }, [open, shop]);

  if (!open) return null;

  const iosToken = shop.linkedCard?.iosToken || "collector_pass";
  const iosTapUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/?rfid_tap=${iosToken}`
      : `/?rfid_tap=${iosToken}`;

  const previewCard: LinkedRfidCard = {
    uid: normalizeRfidUid(manualUid) || shop.linkedCard?.uid || "",
    label: cardLabel.trim() || "Tarjeta Collector",
    style: cardStyle,
    linkedAt: shop.linkedCard?.linkedAt || new Date().toISOString(),
    iosToken: shop.linkedCard?.iosToken || iosToken,
  };

  const handleSaveAll = () => {
    const parsedDaily = Math.max(1, Math.min(100_000, Math.round(Number(dailyPoints) || 100)));
    const parsedDefaultPrice = Math.max(
      0,
      Math.min(1_000_000, Math.round(Number(defaultDollPrice) || 300)),
    );
    const cleanUid = normalizeRfidUid(manualUid);
    const nextLinkedCard: LinkedRfidCard | null = cleanUid
      ? {
          uid: cleanUid,
          label: cardLabel.trim() || "Tarjeta Collector",
          style: cardStyle,
          linkedAt: shop.linkedCard?.linkedAt || new Date().toISOString(),
          iosToken: shop.linkedCard?.iosToken || generateCardToken(),
        }
      : shop.linkedCard
        ? {
            ...shop.linkedCard,
            label: cardLabel.trim() || "Tarjeta Collector",
            style: cardStyle,
          }
        : null;

    onSaveShopConfig({
      enabled,
      shopName: shopName.trim() || "Mi Tienda Propia",
      dailyPoints: parsedDaily,
      defaultDollPrice: parsedDefaultPrice,
      linkedCard: nextLinkedCard,
      requireLinkedCard: nextLinkedCard ? requireLinkedCard : false,
      requirePhysicalRfid,
      acceptNonNdefTap,
      soundEnabled,
    });
    onClose();
  };

  const handleScanToBind = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setNfcBusy("scan");
    setNfcStatus("Acerca ahora tu tarjeta física NFC detrás del móvil...");

    const res = await startWebNfcScan({
      signal: ctrl.signal,
      onReading: (reading) => {
        ctrl.abort();
        setNfcBusy(null);
        const uid = reading.serialNumber || generateCardToken().toUpperCase();
        setManualUid(uid);
        const newCard: LinkedRfidCard = {
          uid,
          label: cardLabel.trim() || "Tarjeta Collector",
          style: cardStyle,
          linkedAt: new Date().toISOString(),
          iosToken: shop.linkedCard?.iosToken || generateCardToken(),
        };
        onSaveShopConfig({ linkedCard: newCard });
        setNfcStatus(`✓ Tarjeta vinculada correctamente (${maskRfidUid(uid)})`);
      },
      onReadingError: () => {
        setNfcBusy(null);
        setNfcStatus(
          "Esta tarjeta no expone UID legible en Web NFC (sin formato NDEF). Puedes vincularla escribiendo su UID manual o usando una etiqueta NTAG.",
        );
      },
    });

    if (!res.ok) {
      setNfcBusy(null);
      if (res.error) setNfcStatus(res.error);
    }
  };

  const handleWriteNdefTag = async () => {
    const token = shop.linkedCard?.iosToken || generateCardToken();
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/?rfid_tap=${token}`
        : `/?rfid_tap=${token}`;

    setNfcBusy("write");
    setNfcStatus("Acerca una etiqueta NFC grabable detrás del móvil...");
    const res = await writeWebNfcUrlTag(url, cardLabel.trim() || shopName);
    setNfcBusy(null);
    if (res.ok) {
      if (!shop.linkedCard) {
        onSaveShopConfig({
          linkedCard: {
            uid: normalizeRfidUid(manualUid) || `TAG-${token.slice(0, 8).toUpperCase()}`,
            label: cardLabel.trim() || "Etiqueta Collector",
            style: cardStyle,
            linkedAt: new Date().toISOString(),
            iosToken: token,
          },
        });
      }
      setNfcStatus("✓ Etiqueta NFC grabada con éxito (compatible con Android e iPhone).");
    } else {
      setNfcStatus(res.error);
    }
  };

  return (
    <div
      className="modal-backdrop modal-top open"
      role="dialog"
      aria-modal="true"
      aria-label="Configuración de Mi Tienda Propia y Tarjeta RFID"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="account-modal-shell prefs-modal-shell">
        <div className="goal-modal-header">
          <div className="goal-modal-title-wrap">
            <span className="goal-icon-badge">
              <Store size={19} />
            </span>
            <div>
              <h2>Mi Tienda y Tarjeta RFID</h2>
              <p>
                Personaliza precios, puntos diarios y vincula tu tarjeta contactless
              </p>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar ajustes de tienda"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="upload-tabs">
          <button
            type="button"
            className={`upload-tab ${tab === "store" ? "active" : ""}`}
            onClick={() => setTab("store")}
          >
            <Coins size={14} /> Tienda y puntos
          </button>
          <button
            type="button"
            className={`upload-tab ${tab === "rfid" ? "active" : ""}`}
            onClick={() => setTab("rfid")}
          >
            <CreditCard size={14} /> Tarjeta RFID / NFC
          </button>
        </div>

        <div className="account-modal-body">
          {tab === "store" ? (
            <>
              <label className="shop-switch-row">
                <div>
                  <strong>Activar Modo Tienda Propia</strong>
                  <span>
                    Marca muñecas como Guardadas o Expuestas, ponles precio y
                    cómpralas con puntos diarios
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
              </label>

              <div className="auth-field">
                <label htmlFor="shopNameInput">Nombre de tu tienda</label>
                <input
                  id="shopNameInput"
                  type="text"
                  className="goal-name-input"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="Mi Tienda Propia"
                />
              </div>

              <div className="prefs-two-cols">
                <div className="auth-field">
                  <label htmlFor="dailyPointsInput">
                    Puntos diarios por defecto
                  </label>
                  <input
                    id="dailyPointsInput"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100000}
                    className="goal-name-input"
                    value={dailyPoints}
                    onChange={(e) => setDailyPoints(e.target.value)}
                  />
                  <div className="preset-mini-row">
                    {[50, 100, 200, 500].map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={`mini-btn ${Number(dailyPoints) === v ? "active" : ""}`}
                        onClick={() => setDailyPoints(String(v))}
                      >
                        {v} pts
                      </button>
                    ))}
                  </div>
                </div>

                <div className="auth-field">
                  <label htmlFor="defaultPriceInput">
                    Precio base por muñeca
                  </label>
                  <input
                    id="defaultPriceInput"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1000000}
                    className="goal-name-input"
                    value={defaultDollPrice}
                    onChange={(e) => setDefaultDollPrice(e.target.value)}
                  />
                  <div className="preset-mini-row">
                    {[150, 300, 500, 1000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={`mini-btn ${Number(defaultDollPrice) === v ? "active" : ""}`}
                        onClick={() => setDefaultDollPrice(String(v))}
                      >
                        {v} pts
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="shop-adjust-box">
                <div className="shop-adjust-head">
                  <div>
                    <strong>Saldo actual: {formatPoints(shop.pointsBalance)}</strong>
                    <span>
                      Racha: {shop.streakDays}{" "}
                      {shop.streakDays === 1 ? "día" : "días"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => setShowAdjust((v) => !v)}
                  >
                    <PlusCircle size={13} /> Ajustar saldo manualmente
                  </button>
                </div>

                {showAdjust && (
                  <div className="shop-adjust-form">
                    <div className="prefs-two-cols">
                      <div className="auth-field">
                        <label htmlFor="adjDelta">Puntos a sumar (o restar con -)</label>
                        <input
                          id="adjDelta"
                          type="number"
                          className="goal-name-input"
                          value={adjustDelta}
                          onChange={(e) => setAdjustDelta(e.target.value)}
                        />
                      </div>
                      <div className="auth-field">
                        <label htmlFor="adjNote">Motivo (opcional)</label>
                        <input
                          id="adjNote"
                          type="text"
                          className="goal-name-input"
                          value={adjustNote}
                          onChange={(e) => setAdjustNote(e.target.value)}
                          placeholder="Ej. Bono inicial o premio"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-cyan btn-sm"
                      onClick={() => {
                        const d = Math.round(Number(adjustDelta) || 0);
                        if (!d) return;
                        onAdjustPoints(
                          d,
                          adjustNote.trim() || "Ajuste manual de puntos",
                        );
                        setAdjustNote("");
                        setShowAdjust(false);
                      }}
                    >
                      Aplicar ajuste
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="rfid-settings-preview">
                <RfidCardVisual
                  styleVariant={cardStyle}
                  label={cardLabel}
                  linkedCard={previewCard.uid ? previewCard : null}
                  holderName={holderName}
                  pointsBalance={shop.pointsBalance}
                  shopName={shopName || shop.shopName}
                />
              </div>

              <div className="prefs-two-cols">
                <div className="auth-field">
                  <label htmlFor="rfidLabelInput">Nombre en la tarjeta</label>
                  <input
                    id="rfidLabelInput"
                    type="text"
                    className="goal-name-input"
                    value={cardLabel}
                    onChange={(e) => setCardLabel(e.target.value)}
                    placeholder="Tarjeta Collector"
                  />
                </div>
                <div className="auth-field">
                  <label>Acabado visual</label>
                  <div className="color-swatch-row">
                    {CARD_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`theme-chip-mini ${
                          cardStyle === st.id ? "active" : ""
                        }`}
                        style={{ "--swatch": st.color } as React.CSSProperties}
                        onClick={() => setCardStyle(st.id)}
                      >
                        <span className="theme-dot" />
                        <span>{st.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rfid-hw-status-box">
                <div className="rfid-hw-status-head">
                  <Nfc size={16} />
                  <div>
                    <strong>
                      {nfcEnv.webNfcSupported
                        ? "Web NFC disponible en este dispositivo"
                        : nfcEnv.isIOS
                          ? "iPhone: usa etiqueta NFC URL o tarjeta virtual"
                          : "Navegador sin Web NFC nativo"}
                    </strong>
                    <span>
                      {nfcEnv.webNfcSupported
                        ? "Puedes escanear tu tarjeta física o grabar una etiqueta NTAG."
                        : "Puedes pasar la tarjeta contactless interactiva en pantalla o usar un lector RFID USB."}
                    </span>
                  </div>
                </div>

                <div className="rfid-hw-actions">
                  {nfcEnv.webNfcSupported && (
                    <>
                      <button
                        type="button"
                        className="btn btn-pink btn-sm"
                        disabled={nfcBusy !== null}
                        onClick={() => void handleScanToBind()}
                      >
                        <Nfc size={14} />{" "}
                        {nfcBusy === "scan"
                          ? "Esperando tarjeta..."
                          : "Escanear y vincular tarjeta NFC"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={nfcBusy !== null}
                        onClick={() => void handleWriteNdefTag()}
                      >
                        <Sparkles size={14} />{" "}
                        {nfcBusy === "write"
                          ? "Acerca etiqueta..."
                          : "Grabar etiqueta NFC (URL + ID)"}
                      </button>
                    </>
                  )}
                </div>

                {nfcStatus && (
                  <div className="rfid-status-feedback">{nfcStatus}</div>
                )}
              </div>

              <div className="auth-field">
                <label htmlFor="rfidManualUid">
                  UID de tarjeta física (lector RFID USB o manual)
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    id="rfidManualUid"
                    type="text"
                    className="goal-name-input"
                    style={{ fontSize: "0.86rem" }}
                    value={manualUid}
                    onChange={(e) => setManualUid(e.target.value)}
                    placeholder="Ej. 04:A2:3C:9F (opcional)"
                  />
                  {shop.linkedCard && (
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      title="Desvincular tarjeta"
                      onClick={() => {
                        setManualUid("");
                        onSaveShopConfig({
                          linkedCard: null,
                          requireLinkedCard: false,
                        });
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div className="rfid-toggles-list">
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={requireLinkedCard}
                    disabled={!manualUid.trim() && !shop.linkedCard}
                    onChange={(e) => setRequireLinkedCard(e.target.checked)}
                  />
                  <span>
                    <ShieldCheck
                      size={13}
                      style={{ verticalAlign: "-2px", marginRight: 4 }}
                    />
                    Exigir que la tarjeta física coincida con el UID vinculado
                  </span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={acceptNonNdefTap}
                    onChange={(e) => setAcceptNonNdefTap(e.target.checked)}
                  />
                  <span>
                    Aceptar tarjetas contactless bancarias o de transporte (sin NDEF)
                  </span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={requirePhysicalRfid}
                    onChange={(e) => setRequirePhysicalRfid(e.target.checked)}
                  />
                  <span>
                    En móviles con Web NFC, ocultar la tarjeta virtual y exigir física
                  </span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    onChange={(e) => setSoundEnabled(e.target.checked)}
                  />
                  <span>
                    <Volume2
                      size={13}
                      style={{ verticalAlign: "-2px", marginRight: 4 }}
                    />
                    Pitido de datáfono y vibración al pasar la tarjeta
                  </span>
                </label>
              </div>

              <div className="rfid-ios-url-box">
                <label>Enlace para etiqueta NFC (compatible con iPhone en segundo plano)</label>
                <div className="rfid-ios-url-row">
                  <code>{iosTapUrl}</code>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(iosTapUrl);
                        setCopiedUrl(true);
                        window.setTimeout(() => setCopiedUrl(false), 1800);
                      } catch {
                        // Ignore clipboard failures
                      }
                    }}
                  >
                    {copiedUrl ? <Check size={12} /> : <Copy size={12} />}
                    {copiedUrl ? "Copiado" : "Copiar"}
                  </button>
                </div>
              </div>
            </>
          )}

          <div className="prefs-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-pink"
              onClick={handleSaveAll}
            >
              <Check size={15} /> Guardar cambios
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
