#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, "..");
const envPath = path.join(webDir, ".env.local");
const supabaseBin = path.join(
  webDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "supabase.cmd" : "supabase",
);

function parseEnvLines(text) {
  const map = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map.set(key, val);
  }
  return map;
}

const rawStatus = execFileSync(supabaseBin, ["status", "-o", "env"], {
  cwd: webDir,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});

const statusEnv = parseEnvLines(rawStatus);
const apiUrl = statusEnv.get("API_URL") || "";
const anonKey =
  statusEnv.get("ANON_KEY") || statusEnv.get("PUBLISHABLE_KEY") || "";
const serviceRoleKey =
  statusEnv.get("SERVICE_ROLE_KEY") || statusEnv.get("SECRET_KEY") || "";

if (!apiUrl || !anonKey) {
  console.error(
    "No se encontraron API_URL o ANON_KEY en `supabase status -o env`. ¿Está ejecutándose Supabase local?",
  );
  process.exit(1);
}

let existingAdminEmails = "admin@local.test";
const extraLines = [];

if (fs.existsSync(envPath)) {
  const existingText = fs.readFileSync(envPath, "utf8");
  const existingMap = parseEnvLines(existingText);
  if (existingMap.has("ADMIN_EMAILS") && existingMap.get("ADMIN_EMAILS")) {
    existingAdminEmails = existingMap.get("ADMIN_EMAILS");
  }
  const managedKeys = new Set([
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "ADMIN_EMAILS",
  ]);
  for (const rawLine of existingText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    if (!managedKeys.has(key)) {
      extraLines.push(rawLine);
    }
  }
}

const outputLines = [
  "# Generado por `npm run supabase:env` (entorno local Supabase CLI)",
  `NEXT_PUBLIC_SUPABASE_URL=${apiUrl}`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY=${anonKey}`,
  `SUPABASE_SERVICE_ROLE_KEY=${serviceRoleKey}`,
  `ADMIN_EMAILS="${existingAdminEmails}"`,
  ...extraLines,
  "",
];

fs.writeFileSync(envPath, outputLines.join("\n"), "utf8");
console.log(`✓ ${path.relative(process.cwd(), envPath)} actualizado desde Supabase local (${apiUrl})`);
