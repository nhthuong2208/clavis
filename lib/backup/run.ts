import "server-only";
import { gzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { backupCounts, backupFileName, exportAll } from "./format";

export const BACKUPS_BUCKET = "backups";
/** PLAN §9.2: keep the 8 most recent backups. */
export const KEEP_BACKUPS = 8;

/**
 * Exports every table, gzips it and stores it as `backups/clavis-<time>.json.gz`,
 * then deletes all but the newest KEEP_BACKUPS. Use a service-role client (cron).
 */
export async function runBackup(sb: SupabaseClient, now = new Date()) {
  const file = await exportAll(sb, now);
  const body = gzipSync(Buffer.from(JSON.stringify(file)));
  const name = backupFileName(now);
  const { error } = await sb.storage
    .from(BACKUPS_BUCKET)
    .upload(name, body, { contentType: "application/gzip", upsert: false });
  if (error) throw new Error(`Không lưu được backup: ${error.message}`);

  const { data: list, error: listError } = await sb.storage
    .from(BACKUPS_BUCKET)
    .list("", { limit: 1000, sortBy: { column: "name", order: "desc" } });
  if (listError) throw new Error(`Không đọc được danh sách backup: ${listError.message}`);
  const old = (list ?? [])
    .filter((o) => o.name.startsWith("clavis-") && o.name.endsWith(".json.gz"))
    .slice(KEEP_BACKUPS)
    .map((o) => o.name);
  if (old.length > 0) {
    const { error: rmError } = await sb.storage.from(BACKUPS_BUCKET).remove(old);
    if (rmError) throw new Error(`Không xoá được backup cũ: ${rmError.message}`);
  }
  return { name, bytes: body.byteLength, counts: backupCounts(file), removed: old.length };
}
