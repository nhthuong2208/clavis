import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isOwnerEmail } from "./owner";

export type Owner = { id: string; email: string };

/**
 * Data Access Layer entry point: returns the signed-in owner or redirects to /login.
 * Call this in every Server Action / Route Handler that touches data.
 * Reads cookies → in Server Components, render the caller inside <Suspense>.
 */
export async function requireOwner(): Promise<Owner> {
  const owner = await getOwner();
  if (!owner) redirect("/login");
  return owner;
}

/** Like `requireOwner()` but returns null instead of redirecting (for Route Handlers → 401). */
export async function getOwner(): Promise<Owner | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const email = claims?.email as string | undefined;
  if (!claims || !email || !isOwnerEmail(email)) return null;
  return { id: claims.sub, email };
}
