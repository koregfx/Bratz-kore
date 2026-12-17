import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  isSupabaseConfigured,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from "./lib/supabase/config";

export async function middleware(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.next({ request });
  }

  // Supabase can fall back to the Site URL instead of the requested callback.
  const { pathname, searchParams } = request.nextUrl;
  if (pathname === "/auth/callback") return NextResponse.next();
  if (pathname === "/" && (searchParams.has("code") || searchParams.has("error_description"))) {
    const callback = new URL("/auth/callback", request.url);
    for (const key of ["code", "error"]) {
      const value = searchParams.get(key);
      if (value) callback.searchParams.set(key, value);
    }
    return NextResponse.redirect(callback, { headers: { "Cache-Control": "private, no-store" } });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options: CookieOptions }[],
      ) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Refresh session token if expired
  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|manifest\\.json|offline|api/image-search/|catalogo_colecciones\\.json|collections/|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
