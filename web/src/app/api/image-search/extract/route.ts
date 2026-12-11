import { NextResponse } from "next/server";
import type { ImageSearchResult } from "@/types";
import { classifyImageDomain } from "@/utils/imageSearch";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  checkRateLimit,
  extractImagesFromHtml,
  getRequestClientIp,
  isSameOriginRequest,
  safeFetchWithRedirects,
} from "@/lib/imageSearch/netSafety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Solicitud de origen no permitido." },
      { status: 403 },
    );
  }

  const ip = getRequestClientIp(request);
  const rate = checkRateLimit(`extract:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Demasiadas extracciones seguidas. Espera unos segundos." },
      { status: 429 },
    );
  }

  let body: { url?: unknown };
  try {
    body = (await request.json()) as { url?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Cuerpo JSON inválido." },
      { status: 400 },
    );
  }

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  if (!rawUrl || rawUrl.length > 2000) {
    return NextResponse.json(
      { error: "Introduce una URL válida (http o https)." },
      { status: 400 },
    );
  }

  try {
    const res = await safeFetchWithRedirects(rawUrl, {
      timeoutMs: 8000,
      maxBytes: 2 * 1024 * 1024,
      maxRedirects: 3,
      accept:
        "text/html,application/xhtml+xml,image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8",
    });

    if (ALLOWED_IMAGE_MIME_TYPES.has(res.contentType)) {
      const domainInfo = classifyImageDomain(res.url);
      const item: ImageSearchResult = {
        id: `extract-direct-${Date.now()}`,
        imageUrl: res.url,
        thumbUrl: res.url,
        title: "Imagen directa desde URL",
        sourceName: domainInfo.isSocial
          ? `${domainInfo.socialLabel} (URL)`
          : "URL directa",
        sourceId: "url_extract",
        platformCategory: domainInfo.isSocial ? "social" : "direct",
        pageUrl: res.url,
        domain: domainInfo.domain || undefined,
      };
      return NextResponse.json({
        ok: true,
        mode: "direct_image",
        pageTitle: "",
        results: [item],
      });
    }

    if (
      res.contentType.includes("text/html") ||
      res.contentType.includes("application/xhtml+xml") ||
      res.contentType === ""
    ) {
      const html = res.buffer.toString("utf-8");
      const extracted = extractImagesFromHtml(html, res.url);
      const results: ImageSearchResult[] = extracted.images.map((img, idx) => {
        const domainInfo = classifyImageDomain(res.url);
        return {
          id: `extract-html-${Date.now()}-${idx}`,
          imageUrl: img.url,
          thumbUrl: img.url,
          title: img.alt || extracted.pageTitle || "Imagen extraída",
          sourceName: domainInfo.isSocial
            ? `${domainInfo.socialLabel} (${img.source})`
            : img.source,
          sourceId: "url_extract",
          platformCategory: domainInfo.isSocial ? "social" : "direct",
          pageUrl: res.url,
          domain: domainInfo.domain || undefined,
        };
      });

      if (results.length === 0) {
        return NextResponse.json(
          {
            error:
              "La página no expuso imágenes accesibles (muchas redes bloquean extracción automática; copia la imagen y pégala aquí con Ctrl+V).",
          },
          { status: 422 },
        );
      }

      return NextResponse.json({
        ok: true,
        mode: "html_page",
        pageTitle: extracted.pageTitle,
        results,
      });
    }

    return NextResponse.json(
      {
        error: `Tipo de contenido no compatible (${res.contentType || "desconocido"}).`,
      },
      { status: 415 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo leer la URL indicada.",
      },
      { status: 422 },
    );
  }
}
