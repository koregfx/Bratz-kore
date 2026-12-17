import { getSupabaseServiceRoleClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import {
  DEFAULT_ADMIN_EMAILS,
  isEmailInAdminAllowlist,
} from "./adminAllowlist";

export { DEFAULT_ADMIN_EMAILS, isEmailInAdminAllowlist };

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
          is_admin: true,
        },
        { onConflict: "id" },
      );
    }
    return true;
  }

  return false;
}
