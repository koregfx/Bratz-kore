import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../src/app/actions/users.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

const self = "00000000-0000-4000-8000-000000000001";
const target = "00000000-0000-4000-8000-000000000002";

function actions(user, admin, service) {
  const mocks = {
    "@/lib/supabase/server": {
      getSupabaseServerClient: () => ({ auth: { getUser: () => ({ data: { user } }) } }),
    },
    "@/lib/auth/admin": {
      checkIsAdminForUser: (id) => id === self && admin,
      isEmailInAdminAllowlist: () => false,
    },
    "@/lib/supabase/admin": {
      getSupabaseServiceRoleClient: () => {
        assert.ok(user && admin, "Privileged client accessed without authorization");
        return service;
      },
    },
  };
  const exports = {};
  new Function("require", "exports", outputText)((name) => mocks[name], exports);
  return exports;
}

test("anonymous and ordinary accounts cannot list or promote users", async () => {
  for (const actor of [null, { id: self }]) {
    const api = actions(actor, false);
    assert.equal((await api.listAccounts(1)).ok, false);
    assert.equal((await api.grantAdmin(target)).ok, false);
  }
});

test("grant only writes the role for a valid target", async () => {
  const writes = [];
  const api = actions({ id: self }, true, {
    from: (table) => ({
      upsert: (values) => { writes.push([table, values]); return { error: null }; },
    }),
  });
  for (const id of [self, "", null, { id: target }, "invalid"]) {
    assert.equal((await api.grantAdmin(id)).ok, false);
  }
  assert.equal((await api.grantAdmin(target)).ok, true);
  assert.deepEqual(writes, [["profiles", { id: target, is_admin: true }]]);
});

test("account directory returns only display fields and effective role", async () => {
  const api = actions({ id: self }, true, {
    auth: { admin: { listUsers: () => ({
      data: { users: [{ id: target, email: "one@example.org", user_metadata: { private: true } }], nextPage: 2 },
    }) } },
    from: () => ({ select: () => ({ in: () => ({
      data: [{ id: target, display_name: "Ana", is_admin: true }],
    }) }) }),
  });
  assert.deepEqual(await api.listAccounts(1), {
    ok: true, more: true,
    accounts: [{ id: target, email: "one@example.org", name: "Ana", admin: true, self: false }],
  });
});
