import type { DrillTarget } from "@/lib/ai/prompts/drill";

export const DRILL_SOURCES = ["recent", "due", "tag", "random"] as const;
export type DrillSource = (typeof DRILL_SOURCES)[number];

export const DRILL_SOURCE_LABEL: Record<DrillSource, string> = {
  recent: "Vừa ôn 3 ngày gần đây",
  due: "Sắp đến hạn",
  tag: "Theo nhãn",
  random: "Ngẫu nhiên",
};

export type DrillCandidate = {
  term: string;
  meaning: string | null;
  chunks: { zh: string; vi: string | null }[];
};

export function shuffle<T>(items: T[], random = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Picks `n` words for a drill, preferring words that already have chunks (PLAN §4.3b). */
export function pickDrillTargets(candidates: DrillCandidate[], n: number, random = Math.random): DrillTarget[] {
  const unique = [...new Map(candidates.map((c) => [c.term, c])).values()];
  const shuffled = shuffle(unique, random);
  const withChunks = shuffled.filter((c) => c.chunks.length > 0);
  const without = shuffled.filter((c) => c.chunks.length === 0);
  return [...withChunks, ...without].slice(0, n).map((c) => ({ ...c, chunks: c.chunks.slice(0, 4) }));
}

const HAN = /\p{Script=Han}/u;

/** Title of a saved drill: source + first Vietnamese sentence — never the target chunks (they are the answers). */
export function drillTitle(source: DrillSource, tag: string | undefined, firstSentence: string) {
  const from = source === "tag" && tag ? `Nhãn “${tag}”` : DRILL_SOURCE_LABEL[source];
  const sentence = firstSentence.length > 60 ? `${firstSentence.slice(0, 57)}…` : firstSentence;
  return `Luyện dịch · ${from} · “${sentence}”`;
}

/** Older drills were titled with their target chunks: hide those so the list doesn't give answers away. */
export function displayDrillTitle(title: string | null) {
  if (!title) return "Luyện dịch";
  return HAN.test(title) && title.startsWith("Luyện dịch · ") && !title.includes("“") ? "Luyện dịch (bài cũ)" : title;
}
