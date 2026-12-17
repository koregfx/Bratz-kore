import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next") || "/";
  const target = new URL("/", origin);
  if (next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")) {
    const candidate = new URL(next, origin);
    if (candidate.origin === origin && candidate.pathname !== "/auth/callback") {
      target.pathname = candidate.pathname;
      target.search = candidate.search;
    }
  }
  target.searchParams.delete("code");
  target.searchParams.set("auth_return", "1");
  const response = NextResponse.redirect(target);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");

  function fail(reason: string) {
    response.headers.set("Location", new URL("/?auth_error=" + reason, origin).href);
    return response;
  }

  if (searchParams.has("error")) {
    return fail(searchParams.get("error") === "access_denied" ? "cancelled" : "provider");
  }
  if (!code || !isSupabaseConfigured()) return fail("missing");

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies, headers) {
        for (const { name, value, options } of cookies) {
          response.cookies.set(name, value, options);
        }
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });
  try {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.session) return fail("exchange");
    return response;
  } catch {
    return fail("exchange");
  }
}
