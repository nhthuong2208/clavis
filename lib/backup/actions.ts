"use server";

import { requireOwner } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { runBackup } from "./run";

export type BackupNowResult = { ok: true; name: string; bytes: number } | { ok: false; error: string };

/** "Backup ngay" in Settings: same job as the weekly cron. */
export async function backupNowAction(): Promise<BackupNowResult> {
  await requireOwner();
  const sb = createServiceClient();
  if (!sb) return { ok: false, error: "Server chưa có SUPABASE_SERVICE_ROLE_KEY." };
  try {
    const { name, bytes } = await runBackup(sb);
    return { ok: true, name, bytes };
  } catch (e) {
    console.error("backupNowAction failed", e);
    return { ok: false, error: e instanceof Error ? e.message : "Backup thất bại." };
  }
}
