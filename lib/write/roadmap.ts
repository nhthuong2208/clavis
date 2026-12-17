import { HSK_LEVELS, isHskLevel, type HskLevel } from "@/lib/hsk/levels";
import type { WriteSource } from "@/lib/settings";

/**
 * PLAN §11.5 — which words get a new `write` card next: words already being studied
 * (learning / known) without a write card first, then the roadmap from the start level, in
 * HSK 2025 order or in the order of the Excel file (`extra.file_level`, `extra.file_stt`).
 */
export type WriteCandidate = {
  id: string;
  status: string;
  hsk_order: number | null;
  file_level: string | null;
  file_stt: number | null;
  created_at: string;
};

const levelRank = (level: string | null) => (isHskLevel(level) ? HSK_LEVELS.indexOf(level) : -1);

/** Sort key of a word on the chosen roadmap; null = not on it. */
export function roadmapKey(w: WriteCandidate, source: WriteSource): number | null {
  if (source === "hsk") return w.hsk_order;
  const rank = levelRank(w.file_level);
  return rank < 0 ? null : rank * 100_000 + (w.file_stt ?? 99_999);
}

/** True when the word is at or after the start level on the chosen roadmap. */
export function fromStartLevel(w: WriteCandidate, source: WriteSource, start: HskLevel, lastOrderBefore: number) {
  if (source === "hsk") return w.hsk_order !== null && w.hsk_order > lastOrderBefore;
  return levelRank(w.file_level) >= HSK_LEVELS.indexOf(start);
}

const byKey = (source: WriteSource) => (a: WriteCandidate, b: WriteCandidate) => {
  const ka = roadmapKey(a, source);
  const kb = roadmapKey(b, source);
  if (ka !== null && kb !== null && ka !== kb) return ka - kb;
  if (ka === null && kb !== null) return 1;
  if (kb === null && ka !== null) return -1;
  return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
};

/**
 * Next `count` word ids for Luyện chữ. `withCard` = words that already have a write card;
 * ignored words never come in. Catalog words only come from the roadmap (start level onward).
 */
export function pickWriteWords(
  words: WriteCandidate[],
  withCard: Set<string>,
  opts: { source: WriteSource; startLevel: HskLevel; lastOrderBefore: number; count: number },
) {
  if (opts.count <= 0) return [];
  const free = words.filter((w) => !withCard.has(w.id) && w.status !== "ignored");
  const active = free.filter((w) => w.status === "learning" || w.status === "known").sort(byKey(opts.source));
  const roadmap = free
    .filter((w) => w.status === "catalog" && fromStartLevel(w, opts.source, opts.startLevel, opts.lastOrderBefore))
    .sort(byKey(opts.source));
  return [...active, ...roadmap].slice(0, opts.count).map((w) => w.id);
}
