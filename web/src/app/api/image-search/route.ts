import { NextResponse } from "next/server";
import type { ImageSearchPlatformScope } from "@/types";
import { checkRateLimit, getRequestClientIp } from "@/lib/imageSearch/netSafety";
import { runImageSearch } from "@/lib/imageSearch/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_SCOPES = new Set<ImageSearchPlatformScope>([
  "all",
  "google",
  "social",
  "wikis",
  "youloveit",
]);

export async function GET(request: Request) {
  const ip = getRequestClientIp(request);
  const rate = checkRateLimit(`search:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Demasiadas búsquedas seguidas. Espera unos segundos." },
      {
        status: 429,
        headers: {
          "Retry-After": String(
            Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000)),
          ),
        },
      },
    );
  }

  const url = new URL(request.url);
  const rawQuery = (url.searchParams.get("q") || "").trim();
  const rawScope = (url.searchParams.get("scope") || "all").trim();
  const rawBrand = (url.searchParams.get("brand") || "").trim().slice(0, 60);

  if (rawQuery.length < 2 || rawQuery.length > 160) {
    return NextResponse.json(
      { error: "La búsqueda debe tener entre 2 y 160 caracteres." },
      { status: 400 },
    );
  }

  const scope: ImageSearchPlatformScope = VALID_SCOPES.has(
    rawScope as ImageSearchPlatformScope,
  )
    ? (rawScope as ImageSearchPlatformScope)
    : "all";

  try {
    const result = await runImageSearch({
      query: rawQuery,
      brand: rawBrand || undefined,
      scope,
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Error ejecutando la búsqueda de imágenes.",
      },
      { status: 500 },
    );
  }
}
