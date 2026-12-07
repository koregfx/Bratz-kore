import {
  supabase,
  type SupabaseDb,
} from "@prisma/orm-extension-supabase/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "./contract.d";
import contractJson from "./contract.json" with { type: "json" };

export const contract = contractFromJson<Contract>(contractJson);

export type AppSupabaseDb = SupabaseDb<Contract>;

const globalForPrisma = globalThis as unknown as {
  __prismaSupabaseDbPromise?: Promise<AppSupabaseDb>;
};

export function isPrismaDbConfigured(): boolean {
  const dbUrl = process.env["DATABASE_URL"] || "";
  if (!dbUrl || dbUrl.includes("TU-REF") || dbUrl.includes("TU-PASSWORD")) {
    return false;
  }
  const hasJwtKey = Boolean(
    process.env["SUPABASE_JWKS_URL"] ||
      process.env["SUPABASE_JWT_SECRET"] ||
      (process.env["NEXT_PUBLIC_SUPABASE_URL"] &&
        !process.env["NEXT_PUBLIC_SUPABASE_URL"].includes("TU-PROYECTO")),
  );
  return hasJwtKey;
}

export function getPrismaDb(): Promise<AppSupabaseDb> {
  if (!globalForPrisma.__prismaSupabaseDbPromise) {
    const url = process.env["DATABASE_URL"];
    if (!url) {
      throw new Error("DATABASE_URL no está configurada.");
    }

    const jwtSecret = process.env["SUPABASE_JWT_SECRET"];
    const jwksUrl =
      process.env["SUPABASE_JWKS_URL"] ||
      (process.env["NEXT_PUBLIC_SUPABASE_URL"]
        ? `${process.env["NEXT_PUBLIC_SUPABASE_URL"].replace(/\/+$/, "")}/auth/v1/.well-known/jwks.json`
        : undefined);

    if (jwtSecret && !process.env["SUPABASE_JWKS_URL"]) {
      globalForPrisma.__prismaSupabaseDbPromise = supabase({
        contract,
        url,
        jwtSecret,
      });
    } else if (jwksUrl) {
      globalForPrisma.__prismaSupabaseDbPromise = supabase({
        contract,
        url,
        jwksUrl,
      });
    } else {
      throw new Error(
        "Configura SUPABASE_JWKS_URL (o NEXT_PUBLIC_SUPABASE_URL) o SUPABASE_JWT_SECRET.",
      );
    }
  }

  return globalForPrisma.__prismaSupabaseDbPromise;
}
