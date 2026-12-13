import type { SupabaseClient } from "@supabase/supabase-js";

export const SOURCES_BUCKET = "sources";

/**
 * Uploads the compressed images of an import (photos or rendered PDF pages) to
 * `sources/<sourceId>/<n>.jpg` and records the folder in `sources.file_path`.
 * PDFs themselves are never stored (PLAN §9.3).
 */
export async function uploadSourceFiles(sb: SupabaseClient, sourceId: string, files: Blob[]) {
  if (files.length === 0) return 0;
  const folder = `${sourceId}/`;
  let uploaded = 0;
  for (const [i, blob] of files.entries()) {
    const { error } = await sb.storage
      .from(SOURCES_BUCKET)
      .upload(`${folder}${String(i + 1).padStart(3, "0")}.jpg`, blob, { contentType: "image/jpeg", upsert: true });
    if (error) throw error;
    uploaded++;
  }
  const { error } = await sb.from("sources").update({ file_path: folder }).eq("id", sourceId);
  if (error) throw error;
  return uploaded;
}

export type StorageUsage = { dbBytes: number; storageBytes: number };

/** Database size and total Storage size (RPC `storage_usage`, owner only). */
export async function loadStorageUsage(sb: SupabaseClient): Promise<StorageUsage | null> {
  const { data, error } = await sb.rpc("storage_usage");
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { db_bytes: number; storage_bytes: number } | undefined;
  return row ? { dbBytes: Number(row.db_bytes), storageBytes: Number(row.storage_bytes) } : null;
}
