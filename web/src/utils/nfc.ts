import { normalizeRfidUid } from "./shop";

export interface WebNdefRecord {
  recordType: string;
  mediaType?: string;
  id?: string;
  data?: DataView;
  encoding?: string;
  lang?: string;
}

export interface WebNdefMessage {
  records: WebNdefRecord[];
}

export interface WebNdefReadingEvent extends Event {
  serialNumber: string;
  message: WebNdefMessage;
}

export interface WebNdefReader {
  onreading: ((event: WebNdefReadingEvent) => void) | null;
  onreadingerror: ((event: Event) => void) | null;
  scan: (options?: { signal?: AbortSignal }) => Promise<void>;
  write: (
    message:
      | string
      | {
          records: {
            recordType: string;
            data: string;
          }[];
        },
    options?: { signal?: AbortSignal },
  ) => Promise<void>;
}

interface NdefConstructor {
  new (): WebNdefReader;
}

export interface NfcEnvironmentInfo {
  webNfcSupported: boolean;
  isSecureContext: boolean;
  isIOS: boolean;
  isAndroid: boolean;
}

export interface NfcReadingResult {
  serialNumber: string;
  recordsText: string[];
  detectedUrl: string | null;
}

function getNdefConstructor(): NdefConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as { NDEFReader?: NdefConstructor };
  return typeof win.NDEFReader === "function" ? win.NDEFReader : null;
}

export function getNfcEnvironmentInfo(): NfcEnvironmentInfo {
  if (typeof window === "undefined") {
    return {
      webNfcSupported: false,
      isSecureContext: false,
      isIOS: false,
      isAndroid: false,
    };
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (typeof navigator !== "undefined" &&
      navigator.platform === "MacIntel" &&
      navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isSecure = Boolean(window.isSecureContext);
  const hasNdef = Boolean(getNdefConstructor());

  return {
    webNfcSupported: isSecure && hasNdef,
    isSecureContext: isSecure,
    isIOS,
    isAndroid,
  };
}

export async function queryNfcPermission(): Promise<
  "granted" | "prompt" | "denied" | "unknown"
> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "unknown";
  }
  try {
    const status = await navigator.permissions.query({
      name: "nfc" as PermissionName,
    });
    if (
      status.state === "granted" ||
      status.state === "prompt" ||
      status.state === "denied"
    ) {
      return status.state;
    }
    return "unknown";
  } catch {
    return "unknown";
  }
}

export function translateNfcError(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { name?: string; message?: string };
    switch (e.name) {
      case "NotAllowedError":
        return "Permiso NFC denegado o requiere pulsar el botón para activar el lector.";
      case "NotSupportedError":
        return "Este dispositivo o navegador no soporta Web NFC (usa Chrome en Android con HTTPS).";
      case "NotReadableError":
        return "El chip NFC está desactivado o ocupado. Activa NFC en los ajustes del móvil.";
      case "AbortError":
        return "";
      default:
        if (e.message) return e.message;
    }
  }
  return "No se pudo iniciar la lectura NFC.";
}

function decodeNdefRecords(message?: WebNdefMessage): {
  recordsText: string[];
  detectedUrl: string | null;
} {
  const recordsText: string[] = [];
  let detectedUrl: string | null = null;
  if (!message?.records?.length) return { recordsText, detectedUrl };

  const decoder = new TextDecoder();
  for (const record of message.records) {
    if (!record.data) continue;
    try {
      const text = decoder.decode(record.data).trim();
      if (!text) continue;
      recordsText.push(text);
      if (record.recordType === "url" && !detectedUrl) {
        detectedUrl = text;
      }
    } catch {
      // Ignore binary record decode failures
    }
  }
  return { recordsText, detectedUrl };
}

export async function startWebNfcScan(options: {
  signal: AbortSignal;
  onReading: (result: NfcReadingResult) => void;
  onReadingError: () => void;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const Ctor = getNdefConstructor();
  if (!Ctor) {
    return {
      ok: false,
      error: "Web NFC no está disponible en este navegador.",
    };
  }

  try {
    const ndef = new Ctor();
    ndef.onreading = (event: WebNdefReadingEvent) => {
      if (options.signal.aborted) return;
      const { recordsText, detectedUrl } = decodeNdefRecords(event.message);
      const rawSerial = event.serialNumber || recordsText[0] || "";
      options.onReading({
        serialNumber: normalizeRfidUid(rawSerial),
        recordsText,
        detectedUrl,
      });
    };
    ndef.onreadingerror = () => {
      if (options.signal.aborted) return;
      options.onReadingError();
    };
    await ndef.scan({ signal: options.signal });
    return { ok: true };
  } catch (err) {
    const msg = translateNfcError(err);
    return { ok: false, error: msg };
  }
}

export async function writeWebNfcUrlTag(
  url: string,
  textLabel?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const Ctor = getNdefConstructor();
  if (!Ctor) {
    return {
      ok: false,
      error: "Web NFC no está disponible en este navegador.",
    };
  }
  try {
    const ndef = new Ctor();
    const records: { recordType: string; data: string }[] = [
      { recordType: "url", data: url },
    ];
    if (textLabel?.trim()) {
      records.push({ recordType: "text", data: textLabel.trim() });
    }
    await ndef.write({ records });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: translateNfcError(err) || "No se pudo grabar la etiqueta NFC.",
    };
  }
}
