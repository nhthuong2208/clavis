import type { SupabaseClient } from "@supabase/supabase-js";
import { HSK_LAST_ORDER, HSK_LEVELS } from "@/lib/hsk/levels";
import type { StudySettings } from "@/lib/settings";
import { startOfStudyDay } from "@/lib/srs/day";
import { buildQueue } from "@/lib/srs/queue";
import { State, type Scheduler } from "@/lib/srs/scheduler";
import { pickWriteWords, type WriteCandidate } from "@/lib/write/roadmap";
import { withConfusions } from "@/lib/write/exercise";
import type { CardType } from "./types";
import type { ReviewItem } from "./review";
import { chunk, fetchAllRows, IN_CHUNK } from "./words";

/**
 * PLAN §11.4–11.5 — Luyện chữ: `write` cards have their own queue and daily limits.
 * They share the study day with the review page: a word reviewed there today is not written
 * today, and a word written today is buried in the review session (one card per word per day).
 */

type TodayLog = { state: number | null; cards: { word_id: string; card_type: CardType } | null };

export type WriteSessionData = {
  queue: ReviewItem[];
  writeDoneToday: number;
  newDoneToday: number;
  /** Words given a new write card for this session. */
  createdIds: string[];
  /** Words that would get a write card (count only, when not creating). */
  pending: number;
};

const CANDIDATE_COLUMNS =
  "id, status, hsk_order, created_at, file_level:extra->>file_level, file_stt:extra->>file_stt";

type CandidateRow = Omit<WriteCandidate, "file_stt"> & { file_stt: string | number | null };
const toCandidate = (r: CandidateRow): WriteCandidate => ({
  ...r,
  file_stt: r.file_stt === null || r.file_stt === undefined ? null : Number(r.file_stt),
});

/** Next words for Luyện chữ (PLAN §11.5): studied words without a write card, then the roadmap. */
export async function pickWriteRoadmap(sb: SupabaseClient, settings: StudySettings, count: number) {
  if (count <= 0) return [];
  const withCard = new Set(
    (
      await fetchAllRows<{ word_id: string }>((from, to) =>
        sb.from("cards").select("word_id").eq("card_type", "write").order("id").range(from, to),
      )
    ).map((r) => r.word_id),
  );
  const startIdx = HSK_LEVELS.indexOf(settings.writeStartLevel);
  const lastOrderBefore = startIdx > 0 ? HSK_LAST_ORDER[HSK_LEVELS[startIdx - 1]] : 0;
  const opts = { source: settings.writeSource, startLevel: settings.writeStartLevel, lastOrderBefore, count };

  const active = (
    await fetchAllRows<CandidateRow>((from, to) =>
      sb.from("words").select(CANDIDATE_COLUMNS).in("status", ["learning", "known"]).order("id").range(from, to),
    )
  ).map(toCandidate);
  const picked = pickWriteWords(active, withCard, opts);
  if (picked.length >= count) return picked;

  // Roadmap (catalog words), read in order until enough are found.
  const need = { ...opts, count: count - picked.length };
  let catalog: WriteCandidate[] = [];
  if (settings.writeSource === "hsk") {
    for (let after = lastOrderBefore; ; ) {
      const { data, error } = await sb
        .from("words")
        .select(CANDIDATE_COLUMNS)
        .eq("status", "catalog")
        .gt("hsk_order", after)
        .order("hsk_order")
        .limit(500);
      if (error) throw error;
      const rows = ((data ?? []) as unknown as CandidateRow[]).map(toCandidate);
      catalog.push(...rows);
      if (rows.length < 500 || pickWriteWords(catalog, withCard, need).length >= need.count) break;
      after = rows[rows.length - 1].hsk_order ?? after;
    }
  } else {
    catalog = (
      await fetchAllRows<CandidateRow>((from, to) =>
        sb
          .from("words")
          .select(CANDIDATE_COLUMNS)
          .eq("status", "catalog")
          .not("extra->file_level", "is", null)
          .order("id")
          .range(from, to),
      )
    ).map(toCandidate);
  }
  return [...picked, ...pickWriteWords(catalog, withCard, need)];
}

export async function loadWriteSession(
  sb: SupabaseClient,
  settings: StudySettings,
  now = new Date(),
  { createWith }: { createWith?: Scheduler } = {},
): Promise<WriteSessionData> {
  const dayStart = startOfStudyDay(now).toISOString();
  const todayLogs = await fetchAllRows<TodayLog>((from, to) =>
    sb
      .from("review_logs")
      .select("state, cards(word_id, card_type)")
      .gte("reviewed_at", dayStart)
      .order("id")
      .range(from, to),
  );
  const writeLogs = todayLogs.filter((l) => l.cards?.card_type === "write");
  const writeDoneToday = writeLogs.length;
  const newDoneToday = writeLogs.filter((l) => l.state === State.New).length;
  const reviewedTodayWordIds = new Set(todayLogs.map((l) => l.cards?.word_id).filter((id): id is string => !!id));

  const reviewLimit = Math.max(0, settings.writeMaxReviews - writeDoneToday);
  const newLimit = Math.max(0, settings.writeNewPerDay - newDoneToday);

  const base = () =>
    sb
      .from("cards")
      .select("*, words!inner(*)")
      .eq("card_type", "write")
      .eq("suspended", false)
      .neq("words.status", "ignored");
  const { data: due, error: dueError } = await base()
    .neq("fsrs->>state", State.New)
    .lte("due", now.toISOString())
    .order("due")
    .limit(Math.min(2000, reviewLimit + 200));
  if (dueError) throw dueError;
  const { data: fresh, error: freshError } = await base()
    .eq("fsrs->>state", State.New)
    .order("due")
    .limit(newLimit + 50);
  if (freshError) throw freshError;
  const freshItems = (fresh ?? []) as ReviewItem[];

  let createdIds: string[] = [];
  let pending = 0;
  const available = freshItems.filter((f) => !reviewedTodayWordIds.has(f.word_id)).length;
  if (newLimit > available) {
    const picked = (await pickWriteRoadmap(sb, settings, newLimit - available + reviewedTodayWordIds.size)).filter(
      (id) => !reviewedTodayWordIds.has(id),
    );
    const wanted = picked.slice(0, newLimit - available);
    if (wanted.length && createWith) {
      createdIds = await createWriteCards(sb, createWith, wanted, now);
      const { data: added, error } = await base().in("word_id", createdIds);
      if (error) throw error;
      const rank = new Map(createdIds.map((id, i) => [id, i]));
      freshItems.push(...((added ?? []) as ReviewItem[]).sort((a, b) => rank.get(a.word_id)! - rank.get(b.word_id)!));
    } else pending = wanted.length;
  }

  const queue = buildQueue<ReviewItem>({
    due: (due ?? []) as ReviewItem[],
    fresh: newLimit > 0 ? freshItems : [],
    reviewedTodayWordIds,
    newLimit,
    reviewLimit,
  });
  return { queue, writeDoneToday, newDoneToday, createdIds, pending };
}

/** New `write` cards (due now) for these words; returns the word ids that got one. */
export async function createWriteCards(sb: SupabaseClient, scheduler: Scheduler, wordIds: string[], now: Date) {
  const created: string[] = [];
  for (const part of chunk(wordIds, IN_CHUNK)) {
    const rows = part.map((word_id) => {
      const fsrs = scheduler.newCard(now);
      return { word_id, card_type: "write" as const, fsrs, due: fsrs.dueAt, suspended: false };
    });
    const { data, error } = await sb
      .from("cards")
      .upsert(rows, { onConflict: "word_id,card_type", ignoreDuplicates: true })
      .select("word_id");
    if (error) throw error;
    created.push(...(data ?? []).map((r) => r.word_id as string));
  }
  return created;
}

/** Today page: write cards to do (without creating new ones). */
export async function loadWriteCounts(sb: SupabaseClient, settings: StudySettings, now = new Date()) {
  const s = await loadWriteSession(sb, settings, now);
  const fresh = s.queue.filter((q) => q.fsrs.state === State.New).length;
  return { due: s.queue.length - fresh, fresh: fresh + s.pending, done: s.writeDoneToday };
}

/** PLAN §11.4: remembers the characters picked instead of the right ones, in `words.extra.confusions`. */
export async function recordConfusions(
  sb: SupabaseClient,
  wordId: string,
  pairs: { right: string; wrong: string }[],
  now = new Date(),
) {
  if (!pairs.length) return;
  const { data, error } = await sb.from("words").select("extra").eq("id", wordId).single();
  if (error) throw error;
  const extra = (data?.extra ?? {}) as Record<string, unknown>;
  const { error: updateError } = await sb
    .from("words")
    .update({ extra: { ...extra, confusions: withConfusions(extra.confusions, pairs, now) } })
    .eq("id", wordId);
  if (updateError) throw updateError;
}

export type ConfusionWord = ReviewItem["words"];

/** Words with recorded confusions, most confused first (for the "Chữ hay nhầm" session). */
export async function loadConfusionWords(sb: SupabaseClient, limit = 20) {
  const { data, error } = await sb
    .from("words")
    .select("*")
    .not("extra->confusions", "is", null)
    .neq("status", "ignored")
    .limit(500);
  if (error) throw error;
  const words = (data ?? []) as ConfusionWord[];
  const score = (w: ConfusionWord) =>
    ((w.extra?.confusions as { n: number }[] | undefined) ?? []).reduce((n, c) => n + (c.n ?? 0), 0);
  return words
    .filter((w) => score(w) > 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit);
}
