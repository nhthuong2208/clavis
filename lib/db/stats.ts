import type { SupabaseClient } from "@supabase/supabase-js";
import { enabledCardTypes, type StudySettings } from "@/lib/settings";
import { wordStatus, type WordStatus } from "@/lib/srs/status";
import { dailyReviewCounts, pickOfTheDay, reviewForecast, studyStreak } from "@/lib/stats/today";
import { loadTodayCounts } from "./review";
import type { Card, Word, WordContext } from "./types";
import { fetchAllCards, fetchAllRows } from "./words";

const DAY = 86_400_000;

export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;

/** Everything the Today page shows (PLAN §4.4). */
export async function loadDashboard(sb: SupabaseClient, settings: StudySettings, now = new Date()) {
  const [counts, cards, logs, recentRes] = await Promise.all([
    loadTodayCounts(sb, settings, now),
    fetchAllCards(sb) as Promise<Card[]>,
    fetchAllRows<{ reviewed_at: string }>((f, to) =>
      sb
        .from("review_logs")
        .select("reviewed_at")
        .gte("reviewed_at", new Date(now.getTime() - 400 * DAY).toISOString())
        .order("id")
        .range(f, to),
    ),
    sb.from("words").select("id, term, reading, meaning_vi, created_at").order("created_at", { ascending: false }).limit(8),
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
  };
}
