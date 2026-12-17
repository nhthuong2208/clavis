import type { SupabaseClient } from "@supabase/supabase-js";
import { FILE_GROUP, HSK_LAST_ORDER, HSK_LEVELS, isHskLevel, type HskLevel, type RoadmapGroup } from "@/lib/hsk/levels";
import { OUTSIDE_HSK_TAG } from "@/lib/import/vocab-merge";
import { HSK_STATE_KEY, orderRoadmap, parseHskState, type HskState } from "@/lib/hsk/state";
import { wordStatus } from "@/lib/srs/status";
import { ACTIVE_STATUSES } from "@/lib/srs/status-change";
import type { Card, Word, WordListStatus } from "./types";
import { chunk, fetchAllRows, IN_CHUNK } from "./words";

export async function loadHskState(sb: SupabaseClient): Promise<HskState> {
  const { data, error } = await sb.from("settings").select("value").eq("key", HSK_STATE_KEY).maybeSingle();
  if (error) throw error;
  return parseHskState(data?.value);
}

export async function saveHskState(sb: SupabaseClient, state: HskState) {
  const { error } = await sb.from("settings").upsert({ key: HSK_STATE_KEY, value: state });
  if (error) throw error;
}

/**
 * PLAN §10.6 — the next `count` catalog words of the roadmap: triage "Không biết" words first,
 * then by official number up to the end of `level` (lower levels left over come first).
 */
export async function pickRoadmapWords(sb: SupabaseClient, level: HskLevel, count: number) {
  if (count <= 0) return [];
  const state = await loadHskState(sb);
  const prioritized: Pick<Word, "id" | "hsk_order">[] = [];
  for (const part of chunk(state.priority, IN_CHUNK)) {
    const { data, error } = await sb.from("words").select("id, hsk_order").eq("status", "catalog").in("id", part);
    if (error) throw error;
    prioritized.push(...(data ?? []));
  }
  const { data, error } = await sb
    .from("words")
    .select("id, hsk_order")
    .eq("status", "catalog")
    .not("hsk_order", "is", null)
    .lte("hsk_order", HSK_LAST_ORDER[level])
    .order("hsk_order")
    .limit(count + prioritized.length);
  if (error) throw error;
  const seen = new Set(prioritized.map((w) => w.id));
  const pool = [...prioritized, ...(data ?? []).filter((w) => !seen.has(w.id))];
  return orderRoadmap(pool, state.priority).slice(0, count).map((w) => w.id);
}

/** Ids of the catalog words of one level ("Đánh dấu cả cấp…"). */
export async function catalogIdsInLevel(sb: SupabaseClient, level: HskLevel) {
  const rows = await fetchAllRows<{ id: string }>((from, to) =>
    sb.from("words").select("id").eq("hsk_level", level).eq("status", "catalog").order("hsk_order").range(from, to),
  );
  return rows.map((r) => r.id);
}

/** Words of one level in official order, with their cards. */
export async function loadLevelWords(sb: SupabaseClient, level: HskLevel) {
  const words = await fetchAllRows<Word>((from, to) =>
    sb.from("words").select("*").eq("hsk_level", level).order("hsk_order").order("id").range(from, to),
  );
  const cards = await fetchAllRows<Card>((from, to) =>
    sb.from("cards").select("*, words!inner(hsk_level)").eq("words.hsk_level", level).order("id").range(from, to),
  );
  return { words, cards };
}

/** Progress buckets of PLAN §10.8 (stacked bar). */
export type LevelBucket = "mastered" | "learning" | "known" | "catalog";
export type LevelProgress = {
  level: RoadmapGroup;
  total: number;
  counts: Record<LevelBucket, number>;
  ignored: number;
};

/**
 * Per-level progress: mastered (S ≥ 21 on both core cards) · learning · known · not studied.
 * Ignored words are counted apart and left out of the total.
 */
export function levelProgress(
  words: { id: string; hsk_level: string | null; status: WordListStatus }[],
  cards: Pick<Card, "word_id" | "card_type" | "fsrs">[],
): LevelProgress[] {
  return HSK_LEVELS.map((level) => groupProgress(level, words.filter((w) => w.hsk_level === level), cards));
}

/** Progress of one group of words (an HSK level, or the words a file added outside the list). */
export function groupProgress(
  group: RoadmapGroup,
  words: { id: string; status: WordListStatus }[],
  cards: Pick<Card, "word_id" | "card_type" | "fsrs">[],
): LevelProgress {
  const byWord = new Map<string, Pick<Card, "word_id" | "card_type" | "fsrs">[]>();
  for (const c of cards) byWord.set(c.word_id, [...(byWord.get(c.word_id) ?? []), c]);
  const p: LevelProgress = { level: group, total: 0, counts: { mastered: 0, learning: 0, known: 0, catalog: 0 }, ignored: 0 };
  for (const w of words) {
    if (w.status === "ignored") {
      p.ignored++;
      continue;
    }
    p.total++;
    if (w.status === "catalog") p.counts.catalog++;
    else if (wordStatus(byWord.get(w.id) ?? []) === "mastered") p.counts.mastered++;
    else p.counts[w.status]++;
  }
  return p;
}

const fileRank = (w: Word) => {
  const level = w.extra?.file_level;
  return (isHskLevel(level) ? HSK_LEVELS.indexOf(level) : 99) * 100_000 + Number(w.extra?.file_stt ?? 99_999);
};

/** PLAN §11.3: words added by a vocabulary file outside the HSK list, in file order, with their cards. */
export async function loadFileGroupWords(sb: SupabaseClient) {
  const words = (
    await fetchAllRows<Word>((from, to) =>
      sb.from("words").select("*").contains("tags", [OUTSIDE_HSK_TAG]).order("id").range(from, to),
    )
  ).sort((a, b) => fileRank(a) - fileRank(b) || a.term.localeCompare(b.term));
  const cards: Card[] = [];
  for (const part of chunk(words.map((w) => w.id), IN_CHUNK)) {
    const { data, error } = await sb.from("cards").select("*").in("word_id", part);
    if (error) throw error;
    cards.push(...((data ?? []) as Card[]));
  }
  return { words, cards };
}

/** Words of an HSK level or of the file group. */
export function loadGroupWords(sb: SupabaseClient, group: RoadmapGroup) {
  return group === FILE_GROUP ? loadFileGroupWords(sb) : loadLevelWords(sb, group);
}

/** Data for the "Lộ trình HSK" page. */
export async function loadHskProgress(sb: SupabaseClient) {
  const [words, cards] = await Promise.all([
    fetchAllRows<{ id: string; hsk_level: string | null; status: WordListStatus }>((from, to) =>
      sb.from("words").select("id, hsk_level, status").not("hsk_level", "is", null).order("id").range(from, to),
    ),
    fetchAllRows<Pick<Card, "word_id" | "card_type" | "fsrs">>((from, to) =>
      sb
        .from("cards")
        .select("word_id, card_type, fsrs, words!inner(hsk_level, status)")
        .in("card_type", ["recognize", "recall"])
        .not("words.hsk_level", "is", null)
        .in("words.status", ACTIVE_STATUSES)
        .order("id")
        .range(from, to),
    ),
  ]);
  const levels = levelProgress(words, cards);
  // The file group (PLAN §11.3) comes after HSK7–9 when a file added words outside the list.
  const file = await loadFileGroupWords(sb);
  if (file.words.length > 0) levels.push(groupProgress(FILE_GROUP, file.words, file.cards));
  return levels;
}

/** "HSK4: 312/1.000 từ" on the Today page: words of the level that are learning or known. */
export async function loadLevelSummary(sb: SupabaseClient, level: HskLevel) {
  const [all, started] = await Promise.all([
    sb.from("words").select("id", { count: "exact", head: true }).eq("hsk_level", level).neq("status", "ignored"),
    sb.from("words").select("id", { count: "exact", head: true }).eq("hsk_level", level).in("status", ACTIVE_STATUSES),
  ]);
  if (all.error) throw all.error;
  if (started.error) throw started.error;
  return { level, total: all.count ?? 0, started: started.count ?? 0 };
}
