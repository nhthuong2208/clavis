import { runBackup } from "@/lib/backup/run";
import { isAuthorizedCron } from "@/lib/cron/auth";
import { createServiceClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

/** Weekly backup (PLAN §9.2), called by Vercel Cron (see vercel.json). */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const sb = createServiceClient();
  if (!sb) {
    console.error("backup: SUPABASE_SERVICE_ROLE_KEY is not set");
    return Response.json({ ok: false, error: "missing_service_role_key" }, { status: 500 });
  }
  try {
    const result = await runBackup(sb);
    console.info(`backup ok: ${result.name} (${result.bytes} bytes, removed ${result.removed})`);
    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("backup failed", e);
    return Response.json({ ok: false, error: "backup_failed" }, { status: 500 });
  }
}
