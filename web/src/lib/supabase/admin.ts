import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./config";
import type { Database } from "./database.types";

function getServiceRoleKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ""
  ).trim();
}

export function isServiceRoleConfigured(): boolean {
  const key = getServiceRoleKey();
  return Boolean(
    SUPABASE_URL &&
      !SUPABASE_URL.includes("TU-PROYECTO") &&
      key &&
      !key.includes("tu-clave"),
  );
}

export function getSupabaseServiceRoleClient(): SupabaseClient<Database> | null {
  if (!isServiceRoleConfigured()) return null;
  return createClient<Database>(SUPABASE_URL, getServiceRoleKey(), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
