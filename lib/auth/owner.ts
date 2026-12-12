export function normalizeEmail(email: string | null | undefined) {
  return (email ?? "").trim().toLowerCase();
}

/** True only when `email` matches APP_OWNER_EMAIL (case-insensitive). Server-side only. */
export function isOwnerEmail(email: string | null | undefined) {
  const owner = normalizeEmail(process.env.APP_OWNER_EMAIL);
  return owner.length > 0 && normalizeEmail(email) === owner;
}
