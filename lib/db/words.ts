import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scheduler } from "@/lib/srs/scheduler";
import type { Card, ContextKind, Word, WordContext } from "./types";
import { changeWordStatus } from "./word-status";

const PAGE = 1000; // Supabase caps a response at 1000 rows by default.
export const IN_CHUNK = 200; // Keep `in (...)` URLs short.

type PageResult = PromiseLike<{ data: unknown[] | null; error: unknown }>;

/** Fetches every row by paging with .range(). */
export async function fetchAllRows<T>(page: (from: number, to: number) => PageResult) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

export function chunk<T>(items: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function fetchAllWords(sb: SupabaseClient) {
  return fetchAllRows<Word>((from, to) =>
    sb.from("words").select("*").order("created_at", { ascending: false }).order("id").range(from, to),
  );
}

export function fetchAllCards(sb: SupabaseClient) {
  return fetchAllRows<Card>((from, to) => sb.from("cards").select("*").order("id").range(from, to));
}

export type ExistingWord = Pick<Word, "id" | "term" | "reading" | "meaning_vi" | "tags" | "status" | "hsk_level">;

/** Which of these (normalised) terms are already in the library. */
export async function findExistingWords(sb: SupabaseClient, terms: string[], language = "zh") {
  const found = new Map<string, ExistingWord>();
  for (const part of chunk([...new Set(terms)], IN_CHUNK)) {
    const { data, error } = await sb
      .from("words")
      .select("id, term, reading, meaning_vi, tags, status, hsk_level")
      .eq("language", language)
      .in("term", part);
    if (error) throw error;
    for (const row of data ?? []) found.set(row.term, row);
  }
  return found;
}

export type NewWordInput = { term: string; reading: string | null; meaning_vi: string | null };

export type ImportInput = {
  newWords: NewWordInput[];
  /** Existing words that should get the source label. */
  existing: ExistingWord[];
  /**
   * PLAN §10.5: words already in the library as HSK `catalog` (or `ignored`) that should be studied:
   * moved to `learning` (cards created), linked to the source and labelled — no new row.
   */
  promote?: { word: ExistingWord; /** Fills `meaning_vi` when the word has none. */ meaning?: string | null }[];
  label: string | null;
  kind: "manual" | "csv" | "image" | "pdf";
};

/**
 * Saves an import batch: one `sources` row, the new words (+ a `recognize` card each),
 * links every word to the source, and adds the label to the words' tags.
 */
export async function importWords(sb: SupabaseClient, scheduler: Scheduler, input: ImportInput) {
  const now = new Date();
  const label = input.label?.trim() || null;
  const tags = label ? [label] : [];

  const { data: source, error: sourceError } = await sb
    .from("sources")
    .insert({ kind: input.kind, label })
    .select("id")
    .single();
  if (sourceError) throw sourceError;

  const inserted: { id: string }[] = [];
  for (const part of chunk(input.newWords, IN_CHUNK)) {
    const { data, error } = await sb
      .from("words")
      .upsert(
        part.map((w) => ({ ...w, language: "zh", tags })),
        { onConflict: "language,term", ignoreDuplicates: true },
      )
      .select("id");
    if (error) throw error;
    inserted.push(...(data ?? []));
  }

  for (const part of chunk(inserted, IN_CHUNK)) {
    const { error } = await sb.from("cards").insert(
      part.map((w) => {
        const fsrs = scheduler.newCard(now);
        return { word_id: w.id, card_type: "recognize", fsrs, due: fsrs.dueAt };
      }),
    );
    if (error) throw error;
  }

  const promote = (input.promote ?? []).map((p) => p.word);
  const promoted = promote.length
    ? await changeWordStatus(sb, scheduler, promote.map((w) => w.id), "learning", now)
    : null;
  for (const p of input.promote ?? []) {
    const meaning = p.meaning?.trim();
    if (!meaning || p.word.meaning_vi?.trim()) continue;
    const { error } = await sb.from("words").update({ meaning_vi: meaning }).eq("id", p.word.id);
    if (error) throw error;
  }

  const linkIds = [...inserted.map((w) => w.id), ...input.existing.map((w) => w.id), ...promote.map((w) => w.id)];
  for (const part of chunk(linkIds, IN_CHUNK)) {
    const { error } = await sb
      .from("word_sources")
      .upsert(part.map((word_id) => ({ word_id, source_id: source.id })), { ignoreDuplicates: true });
    if (error) throw error;
  }

  if (label) {
    const needTag = [...input.existing, ...promote].filter((w) => !w.tags.includes(label));
    for (const part of chunk(needTag, 10)) {
      const results = await Promise.all(
        part.map((w) => sb.from("words").update({ tags: [...w.tags, label] }).eq("id", w.id)),
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) throw failed.error;
    }
  }

  return {
    sourceId: source.id as string,
    added: inserted.length,
    addedIds: inserted.map((w) => w.id as string),
    tagged: input.existing.length,
    promoted: promoted?.changed ?? 0,
    /** Promoted words AI hasn't enriched yet. */
    promotedIds: promoted?.needEnrich ?? [],
  };
}

export type WordPatch = Partial<
  Pick<Word, "term" | "reading" | "meaning_vi" | "pos" | "level" | "extra" | "note" | "tags">
>;

export async function updateWord(sb: SupabaseClient, id: string, patch: WordPatch) {
  const { data, error } = await sb.from("words").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return data as Word;
}

export async function deleteWord(sb: SupabaseClient, id: string) {
  const { error } = await sb.from("words").delete().eq("id", id);
  if (error) throw error;
}

/** "Học lại từ đầu": back to a single new `recognize` card (history in review_logs and the `write` card are kept). */
export async function resetWordProgress(sb: SupabaseClient, scheduler: Scheduler, wordId: string) {
  const { error: delError } = await sb
    .from("cards")
    .delete()
    .eq("word_id", wordId)
    .neq("card_type", "recognize")
    .neq("card_type", "write"); // Luyện chữ keeps its own schedule (PLAN §11.4).
  if (delError) throw delError;
  const fsrs = scheduler.newCard(new Date());
  const { error } = await sb
    .from("cards")
    .upsert(
      { word_id: wordId, card_type: "recognize", fsrs, due: fsrs.dueAt, suspended: false },
      { onConflict: "word_id,card_type" },
    );
  if (error) throw error;
}

// --- contexts (chunks & examples) ---

export async function fetchContexts(sb: SupabaseClient, wordIds: string[]) {
  const rows: WordContext[] = [];
  for (const part of chunk(wordIds, IN_CHUNK)) {
    const { data, error } = await sb
      .from("contexts")
      .select("*")
      .in("word_id", part)
      .order("created_at");
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  return rows;
}

export type ContextInput = {
  kind: ContextKind;
  text: string;
  reading: string | null;
  translation_vi: string | null;
};

export async function addContext(sb: SupabaseClient, wordId: string, input: ContextInput) {
  const { data, error } = await sb
    .from("contexts")
    .insert({ ...input, word_id: wordId, source: "user" })
    .select("*")
    .single();
  if (error) throw error;
  return data as WordContext;
}

export async function updateContext(sb: SupabaseClient, id: string, input: Partial<ContextInput>) {
  const { data, error } = await sb.from("contexts").update(input).eq("id", id).select("*").single();
  if (error) throw error;
  return data as WordContext;
}

export async function deleteContext(sb: SupabaseClient, id: string) {
  const { error } = await sb.from("contexts").delete().eq("id", id);
  if (error) throw error;
}
