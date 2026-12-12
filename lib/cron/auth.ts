import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Checks `Authorization: Bearer <CRON_SECRET>` in constant time.
 * Vercel Cron sends this header automatically when CRON_SECRET is set.
 * Rejects everything when the secret is missing or too short.
 */
export function isAuthorizedCron(authorization: string | null, secret: string | undefined) {
  if (!secret || secret.trim().length < 16 || !authorization) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret.trim()}`));
}
