"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Keyboard,
  Link2,
  Nfc,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wifi,
  X,
} from "lucide-react";
import type {
  OwnShopState,
  RfidPaymentMethod,
  ShopPurchaseItem,
  ShopTransaction,
} from "@/types";
import {
  getNfcEnvironmentInfo,
  queryNfcPermission,
  startWebNfcScan,
} from "@/utils/nfc";
import {
  playPosApproveSound,
  playPosDetectSound,
  playPosErrorSound,
  triggerPosHaptic,
} from "@/utils/posAudio";
import {
  clearPendingRfidCheckout,
  formatPoints,
  getPaymentMethodLabel,
  maskRfidUid,
  normalizeRfidUid,
  savePendingRfidCheckout,
} from "@/utils/shop";
import { RfidCardVisual } from "@/components/RfidCardVisual";

interface RfidCheckoutModalProps {
  open: boolean;
  items: ShopPurchaseItem[];
  shop: OwnShopState;
  holderName: string;
  autoApproveReceipt?: ShopTransaction | null;
  onClose: () => void;
  onApprovePurchase: (
    items: ShopPurchaseItem[],
    payment: {
      method: RfidPaymentMethod;
      cardUid?: string;
      cardLabel?: string;
    },
  ) => ShopTransaction | null;
  onQuickLinkCard: (uid: string) => void;
  onOpenDoll: (dollId: string) => void;
}

type TerminalPhase =
  | "waiting"
  | "scanning"
  | "verifying"
  | "error"
  | "approved";

export const RfidCheckoutModal: React.FC<RfidCheckoutModalProps> = ({
  open,
  items,
  shop,
  holderName,
  autoApproveReceipt = null,
  onClose,
  onApprovePurchase,
  onQuickLinkCard,
  onOpenDoll,
}) => {
  const nfcEnv = useMemo(() => getNfcEnvironmentInfo(), []);
  const totalPrice = useMemo(
    () => items.reduce((sum, it) => sum + it.price, 0),
    [items],
  );
  const insufficientFunds = shop.pointsBalance < totalPrice;

  const [phase, setPhase] = useState<TerminalPhase>("waiting");
  const [statusMessage, setStatusMessage] = useState<string>(
    "Acerca tu tarjeta RFID / NFC al móvil para aprobar el cobro",
  );
  const [nfcActive, setNfcActive] = useState(false);
  const [nfcNeedsGesture, setNfcNeedsGesture] = useState(false);
  const [usbModeOpen, setUsbModeOpen] = useState(false);
  const [usbUidInput, setUsbUidInput] = useState("");
  const [receipt, setReceipt] = useState<ShopTransaction | null>(null);
  const [linkedInReceipt, setLinkedInReceipt] = useState(false);

  // Virtual contactless card hold & swipe-up state
  const [holdProgress, setHoldProgress] = useState(0);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDraggingCard, setIsDraggingCard] = useState(false);

  const scanAbortRef = useRef<AbortController | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const pointerStartYRef = useRef<number>(0);
  const completedRef = useRef(false);
  const usbInputRef = useRef<HTMLInputElement | null>(null);

  const stopNfcScan = useCallback(() => {
    if (scanAbortRef.current) {
      scanAbortRef.current.abort();
      scanAbortRef.current = null;
    }
    setNfcActive(false);
  }, []);

  const stopHoldAnimation = useCallback(() => {
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setHoldProgress(0);
    setDragOffsetY(0);
    setIsDraggingCard(false);
  }, []);

  const finalizePurchase = useCallback(
    (payment: {
      method: RfidPaymentMethod;
      cardUid?: string;
      cardLabel?: string;
    }) => {
      if (completedRef.current) return;
      if (insufficientFunds) {
        playPosErrorSound(shop.soundEnabled);
        triggerPosHaptic("error", shop.soundEnabled);
        setPhase("error");
        setStatusMessage(
          `Saldo insuficiente (${formatPoints(shop.pointsBalance)} disponibles).`,
        );
        return;
      }

      setPhase("verifying");
      setStatusMessage("Autorizando operación contactless...");
      stopNfcScan();
      stopHoldAnimation();

      const tx = onApprovePurchase(items, payment);
      if (!tx) {
        playPosErrorSound(shop.soundEnabled);
        triggerPosHaptic("error", shop.soundEnabled);
        setPhase("error");
        setStatusMessage("No se pudo completar el cobro. Revisa tu saldo o artículos.");
        return;
      }

      completedRef.current = true;
      clearPendingRfidCheckout();
      playPosApproveSound(shop.soundEnabled);
      triggerPosHaptic("approve", shop.soundEnabled);
      setReceipt(tx);
      setPhase("approved");
      setStatusMessage("¡Pago aprobado! Muñeca lista para exponer");
    },
    [
      insufficientFunds,
      items,
      onApprovePurchase,
      shop.pointsBalance,
      shop.soundEnabled,
      stopHoldAnimation,
      stopNfcScan,
    ],
  );

  const handlePhysicalTap = useCallback(
    (
      rawUid: string,
      method: RfidPaymentMethod,
      detectedRecordsText: string[] = [],
      detectedUrl: string | null = null,
    ) => {
      if (completedRef.current) return;
      const uid = normalizeRfidUid(rawUid);
      playPosDetectSound(shop.soundEnabled);
      triggerPosHaptic("detect", shop.soundEnabled);

      if (shop.requireLinkedCard && shop.linkedCard) {
        const expectedUid = normalizeRfidUid(shop.linkedCard.uid);
        const tokenMatch =
          Boolean(detectedUrl && detectedUrl.includes(shop.linkedCard.iosToken)) ||
          detectedRecordsText.some((t) => t.includes(shop.linkedCard!.iosToken));
        const uidMatch = Boolean(uid && uid === expectedUid);

        if (!uidMatch && !tokenMatch) {
          playPosErrorSound(shop.soundEnabled);
          triggerPosHaptic("error", shop.soundEnabled);
          setPhase("error");
          setStatusMessage(
            uid
              ? `Tarjeta ${maskRfidUid(uid)} no coincide con tu tarjeta vinculada (${maskRfidUid(expectedUid)}).`
              : "No se pudo leer el identificador de tu tarjeta vinculada. Prueba de nuevo.",
          );
          return;
        }
      }

      finalizePurchase({
        method,
        cardUid: uid || shop.linkedCard?.uid,
        cardLabel:
          shop.linkedCard?.label ||
          (method === "usb_rfid"
            ? "Tarjeta RFID USB"
            : "Tarjeta Contactless"),
      });
    },
    [finalizePurchase, shop.linkedCard, shop.requireLinkedCard, shop.soundEnabled],
  );

  const beginNfcScan = useCallback(async () => {
    if (!nfcEnv.webNfcSupported || completedRef.current || insufficientFunds) {
      return;
    }
    stopNfcScan();
    const controller = new AbortController();
    scanAbortRef.current = controller;
    setNfcNeedsGesture(false);
    setPhase("scanning");
    setStatusMessage("Lector NFC activo · Pega tu tarjeta por detrás del móvil");

    const res = await startWebNfcScan({
      signal: controller.signal,
      onReading: (reading) => {
        handlePhysicalTap(
          reading.serialNumber,
          "nfc_uid",
          reading.recordsText,
          reading.detectedUrl,
        );
      },
      onReadingError: () => {
        if (!shop.requireLinkedCard && shop.acceptNonNdefTap) {
          handlePhysicalTap("", "nfc_generic");
        } else {
          playPosErrorSound(shop.soundEnabled);
          triggerPosHaptic("error", shop.soundEnabled);
          setPhase("error");
          setStatusMessage(
            shop.requireLinkedCard
              ? "Esta tarjeta física no permite leer su UID en Web NFC (sin formato NDEF). Desactiva 'Solo tarjeta vinculada' o usa una etiqueta NDEF."
              : "Error al leer la tarjeta NFC. Mantenla quieta 1 segundo detrás del teléfono.",
          );
        }
      },
    });

    if (controller.signal.aborted) return;

    if (res.ok) {
      setNfcActive(true);
    } else {
      setNfcActive(false);
      setNfcNeedsGesture(true);
      setPhase("waiting");
      if (res.error) {
        setStatusMessage(res.error);
      }
    }
  }, [
    handlePhysicalTap,
    insufficientFunds,
    nfcEnv.webNfcSupported,
    shop.acceptNonNdefTap,
    shop.requireLinkedCard,
    shop.soundEnabled,
    stopNfcScan,
  ]);

  useEffect(() => {
    if (!open) {
      stopNfcScan();
      stopHoldAnimation();
      return;
    }

    if (autoApproveReceipt) {
      completedRef.current = true;
      setReceipt(autoApproveReceipt);
      setPhase("approved");
      setStatusMessage("¡Cobro con etiqueta NFC aprobado!");
      setLinkedInReceipt(false);
      clearPendingRfidCheckout();
      return;
    }

    completedRef.current = false;
    setReceipt(null);
    setLinkedInReceipt(false);
    setUsbModeOpen(false);
    setUsbUidInput("");

    if (insufficientFunds) {
      setPhase("error");
      setStatusMessage(
        `Te faltan ${formatPoints(totalPrice - shop.pointsBalance)} para completar este pago.`,
      );
      return;
    }

    setPhase("waiting");
    setStatusMessage(
      nfcEnv.webNfcSupported
        ? "Preparando lector NFC del móvil..."
        : "Desliza o mantén pulsada tu tarjeta para pasarla por el datáfono",
    );

    savePendingRfidCheckout(
      items.map((it) => it.dollId),
      totalPrice,
    );

    if (nfcEnv.webNfcSupported) {
      void queryNfcPermission().then((perm) => {
        if (completedRef.current) return;
        if (perm === "granted") {
          void beginNfcScan();
        } else {
          setNfcNeedsGesture(true);
          setStatusMessage(
            "Pulsa «Activar NFC» y acerca tu tarjeta física al lector del móvil",
          );
        }
      });
    }

    return () => {
      stopNfcScan();
      stopHoldAnimation();
    };
  }, [
    open,
    autoApproveReceipt,
    insufficientFunds,
    totalPrice,
    shop.pointsBalance,
    nfcEnv.webNfcSupported,
    items,
    beginNfcScan,
    stopNfcScan,
    stopHoldAnimation,
  ]);

  useEffect(() => {
    if (usbModeOpen) {
      window.setTimeout(() => usbInputRef.current?.focus(), 60);
    }
  }, [usbModeOpen]);

  if (!open) return null;

  const canUseVirtualCard =
    !insufficientFunds && (!nfcEnv.webNfcSupported || !shop.requirePhysicalRfid);

  const startHold = (clientY: number, pointerTarget: HTMLElement, pointerId: number) => {
    if (!canUseVirtualCard || completedRef.current) return;
    try {
      pointerTarget.setPointerCapture(pointerId);
    } catch {
      // Ignore capture issues
    }
    stopHoldAnimation();
    setIsDraggingCard(true);
    pointerStartYRef.current = clientY;
    holdStartRef.current = performance.now();
    playPosDetectSound(shop.soundEnabled);
    triggerPosHaptic("detect", shop.soundEnabled);
    setPhase("verifying");
    setStatusMessage("Mantén sobre el lector o desliza arriba...");

    const tick = (now: number) => {
      if (completedRef.current) return;
      const elapsed = now - holdStartRef.current;
      const progress = Math.min(1, elapsed / 850);
      setHoldProgress(progress);
      if (progress >= 1) {
        finalizePurchase({
          method: "virtual_card",
          cardUid: shop.linkedCard?.uid,
          cardLabel: shop.linkedCard?.label || "Collector Pass Contactless",
        });
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(tick);
    };
    holdRafRef.current = window.requestAnimationFrame(tick);
  };

  const moveCard = (clientY: number) => {
    if (!isDraggingCard || completedRef.current) return;
    const dy = clientY - pointerStartYRef.current;
    setDragOffsetY(dy);
    if (dy <= -58) {
      finalizePurchase({
        method: "virtual_card",
        cardUid: shop.linkedCard?.uid,
        cardLabel: shop.linkedCard?.label || "Collector Pass Contactless",
      });
    }
  };

  const cancelHold = () => {
    if (completedRef.current) return;
    stopHoldAnimation();
    if (!insufficientFunds) {
      setPhase(nfcActive ? "scanning" : "waiting");
      setStatusMessage(
        nfcActive
          ? "Lector NFC activo · Acerca tu tarjeta por detrás"
          : "Mantén pulsada o desliza hacia arriba tu tarjeta para pagar",
      );
    }
  };

  const handleUsbSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRfidUid(usbUidInput);
    if (!cleaned) return;
    handlePhysicalTap(cleaned, "usb_rfid");
    setUsbUidInput("");
  };

  const handleClose = () => {
    stopNfcScan();
    stopHoldAnimation();
    clearPendingRfidCheckout();
    onClose();
  };

  const remainingBalance = Math.max(0, shop.pointsBalance - totalPrice);
  const firstDoll = items[0];

  return (
    <div
      className="modal-backdrop modal-top open"
      role="dialog"
      aria-modal="true"
      aria-label="Datáfono RFID de Mi Tienda"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="rfid-terminal-shell">
        <div className="rfid-terminal-topbar">
          <div className="rfid-terminal-brand">
            <span className={`rfid-status-led led-${phase}`} />
            <div>
              <strong>{shop.shopName} · TPV Contactless</strong>
              <span>
                {phase === "approved"
                  ? "Operación finalizada"
                  : "Terminal RFID / NFC"}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="close-modal"
            aria-label="Cerrar datáfono"
            onClick={handleClose}
          >
            <X size={17} />
          </button>
        </div>

        <div className="rfid-terminal-body">
          {phase === "approved" && receipt ? (
            <div className="rfid-receipt-paper">
              <div className="rfid-receipt-check">
                <CheckCircle2 size={32} />
              </div>
              <h3>¡Compra aprobada!</h3>
              <p className="rfid-receipt-sub">
                Tus muñecas han salido del almacén directo a tu vitrina expuesta.
              </p>

              <div className="rfid-receipt-meta">
                <div>
                  <span>Total cobrado</span>
                  <strong>{formatPoints(Math.abs(receipt.amount))}</strong>
                </div>
                <div>
                  <span>Saldo restante</span>
                  <strong>{formatPoints(receipt.balanceAfter)}</strong>
                </div>
                <div>
                  <span>Método</span>
                  <strong>{getPaymentMethodLabel(receipt.paymentMethod)}</strong>
                </div>
                {receipt.cardUid && (
                  <div>
                    <span>Tarjeta</span>
                    <strong>{maskRfidUid(receipt.cardUid)}</strong>
                  </div>
                )}
              </div>

              {receipt.items && receipt.items.length > 0 && (
                <div className="rfid-receipt-items">
                  {receipt.items.map((it) => (
                    <div key={it.dollId} className="rfid-receipt-item-row">
                      {it.cover && (
                        <img
                          src={it.cover}
                          alt=""
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong>{it.title}</strong>
                        <span>Guardada → Expuesta ✨</span>
                      </div>
                      <span className="rfid-receipt-item-price">
                        {formatPoints(it.price)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {receipt.cardUid &&
                !shop.linkedCard &&
                receipt.paymentMethod !== "virtual_card" &&
                !linkedInReceipt && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: "100%", justifyContent: "center" }}
                    onClick={() => {
                      onQuickLinkCard(receipt.cardUid!);
                      setLinkedInReceipt(true);
                    }}
                  >
                    <Link2 size={14} /> Vincular esta tarjeta ({maskRfidUid(receipt.cardUid)}) como oficial
                  </button>
                )}

              {linkedInReceipt && (
                <div className="rfid-linked-banner">
                  <ShieldCheck size={14} /> Tarjeta vinculada como tarjeta oficial de tu tienda
                </div>
              )}

              <div className="rfid-receipt-actions">
                {receipt.items?.length === 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      const targetId = receipt.items![0].dollId;
                      handleClose();
                      onOpenDoll(targetId);
                    }}
                  >
                    Ver ficha de muñeca
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-pink"
                  onClick={handleClose}
                >
                  <Sparkles size={15} /> Seguir en Mi Tienda
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* DIGITAL POS SCREEN */}
              <div className={`rfid-terminal-screen phase-${phase}`}>
                <div className="rfid-screen-header">
                  <span className="rfid-screen-badge">
                    <Receipt size={12} />{" "}
                    {items.length === 1
                      ? "1 muñeca"
                      : `${items.length} muñecas`}
                  </span>
                  <span className="rfid-screen-balance">
                    Saldo: {formatPoints(shop.pointsBalance)}
                  </span>
                </div>

                <div className="rfid-screen-amount">
                  {formatPoints(totalPrice)}
                </div>

                {!insufficientFunds && (
                  <div className="rfid-screen-after">
                    Tras la compra te quedarán{" "}
                    <strong>{formatPoints(remainingBalance)}</strong>
                  </div>
                )}

                <div className="rfid-screen-items-strip">
                  {items.slice(0, 4).map((it) => (
                    <div key={it.dollId} className="rfid-mini-item" title={it.title}>
                      {it.cover && (
                        <img
                          src={it.cover}
                          alt=""
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <span>{it.title}</span>
                    </div>
                  ))}
                  {items.length > 4 && (
                    <span className="rfid-mini-more">
                      +{items.length - 4} más
                    </span>
                  )}
                </div>

                <div className="rfid-reader-pad">
                  <div className={`rfid-waves ${phase === "scanning" || phase === "verifying" ? "is-pulsing" : ""}`}>
                    <span />
                    <span />
                    <span />
                    <Wifi size={26} style={{ transform: "rotate(90deg)" }} />
                  </div>
                  <p className="rfid-screen-status">
                    {phase === "error" && (
                      <AlertCircle
                        size={15}
                        style={{ verticalAlign: "-3px", marginRight: 5 }}
                      />
                    )}
                    {statusMessage}
                  </p>
                </div>
              </div>

              {/* HARDWARE NFC CONTROLS */}
              {nfcEnv.webNfcSupported && !insufficientFunds && (
                <div className="rfid-hw-bar">
                  {nfcNeedsGesture || phase === "error" ? (
                    <button
                      type="button"
                      className="btn btn-pink"
                      style={{ width: "100%", justifyContent: "center" }}
                      onClick={() => void beginNfcScan()}
                    >
                      <Nfc size={16} />{" "}
                      {phase === "error"
                        ? "Reintentar lectura NFC"
                        : "Activar lector NFC y acercar tarjeta"}
                    </button>
                  ) : (
                    <div className="rfid-nfc-listening-pill">
                      <Nfc size={15} />
                      <span>
                        Escuchando NFC en segundo plano · Acerca tu tarjeta al móvil
                      </span>
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => void beginNfcScan()}
                        title="Reiniciar lectura"
                      >
                        <RefreshCw size={12} />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* INTERACTIVE CONTACTLESS VIRTUAL CARD */}
              {canUseVirtualCard ? (
                <div className="rfid-virtual-zone">
                  <div className="rfid-virtual-head">
                    <span>
                      <CreditCard size={13} /> Pasar tarjeta contactless
                    </span>
                    <small>
                      Mantén pulsada 1 seg o desliza arriba hacia el datáfono
                    </small>
                  </div>
                  <RfidCardVisual
                    linkedCard={shop.linkedCard}
                    holderName={holderName}
                    pointsBalance={shop.pointsBalance}
                    shopName={shop.shopName}
                    interactive
                    holdingProgress={holdProgress}
                    lifted={isDraggingCard}
                    dragOffsetY={dragOffsetY}
                    hintText={
                      isDraggingCard
                        ? "Acercando al lector..."
                        : "Mantén pulsada o desliza hacia arriba ↑"
                    }
                    onPointerDown={(e) =>
                      startHold(e.clientY, e.currentTarget, e.pointerId)
                    }
                    onPointerMove={(e) => moveCard(e.clientY)}
                    onPointerUp={cancelHold}
                    onPointerCancel={cancelHold}
                  />
                  {!nfcEnv.webNfcSupported && (
                    <p className="rfid-env-note">
                      {nfcEnv.isIOS
                        ? "En iPhone puedes pasar la tarjeta virtual arriba o acercar una etiqueta NFC grabada con tu enlace de tienda desde Ajustes."
                        : "Lectura física Web NFC disponible en Chrome para Android (HTTPS). Aquí puedes usar tu tarjeta contactless interactiva o un lector RFID USB."}
                    </p>
                  )}
                </div>
              ) : (
                !insufficientFunds && (
                  <div className="rfid-lock-note">
                    <ShieldCheck size={15} />
                    <span>
                      Modo estricto activado: solo se permite aprobar pasando una
                      tarjeta física NFC o un lector RFID USB.
                    </span>
                  </div>
                )
              )}

              {/* USB RFID / KEYBOARD WEDGE READER */}
              {!insufficientFunds && (
                <div className="rfid-usb-box">
                  {!usbModeOpen ? (
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => setUsbModeOpen(true)}
                    >
                      <Keyboard size={13} /> Usar lector RFID USB / introducir UID
                    </button>
                  ) : (
                    <form onSubmit={handleUsbSubmit} className="rfid-usb-form">
                      <input
                        ref={usbInputRef}
                        type="text"
                        className="goal-name-input"
                        style={{ fontSize: "0.84rem", padding: "6px 10px" }}
                        value={usbUidInput}
                        onChange={(e) => setUsbUidInput(e.target.value)}
                        placeholder="Pasa la tarjeta por el lector USB o escribe el UID..."
                      />
                      <button type="submit" className="btn btn-cyan btn-sm">
                        Cobrar
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => setUsbModeOpen(false)}
                      >
                        Ocultar
                      </button>
                    </form>
                  )}
                </div>
              )}

              {insufficientFunds && firstDoll && (
                <div className="rfid-insufficient-foot">
                  <span>
                    Cobra tus puntos diarios en Mi Tienda para desbloquear{" "}
                    <strong>{firstDoll.title}</strong>.
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
