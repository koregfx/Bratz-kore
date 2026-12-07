import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getPrismaDb, isPrismaDbConfigured } from "@/prisma/db";

function isEmailInAdminAllowlist(email?: string | null): boolean {
  if (!email) return false;
  const raw = process.env["ADMIN_EMAILS"] || "";
  if (!raw.trim()) return false;
  const allow = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return allow.includes(email.trim().toLowerCase());
}

export async function checkIsAdminForUser(
  userId: string,
  email?: string | null,
): Promise<boolean> {
  if (isEmailInAdminAllowlist(email)) {
    // Auto-sync is_admin = true in DB when Prisma is configured so RLS also recognizes the admin
    if (isPrismaDbConfigured()) {
      try {
        const db = await getPrismaDb();
        await db
          .asServiceRole()
          .orm.public.Profile.upsert({
            create: {
              id: userId,
              displayName: email ? email.split("@")[0] : "Admin",
              isAdmin: true,
            },
            update: { isAdmin: true },
          });
      } catch {
        // Ignore if table not migrated yet
      }
    }
    return true;
  }

  if (isPrismaDbConfigured()) {
    try {
      const db = await getPrismaDb();
      const row = await db
        .asServiceRole()
        .orm.public.Profile.where({ id: userId })
        .select("isAdmin")
        .first();
      if (row?.isAdmin) return true;
    } catch {
      // Fall through to Supabase client check
    }
  }

  const supabase = await getSupabaseServerClient();
  if (supabase) {
    const { data } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", userId)
      .maybeSingle();
    if (data?.is_admin) return true;
  }

  return false;
}
