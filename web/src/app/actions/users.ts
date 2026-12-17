"use server";

import { checkIsAdminForUser, isEmailInAdminAllowlist } from "@/lib/auth/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseServiceRoleClient } from "@/lib/supabase/admin";

export type AccountRow = {
  id: string;
  name: string;
  email: string;
  admin: boolean;
  self: boolean;
};

async function requireAdmin() {
  const session = await getSupabaseServerClient();
  const user = (await session?.auth.getUser())?.data.user;
  if (!user || !(await checkIsAdminForUser(user.id, user.email))) {
    return { ok: false, error: "Necesitas una sesión de administrador." } as const;
  }
  const service = getSupabaseServiceRoleClient();
  if (!service) {
    return { ok: false, error: "Configura SUPABASE_SERVICE_ROLE_KEY o SUPABASE_SECRET_KEY en el servidor para gestionar usuarios." } as const;
  }
  return { ok: true, service, user } as const;
}

export async function listAccounts(page: number) {
  const access = await requireAdmin();
  if (!access.ok) return access;
  if (!Number.isSafeInteger(page) || page < 1) {
    return { ok: false, error: "Página no válida." } as const;
  }
  const { service, user } = access;
  const { data, error } = await service.auth.admin.listUsers({ page, perPage: 50 });
  if (error) return { ok: false, error: "No se pudieron consultar las cuentas." } as const;
  const accounts: AccountRow[] = [];
  if (data.users.length) {
    const profiles = await service.from("profiles").select("id,display_name,is_admin")
      .in("id", data.users.map((account) => account.id));
    if (profiles.error) return { ok: false, error: "No se pudieron consultar los permisos." } as const;
    const byId = new Map(profiles.data.map((profile) => [profile.id, profile]));
    for (const account of data.users) {
      const profile = byId.get(account.id);
      accounts.push({
        id: account.id,
        email: account.email || "",
        name: profile?.display_name || "",
        admin: !!profile?.is_admin || isEmailInAdminAllowlist(account.email),
        self: account.id === user.id,
      });
    }
  }
  return { ok: true, accounts, more: !!data.nextPage } as const;
}

export async function grantAdmin(id: string) {
  const access = await requireAdmin();
  if (!access.ok) return access;
  if (typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
    || id.toLowerCase() === access.user.id) {
    return { ok: false, error: "Selecciona otra cuenta válida." } as const;
  }
  // The profile FK requires an existing auth user. Preserve all personal settings.
  const { error } = await access.service.from("profiles").upsert(
    { id, is_admin: true }, { onConflict: "id" },
  );
  if (error) return { ok: false, error: "No se pudo conceder el permiso. Actualiza la lista y vuelve a intentarlo." } as const;
  return { ok: true } as const;
}
