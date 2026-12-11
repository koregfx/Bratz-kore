import { NextResponse } from "next/server";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  checkRateLimit,
  getRequestClientIp,
  isSameOriginRequest,
  safeFetchWithRedirects,
} from "@/lib/imageSearch/netSafety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function detectRasterMimeFromMagic(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38
  ) {
    return "image/gif";
  }
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

async function handleImageFetch(
  request: Request,
  rawUrl: string,
  referer?: string,
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Solicitud de origen no permitido." },
      { status: 403 },
    );
  }

  const ip = getRequestClientIp(request);
  const rate = checkRateLimit(`fetch:${ip}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Demasiadas descargas seguidas. Espera unos segundos." },
      { status: 429 },
    );
  }

  if (!rawUrl || rawUrl.length > 2000) {
    return NextResponse.json(
      { error: "URL de imagen inválida." },
      { status: 400 },
    );
  }

  try {
    const res = await safeFetchWithRedirects(rawUrl, {
      timeoutMs: 10000,
      maxBytes: 10 * 1024 * 1024,
      maxRedirects: 3,
      referer: referer || undefined,
      accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
    });

    let safeMime = ALLOWED_IMAGE_MIME_TYPES.has(res.contentType)
      ? res.contentType
      : null;

    if (!safeMime && res.contentType === "application/octet-stream") {
      safeMime = detectRasterMimeFromMagic(res.buffer);
    }

    if (!safeMime) {
      return NextResponse.json(
        {
          error: `El recurso remoto no devolvió una imagen raster válida (${res.contentType || "sin Content-Type"}).`,
        },
        { status: 415 },
      );
    }

    return new Response(new Uint8Array(res.buffer), {
      status: 200,
      headers: {
        "Content-Type": safeMime,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo descargar la imagen remota.",
      },
      { status: 422 },
    );
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawUrl = (url.searchParams.get("url") || "").trim();
  const referer = (url.searchParams.get("referer") || "").trim();
  return handleImageFetch(request, rawUrl, referer || undefined);
}

export async function POST(request: Request) {
  let body: { url?: unknown; referer?: unknown };
  try {
    body = (await request.json()) as { url?: unknown; referer?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Cuerpo JSON inválido." },
      { status: 400 },
    );
  }

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  const referer = typeof body.referer === "string" ? body.referer.trim() : "";
  return handleImageFetch(request, rawUrl, referer || undefined);
}
