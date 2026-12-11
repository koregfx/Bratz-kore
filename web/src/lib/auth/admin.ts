import { getSupabaseServiceRoleClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";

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
  const supabase = await getSupabaseServerClient();
  if (supabase) {
    const { data } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", userId)
      .maybeSingle();
    if (data?.is_admin) return true;
  }

  if (isEmailInAdminAllowlist(email)) {
    const serviceClient = getSupabaseServiceRoleClient();
    if (serviceClient) {
      await serviceClient.from("profiles").upsert(
        {
          id: userId,
          display_name: email ? email.split("@")[0] : "Admin",
          is_admin: true,
        },
        { onConflict: "id" },
      );
    }
    return true;
  }

  return false;
}
