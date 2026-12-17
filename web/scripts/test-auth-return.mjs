import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { NextRequest } = require("next/server");
const config = {
  isSupabaseConfigured: () => true,
  SUPABASE_URL: "https://archive.supabase.co",
  SUPABASE_ANON_KEY: "test-key",
};
function load(file) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const result = {};
  new Function("require", "exports", outputText)(
    (path) => path.endsWith("supabase/config") ? config : require(path), result,
  );
  return result;
}
const { middleware } = load("../src/middleware.ts");
const { GET } = load("../src/app/auth/callback/route.ts");
const origin = "https://archive.example.org";

test("home fallback exchanges PKCE once and delivers the session on the redirect", async (t) => {
  const redirect = await middleware(new NextRequest(origin + "/?code=example"));
  assert.equal(redirect.headers.get("location"), origin + "/auth/callback?code=example");
  const request = new NextRequest(redirect.headers.get("location"), {
    headers: { cookie: "sb-archive-auth-token-code-verifier=%22example-verifier%22" },
  });
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(String(url), /token\?grant_type=pkce/);
    assert.equal(JSON.parse(options.body).code_verifier, "example-verifier");
    return Response.json({
      access_token: "test-access", refresh_token: "test-refresh", expires_in: 3600,
      token_type: "bearer", user: { id: "example" },
    });
  });
  await middleware(request);
  const response = await GET(request);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(response.headers.get("location"), origin + "/?auth_return=1");
  assert.ok(response.cookies.get("sb-archive-auth-token")?.value);
  assert.match(response.headers.get("cache-control"), /no-store/);
});

test("cancelled and incomplete returns stay on site and discard provider details", async () => {
  for (const [query, reason] of [["error=access_denied&error_description=private", "cancelled"], ["next=//other.example.org", "missing"]]) {
    const response = await GET(new NextRequest(origin + "/auth/callback?" + query));
    assert.equal(response.headers.get("location"), origin + "/?auth_error=" + reason);
  }
});
