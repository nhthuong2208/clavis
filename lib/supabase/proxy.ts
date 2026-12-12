import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isOwnerEmail } from "@/lib/auth/owner";
import { getSupabaseEnv } from "./env";

// /api/cron authenticates itself with CRON_SECRET (no user session).
const PUBLIC_PATHS = ["/login", "/auth", "/api/cron"];

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Refreshes the Supabase session cookie and enforces "owner only" access.
 * Data is still protected by RLS; this only keeps strangers out of the UI.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = getSupabaseEnv();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // Do not run code between createServerClient and getClaims().
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email as string | undefined;
  const isOwner = isOwnerEmail(email);
  const { pathname } = request.nextUrl;

  const redirectTo = (path: string, params?: Record<string, string>) => {
    const target = request.nextUrl.clone();
    target.pathname = path;
    target.search = "";
    for (const [k, v] of Object.entries(params ?? {})) target.searchParams.set(k, v);
    const redirect = NextResponse.redirect(target);
    // Keep refreshed/cleared auth cookies on the redirect.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  if (data?.claims && !isOwner) {
    // Signed in, but not the owner: drop the session.
    await supabase.auth.signOut();
    return redirectTo("/login", { error: "not_allowed" });
  }

  if (!isOwner && !isPublicPath(pathname)) {
    return redirectTo("/login");
  }

  if (isOwner && pathname === "/login") {
    return redirectTo("/");
  }

  return response;
}
