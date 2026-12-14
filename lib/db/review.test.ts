import { describe, expect, it } from "vitest";
import { DEFAULT_STUDY_SETTINGS, type StudySettings } from "@/lib/settings";
import { Scheduler } from "@/lib/srs/scheduler";
import { fakeSupabase } from "@/lib/test/fake-supabase";
import { loadReviewSession, loadTodayCounts } from "./review";
import { changeWordStatus, undoStatusChange } from "./word-status";

const now = new Date("2026-12-13T10:00:00");
const embeds = { cards: { words: "word_id" }, review_logs: { cards: "card_id" } };

async function setup(settings: Partial<StudySettings> = {}) {
  const scheduler = await Scheduler.create();
  const word = (id: string, status: string, hsk_order: number | null = null) => ({
    id,
    term: id,
    language: "zh",
    status,
    hsk_level: hsk_order ? (hsk_order <= 300 ? "1" : "2") : null,
    hsk_order,
    enriched: false,
    tags: [],
    extra: {},
  });
  const db: Record<string, Record<string, unknown>[]> = {
    words: [
      word("mine", "learning"),
      word("c1", "catalog", 5),
      word("c2", "catalog", 2),
      word("c3", "catalog", 400),
      word("ign", "ignored", 7),
    ],
    cards: [],
    review_logs: [],
    contexts: [],
    settings: [],
  };
  const fresh = scheduler.newCard(new Date(now.getTime() - 60_000));
  db.cards.push({ id: "k1", word_id: "mine", card_type: "recognize", fsrs: fresh, due: fresh.dueAt, suspended: false });
  // A stray (wrongly unsuspended) card of an ignored word must still stay out of the queue.
  db.cards.push({ id: "k2", word_id: "ign", card_type: "recognize", fsrs: fresh, due: fresh.dueAt, suspended: false });
  const sb = fakeSupabase(db, embeds);
  return { sb, db, scheduler, settings: { ...DEFAULT_STUDY_SETTINGS, newPerDay: 3, ...settings } };
}

describe("review queue with the HSK catalog", () => {
  it("never contains catalog or ignored words", async () => {
    const { sb, settings } = await setup({ newWordSource: "imported" });
    const s = await loadReviewSession(sb, settings, now);
    expect(s.queue.map((q) => q.word_id)).toEqual(["mine"]);
    expect(s.roadmapPending).toBe(0);
  });

  it("fills the new-word quota from the roadmap in official order, up to the current level", async () => {
    const { sb, db, scheduler, settings } = await setup({ hskLevel: "1" });
    const counts = await loadTodayCounts(sb, settings, now);
    expect(counts.fresh).toBe(3); // mine + 2 roadmap words (c3 is HSK2)
    expect(counts.totalWords).toBe(1);
    expect(db.words.find((w) => w.id === "c2")!.status).toBe("catalog"); // counting does not promote

    const s = await loadReviewSession(sb, settings, now, { promoteWith: scheduler });
    expect(s.promotedIds).toEqual(["c2", "c1"]);
    expect(s.queue.map((q) => q.word_id)).toEqual(["mine", "c2", "c1"]);
    expect(db.words.find((w) => w.id === "c2")!.status).toBe("learning");

    // Loading again the same day picks nothing new.
    const again = await loadReviewSession(sb, settings, now, { promoteWith: scheduler });
    expect(again.promotedIds).toEqual([]);
  });

  it("'hsk' mode skips own words that are not on the list", async () => {
    const { sb, scheduler, settings } = await setup({ newWordSource: "hsk", hskLevel: "2" });
    const s = await loadReviewSession(sb, settings, now, { promoteWith: scheduler });
    expect(s.queue.map((q) => q.word_id)).toEqual(["c2", "c1", "c3"]);
  });
});

describe("changeWordStatus", () => {
  it("creates cards, suspends them, and undo restores everything", async () => {
    const { sb, db, scheduler } = await setup();
    const known = await changeWordStatus(sb, scheduler, ["c1", "c2"], "known", now);
    expect(known.changed).toBe(2);
    expect(known.needEnrich).toEqual(["c1", "c2"]);
    expect(db.cards.filter((c) => c.word_id === "c1").map((c) => c.card_type)).toEqual(["recognize", "recall"]);

    const off = await changeWordStatus(sb, scheduler, ["c1"], "ignored", now);
    expect(db.cards.filter((c) => c.word_id === "c1").every((c) => c.suspended)).toBe(true);
    await undoStatusChange(sb, off.undo);
    expect(db.cards.filter((c) => c.word_id === "c1").every((c) => !c.suspended)).toBe(true);
    expect(db.words.find((w) => w.id === "c1")!.status).toBe("known");

    await undoStatusChange(sb, known.undo);
    expect(db.cards.filter((c) => c.word_id === "c1" || c.word_id === "c2")).toEqual([]);
    expect(db.words.filter((w) => w.id === "c1" || w.id === "c2").map((w) => w.status)).toEqual(["catalog", "catalog"]);
  });
});
