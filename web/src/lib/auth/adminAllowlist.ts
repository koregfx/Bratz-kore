export const DEFAULT_ADMIN_EMAILS = ["koregfx@gmail.com"] as const;

export function isEmailInAdminAllowlist(
  email?: string | null,
  envOverride?: string,
): boolean {
  if (!email) return false;
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return false;

  const allow = new Set<string>(
    DEFAULT_ADMIN_EMAILS.map((entry) => entry.trim().toLowerCase()),
  );
  const raw = envOverride ?? process.env["ADMIN_EMAILS"] ?? "";
  for (const part of raw.split(",")) {
    const clean = part.trim().toLowerCase();
    if (clean) allow.add(clean);
  }
  return allow.has(cleanEmail);
}
