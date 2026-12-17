import type { SupabaseClient } from "@supabase/supabase-js";
import { enabledCardTypes, type StudySettings } from "@/lib/settings";
import { wordStatus, type WordStatus } from "@/lib/srs/status";
import { dailyReviewCounts, pickOfTheDay, reviewForecast, studyStreak } from "@/lib/stats/today";
import { isHskLevel } from "@/lib/hsk/levels";
import { ACTIVE_STATUSES } from "@/lib/srs/status-change";
import { loadLevelSummary } from "./hsk";
import { loadTodayCounts } from "./review";
import { loadWriteCounts } from "./write";
import type { Card, Word, WordContext } from "./types";
import { fetchAllRows } from "./words";

const DAY = 86_400_000;

export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;

/** Everything the Today page shows (PLAN §4.4). */
export async function loadDashboard(sb: SupabaseClient, settings: StudySettings, now = new Date()) {
  const [counts, cards, logs, recentRes, hsk, write] = await Promise.all([
    loadTodayCounts(sb, settings, now),
    // Only words being studied: catalog / ignored words are left out (PLAN §10.4).
    fetchAllRows<Card>((f, to) =>
      sb
        .from("cards")
        .select("*, words!inner(status)")
        .in("words.status", ACTIVE_STATUSES)
        .neq("card_type", "write") // Luyện chữ has its own counts (PLAN §11.5).
        .order("id")
        .range(f, to),
    ),
    fetchAllRows<{ reviewed_at: string }>((f, to) =>
      sb
        .from("review_logs")
        .select("reviewed_at")
        .gte("reviewed_at", new Date(now.getTime() - 400 * DAY).toISOString())
        .order("id")
        .range(f, to),
    ),
    sb
      .from("words")
      .select("id, term, reading, meaning_vi, created_at")
      .in("status", ACTIVE_STATUSES)
      .order("created_at", { ascending: false })
      .limit(8),
    isHskLevel(settings.hskLevel) ? loadLevelSummary(sb, settings.hskLevel) : null,
    // PLAN §11.5: Luyện chữ cards to do today (its own queue).
    loadWriteCounts(sb, settings, now).catch(() => null),
  ]);
  if (recentRes.error) throw recentRes.error;

  const byWord = new Map<string, Card[]>();
  for (const c of cards) byWord.set(c.word_id, [...(byWord.get(c.word_id) ?? []), c]);
  const status: Record<WordStatus, number> = { new: 0, learning: 0, remembering: 0, mastered: 0 };
  const studied: string[] = [];
  for (const [wordId, wc] of byWord) {
    const s = wordStatus(wc);
    status[s]++;
    if (s !== "new") studied.push(wordId);
  }
  studied.sort();

  const reviewedAt = logs.map((l) => l.reviewed_at);
  const wordOfDayId = pickOfTheDay(studied, now);
  let wordOfDay: { word: Word; contexts: WordContext[] } | null = null;
  if (wordOfDayId) {
    const [{ data: w }, { data: ctx }] = await Promise.all([
      sb.from("words").select("*").eq("id", wordOfDayId).maybeSingle(),
      sb.from("contexts").select("*").eq("word_id", wordOfDayId).order("created_at"),
    ]);
    if (w) wordOfDay = { word: w as Word, contexts: (ctx ?? []) as WordContext[] };
  }

  return {
    counts,
    status,
    streak: studyStreak(reviewedAt, now),
    daily: dailyReviewCounts(reviewedAt, now, 14),
    forecast: reviewForecast(cards, now, 7, enabledCardTypes(settings)),
    recent: (recentRes.data ?? []) as Pick<Word, "id" | "term" | "reading" | "meaning_vi" | "created_at">[],
    wordOfDay,
    /** "HSK4: 312/1.000 từ" (PLAN §10.8); null before the HSK list is seeded. */
    hsk: hsk && hsk.total > 0 ? hsk : null,
    write,
  };
}
