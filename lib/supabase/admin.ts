import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./env";

/**
 * Service-role Supabase client (bypasses RLS) for jobs without a user session,
 * such as Vercel Cron. Returns null when SUPABASE_SERVICE_ROLE_KEY is not set
 * (the anon role has no table privileges, so there is no fallback).
 * Never import this from client code or from user-facing request paths.
 */
export function createServiceClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) return null;
  const { url } = getSupabaseEnv();
  return createSupabaseClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
