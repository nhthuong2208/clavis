import { describe, expect, it } from "vitest";
import { DEFAULT_STUDY_SETTINGS, type StudySettings } from "@/lib/settings";
import { Rating, Scheduler } from "@/lib/srs/scheduler";
import { fakeSupabase } from "@/lib/test/fake-supabase";
import { loadReviewSession, saveReview, type ReviewItem } from "./review";
import { loadWriteCounts, loadWriteSession } from "./write";

const now = new Date("2026-12-18T10:00:00");
const embeds = { cards: { words: "word_id" }, review_logs: { cards: "card_id" } };

async function setup(settings: Partial<StudySettings> = {}) {
  const scheduler = await Scheduler.create();
  const word = (id: string, status: string, hsk_order: number | null, extra: Record<string, unknown> = {}) => ({
    id,
    term: id,
    language: "zh",
    status,
    hsk_level: hsk_order ? "1" : null,
    hsk_order,
    tags: [],
    extra,
    created_at: "2026-12-01T00:00:00Z",
  });
  const db: Record<string, Record<string, unknown>[]> = {
    words: [
      word("learn", "learning", 50, { file_level: "1", file_stt: 50 }),
      word("cat1", "catalog", 1, { file_level: "1", file_stt: 1 }),
      word("cat2", "catalog", 2, { file_level: "1", file_stt: 2 }),
      word("ign", "ignored", 3),
    ],
    cards: [],
    review_logs: [],
    contexts: [],
    settings: [],
  };
  const fresh = scheduler.newCard(new Date(now.getTime() - 60_000));
  db.cards.push({ id: "rec", word_id: "learn", card_type: "recognize", fsrs: fresh, due: fresh.dueAt, suspended: false });
  const sb = fakeSupabase(db, embeds);
  return {
    sb,
    db,
    scheduler,
    settings: { ...DEFAULT_STUDY_SETTINGS, newPerDay: 5, writeNewPerDay: 2, newWordSource: "imported" as const, ...settings },
  };
}

describe("Luyện chữ queue (PLAN §11.5)", () => {
  it("creates write cards for studied words first, then the roadmap; counting creates nothing", async () => {
    const { sb, db, scheduler, settings } = await setup();
    expect(await loadWriteCounts(sb, settings, now)).toEqual({ due: 0, fresh: 2, done: 0 });
    expect(db.cards.filter((c) => c.card_type === "write")).toHaveLength(0);

    const s = await loadWriteSession(sb, settings, now, { createWith: scheduler });
    expect(s.createdIds).toEqual(["learn", "cat1"]);
    expect(s.queue.map((q) => [q.word_id, q.card_type])).toEqual([
      ["learn", "write"],
      ["cat1", "write"],
    ]);
    // Loading again the same day creates nothing new.
    const again = await loadWriteSession(sb, settings, now, { createWith: scheduler });
    expect(again.createdIds).toEqual([]);
    expect(again.queue).toHaveLength(2);
  });

  it("follows the Excel order when chosen", async () => {
    const { sb, scheduler, settings } = await setup({ writeSource: "file", writeNewPerDay: 3 });
    const s = await loadWriteSession(sb, settings, now, { createWith: scheduler });
    expect(s.createdIds).toEqual(["learn", "cat1", "cat2"]);
  });

  it("keeps write cards out of the review page, and a word is not studied in both on the same day", async () => {
    const { sb, scheduler, settings } = await setup();
    const write = await loadWriteSession(sb, settings, now, { createWith: scheduler });
    const review = await loadReviewSession(sb, settings, now);
    expect(review.queue.map((q) => q.card_type)).toEqual(["recognize"]);

    // Write "learn" today → its recognize card is buried on the review page; the limit isn't used up.
    const item = write.queue.find((q) => q.word_id === "learn") as ReviewItem;
    const outcome = scheduler.review(item.fsrs, Rating.Good, now);
    await saveReview(sb, scheduler, { item, grade: Rating.Good, outcome, durationMs: 1000, now, settings });
    const after = await loadReviewSession(sb, settings, now);
    expect(after.queue).toEqual([]);
    expect(after.reviewsDoneToday).toBe(0);
  });

  it("does not write a word that was reviewed on the review page today", async () => {
    const { sb, scheduler, settings } = await setup({ writeNewPerDay: 1 });
    const review = await loadReviewSession(sb, settings, now);
    const item = review.queue[0];
    const outcome = scheduler.review(item.fsrs, Rating.Good, now);
    await saveReview(sb, scheduler, { item, grade: Rating.Good, outcome, durationMs: 1000, now, settings });
    const write = await loadWriteSession(sb, settings, now, { createWith: scheduler });
    expect(write.queue.map((q) => q.word_id)).toEqual(["cat1"]);
  });
});
