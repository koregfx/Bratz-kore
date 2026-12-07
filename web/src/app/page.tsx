import ArchiveApp from "@/components/ArchiveApp";
import { loadCatalogOverridesAction } from "@/app/actions/admin";
import { checkIsAdminForUser } from "@/lib/auth/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isPrismaDbConfigured } from "@/prisma/db";
import type { AuthUserSummary } from "@/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const configured = isSupabaseConfigured();
  const prismaConfigured = isPrismaDbConfigured();
  let initialUser: AuthUserSummary | null = null;

  if (configured) {
    const supabase = await getSupabaseServerClient();
    if (supabase) {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        const isAdmin = await checkIsAdminForUser(
          data.user.id,
          data.user.email,
        );
        initialUser = {
          id: data.user.id,
          email: data.user.email || "",
          isAdmin,
        };
      }
    }
  }

  const initialOverrides = await loadCatalogOverridesAction();

  return (
    <ArchiveApp
      initialUser={initialUser}
      supabaseConfigured={configured}
      prismaConfigured={prismaConfigured}
      initialOverrides={initialOverrides}
    />
  );
}
