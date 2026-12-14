import type { SupabaseClient } from "@supabase/supabase-js";
import { chunk, fetchAllRows } from "@/lib/db/words";
import type { BackupFile } from "./format";

type Row = Record<string, unknown>;

export type ExistingIndex = {
  words: { id: string; language: string; term: string }[];
  cards: { id: string; word_id: string; card_type: string }[];
  logs: { card_id: string; reviewed_at: string }[];
};

export type RestorePlan = {
  words: Row[];
  sources: Row[];
  word_sources: Row[];
  contexts: Row[];
  cards: Row[];
  review_logs: Row[];
  notes: Row[];
  settings: Row[];
};

const str = (v: unknown) => (typeof v === "string" ? v : String(v ?? ""));
const time = (v: unknown) => new Date(str(v)).getTime();

/**
 * Merges a backup into the current data without breaking unique keys:
 * - a backed-up word whose (language, term) already exists under another id is mapped onto
 *   that id (and every row pointing at it follows);
 * - a card whose (word, type) exists under another id is mapped onto it, its state replaced;
 * - review logs already present (same card + time) are skipped; new ones get fresh ids.
 * Everything else is upserted by primary key, so restoring into the same project is idempotent.
 * Words from backups made before Phase 7 (no `status`) are restored as `learning`, so a word that
 * the HSK seed created as `catalog` becomes a studied word again together with its cards.
 */
export function planRestore(backup: Pick<BackupFile, "tables">, existing: ExistingIndex): RestorePlan {
  const t = backup.tables;
  const wordByTerm = new Map(existing.words.map((w) => [`${w.language}\u0000${w.term}`, w.id]));
  const wordIdMap = new Map<string, string>();
  const words: Row[] = [];
  for (let w of t.words) {
    if (!("status" in w)) w = { ...w, status: "learning" };
    const key = `${str(w.language || "zh")}\u0000${str(w.term)}`;
    const current = wordByTerm.get(key);
    if (current && current !== w.id) {
      wordIdMap.set(str(w.id), current);
      words.push({ ...w, id: current });
    } else {
      wordIdMap.set(str(w.id), str(w.id));
      words.push(w);
    }
  }
  const mapWord = (id: unknown) => wordIdMap.get(str(id)) ?? str(id);

  const cardByKey = new Map(existing.cards.map((c) => [`${c.word_id}\u0000${c.card_type}`, c.id]));
  const cardIdMap = new Map<string, string>();
  const cards: Row[] = [];
  for (const c of t.cards) {
    const wordId = mapWord(c.word_id);
    const current = cardByKey.get(`${wordId}\u0000${str(c.card_type)}`);
    const id = current ?? str(c.id);
    cardIdMap.set(str(c.id), id);
    cards.push({ ...c, id, word_id: wordId });
  }

  const seenLogs = new Set(existing.logs.map((l) => `${l.card_id}\u0000${time(l.reviewed_at)}`));
  const review_logs: Row[] = [];
  for (const l of t.review_logs) {
    const cardId = cardIdMap.get(str(l.card_id)) ?? str(l.card_id);
    const key = `${cardId}\u0000${time(l.reviewed_at)}`;
    if (seenLogs.has(key)) continue;
    seenLogs.add(key);
    const { id: _id, ...rest } = l;
    void _id;
    review_logs.push({ ...rest, card_id: cardId });
  }

  return {
    words,
    sources: t.sources,
    word_sources: dedupe(
      t.word_sources.map((ws): Row => ({ ...ws, word_id: mapWord(ws.word_id) })),
      (ws) => `${str(ws.word_id)}\u0000${str(ws.source_id)}`,
    ),
    contexts: t.contexts.map((c) => ({ ...c, word_id: mapWord(c.word_id) })),
    cards,
    review_logs,
    notes: t.notes,
    settings: t.settings,
  };
}

function dedupe<T>(items: T[], key: (item: T) => string) {
  return [...new Map(items.map((i) => [key(i), i])).values()];
}

async function loadExistingIndex(sb: SupabaseClient): Promise<ExistingIndex> {
  const [words, cards, logs] = await Promise.all([
    fetchAllRows<ExistingIndex["words"][number]>((f, to) =>
      sb.from("words").select("id, language, term").order("id").range(f, to),
    ),
    fetchAllRows<ExistingIndex["cards"][number]>((f, to) =>
      sb.from("cards").select("id, word_id, card_type").order("id").range(f, to),
    ),
    fetchAllRows<ExistingIndex["logs"][number]>((f, to) =>
      sb.from("review_logs").select("card_id, reviewed_at").order("id").range(f, to),
    ),
  ]);
  return { words, cards, logs };
}

const BATCH = 200;

async function upsertAll(sb: SupabaseClient, table: string, rows: Row[], onConflict: string, ignore = false) {
  for (const part of chunk(rows, BATCH)) {
    const { error } = await sb.from(table).upsert(part, { onConflict, ignoreDuplicates: ignore });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

/** Restores a backup (merge, see planRestore). `onStep` reports progress for the UI. */
export async function restoreBackup(
  sb: SupabaseClient,
  backup: Pick<BackupFile, "tables">,
  onStep?: (label: string) => void,
) {
  onStep?.("Đọc dữ liệu hiện có…");
  const plan = planRestore(backup, await loadExistingIndex(sb));
  const steps: [string, () => Promise<void>][] = [
    ["Từ vựng", () => upsertAll(sb, "words", plan.words, "id")],
    ["Nguồn", () => upsertAll(sb, "sources", plan.sources, "id")],
    ["Liên kết nguồn", () => upsertAll(sb, "word_sources", plan.word_sources, "word_id,source_id", true)],
    ["Cụm & ví dụ", () => upsertAll(sb, "contexts", plan.contexts, "id")],
    ["Thẻ ôn", () => upsertAll(sb, "cards", plan.cards, "id")],
    [
      "Lịch sử ôn",
      async () => {
        for (const part of chunk(plan.review_logs, BATCH)) {
          const { error } = await sb.from("review_logs").insert(part);
          if (error) throw new Error(`review_logs: ${error.message}`);
        }
      },
    ],
    ["Ghi chú", () => upsertAll(sb, "notes", plan.notes, "id")],
    ["Cài đặt", () => upsertAll(sb, "settings", plan.settings, "key")],
  ];
  for (const [label, run] of steps) {
    onStep?.(label);
    await run();
  }
  return {
    words: plan.words.length,
    cards: plan.cards.length,
    reviewLogs: plan.review_logs.length,
    notes: plan.notes.length,
  };
}
