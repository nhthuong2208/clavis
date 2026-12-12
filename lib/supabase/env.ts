/**
 * Normalises the project URL to its origin, so a value pasted with a path
 * (e.g. the dashboard's "https://xxx.supabase.co/rest/v1/") still works.
 * With a path, auth requests hit /rest/v1/auth/v1/... and Supabase answers
 * "Invalid path specified in request URL".
 */
export function normalizeSupabaseUrl(raw: string) {
  try {
    return new URL(raw.trim()).origin;
  } catch {
    throw new Error(`NEXT_PUBLIC_SUPABASE_URL is not a valid URL: "${raw}"`);
  }
}

export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.local.",
    );
  }
  return { url: normalizeSupabaseUrl(url), key: key.trim() };
}
