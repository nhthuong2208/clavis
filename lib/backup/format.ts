import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { fetchAllRows } from "@/lib/db/words";

/** Tables in a backup / JSON export, with the column used for stable ordering. */
export const BACKUP_TABLES = [
  { name: "words", order: "id" },
  { name: "contexts", order: "id" },
  { name: "cards", order: "id" },
  { name: "review_logs", order: "id" },
  { name: "notes", order: "id" },
  { name: "settings", order: "key" },
  { name: "sources", order: "id" },
  { name: "word_sources", order: "word_id" },
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number]["name"];

export const BACKUP_VERSION = 1;

type Row = Record<string, unknown>;
export type BackupFile = {
  app: "clavis";
  version: number;
  exported_at: string;
  tables: Record<BackupTable, Row[]>;
};

const rows = z.array(z.record(z.string(), z.unknown()));

export const backupFileSchema = z.object({
  app: z.literal("clavis"),
  version: z.number().int().min(1).max(BACKUP_VERSION),
  exported_at: z.string(),
  tables: z.object({
    words: rows,
    contexts: rows.default([]),
    cards: rows.default([]),
    review_logs: rows.default([]),
    notes: rows.default([]),
    settings: rows.default([]),
    sources: rows.default([]),
    word_sources: rows.default([]),
  }),
});

/** Reads every backed-up table (paged past the 1000-row limit). Works with any client RLS lets through. */
export async function exportAll(sb: SupabaseClient, now = new Date()): Promise<BackupFile> {
  const tables = {} as Record<BackupTable, Row[]>;
  for (const t of BACKUP_TABLES) {
    tables[t.name] = await fetchAllRows<Row>((from, to) =>
      sb.from(t.name).select("*").order(t.order).range(from, to),
    );
  }
  return { app: "clavis", version: BACKUP_VERSION, exported_at: now.toISOString(), tables };
}

export function backupCounts(file: Pick<BackupFile, "tables">) {
  return Object.fromEntries(BACKUP_TABLES.map((t) => [t.name, file.tables[t.name]?.length ?? 0])) as Record<
    BackupTable,
    number
  >;
}

/** `clavis-2026-12-13T09-30-00Z.json.gz` — sortable by name. */
export function backupFileName(now = new Date(), ext = "json.gz") {
  return `clavis-${now.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/:/g, "-")}.${ext}`;
}
