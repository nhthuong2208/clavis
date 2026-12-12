import { isAuthorizedCron } from "@/lib/cron/auth";
import { createServiceClient } from "@/lib/supabase/admin";

/**
 * Keeps the Supabase Free project from pausing after a week of inactivity
 * (PLAN §9.1). Called by Vercel Cron every 3 days (see vercel.json).
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const sb = createServiceClient();
  if (!sb) {
    console.error("keepalive: SUPABASE_SERVICE_ROLE_KEY is not set");
    return Response.json({ ok: false, error: "missing_service_role_key" }, { status: 500 });
  }

  // Lightweight query: select count(*) from words.
  const { count, error } = await sb.from("words").select("id", { count: "exact", head: true });
  if (error) {
    console.error("keepalive failed", error);
    return Response.json({ ok: false, error: "query_failed" }, { status: 500 });
  }

  console.info(`keepalive ok: ${count} words`);
  return Response.json({ ok: true, at: new Date().toISOString(), words: count });
}
