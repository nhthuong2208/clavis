import similarData from "@/data/chars/similar.json";
import { Rating, State, type Grade, type StoredFsrsCard } from "@/lib/srs/scheduler";

/**
 * PLAN §11.4 — "Luyện chữ" (meaning → characters): the exercise gets harder as the `write`
 * card's stability S grows; it is graded automatically (the learner can change the grade).
 */

export const WRITE_MODES = ["choose", "assemble", "type", "handwrite"] as const;
export type WriteMode = (typeof WRITE_MODES)[number];

export const WRITE_MODE_LABEL: Record<WriteMode, string> = {
  choose: "Chọn chữ",
  assemble: "Ghép chữ",
  type: "Gõ chữ",
  handwrite: "Viết tay",
};

/** Stability thresholds (days) between the modes. */
export const MODE_STABILITY = { assemble: 3, type: 10, handwrite: 30 } as const;

/** New / S < 3 → choose · 3–10 → assemble · 10–30 → type · ≥ 30 → handwrite (type when stroke data is missing). */
export function writeModeFor(card: Pick<StoredFsrsCard, "state" | "stability">, hasStrokes = true): WriteMode {
  if (card.state === State.New) return "choose";
  const s = card.stability;
  if (s < MODE_STABILITY.assemble) return "choose";
  if (s < MODE_STABILITY.type) return "assemble";
  if (s < MODE_STABILITY.handwrite) return "type";
  return hasStrokes ? "handwrite" : "type";
}

/** Answer within this time, with no mistake → Easy. */
export const FAST_MS = 8000;

export type Attempt = {
  /** Wrong choices / tiles / submissions / strokes before the answer was right. */
  mistakes: number;
  usedHint: boolean;
  /** "Chịu" or never got it right. */
  gaveUp: boolean;
  ms: number;
};

/** Right first time and fast = Easy · right first time = Good · 1–2 mistakes or a hint = Hard · otherwise Again. */
export function autoGrade(a: Attempt): Grade {
  if (a.gaveUp || a.mistakes >= 3) return Rating.Again;
  if (a.mistakes > 0 || a.usedHint) return Rating.Hard;
  return a.ms < FAST_MS ? Rating.Easy : Rating.Good;
}

// ---------- look-alike distractors (PLAN §11.6, data/chars/similar.json) ----------

export type SimilarMap = Record<string, string[]>;
export const SIMILAR: SimilarMap = similarData as SimilarMap;
const POOL = Object.keys(SIMILAR);

export type Random = () => number;

export function shuffle<T>(items: T[], random: Random = Math.random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Look-alikes of `ch` (most similar first), then random characters so there are always enough. */
function lookAlikes(ch: string, similar: SimilarMap, need: number, random: Random, avoid: Set<string>) {
  const out: string[] = [];
  const add = (c: string) => {
    if (c !== ch && !avoid.has(c) && !out.includes(c)) out.push(c);
  };
  for (const c of similar[ch] ?? []) add(c);
  // Look-alikes of look-alikes before random filler.
  for (const c of similar[ch] ?? []) for (const d of similar[c] ?? []) if (out.length < need * 2) add(d);
  const pool = Object.keys(similar).length ? Object.keys(similar) : POOL;
  for (let tries = 0; out.length < need && tries < need * 50; tries++) add(pool[Math.floor(random() * pool.length)]);
  return out;
}

/**
 * "Chọn chữ": the answer + 3 distractors, shuffled. Single character → look-alike characters;
 * longer words → the same word with one character swapped for a look-alike. Never equal to the answer.
 */
export function chooseOptions(term: string, opts: { similar?: SimilarMap; random?: Random; count?: number } = {}) {
  const { similar = SIMILAR, random = Math.random, count = 4 } = opts;
  const chars = [...term];
  const perPos = chars.map((c) => lookAlikes(c, similar, count, random, new Set()));
  // Positions whose character has real look-alikes first; otherwise random order.
  const order = shuffle(
    chars.map((_, i) => i),
    random,
  ).sort((a, b) => Number(!!similar[chars[b]]?.length) - Number(!!similar[chars[a]]?.length));
  const wrong: string[] = [];
  for (let k = 0; wrong.length < count - 1 && k < count * 3; k++) {
    for (const pos of order) {
      const alt = perPos[pos][k];
      if (!alt) continue;
      const candidate = chars.map((c, i) => (i === pos ? alt : c)).join("");
      if (candidate !== term && !wrong.includes(candidate)) wrong.push(candidate);
      if (wrong.length >= count - 1) break;
    }
  }
  return shuffle([term, ...wrong], random);
}

export const TILE_MIN = 8;
export const TILE_MAX = 12;

/**
 * "Ghép chữ": a grid of 8–12 characters — the word's characters plus look-alike distractors —
 * shuffled. Distractors are never characters of the word itself.
 */
export function assembleTiles(term: string, opts: { similar?: SimilarMap; random?: Random } = {}) {
  const { similar = SIMILAR, random = Math.random } = opts;
  const chars = [...term];
  const own = new Set(chars);
  const size = Math.min(TILE_MAX, Math.max(TILE_MIN, chars.length + 6));
  const need = Math.max(0, size - chars.length);
  const distractors: string[] = [];
  const perChar = chars.map((c) => lookAlikes(c, similar, need, random, own));
  for (let i = 0; distractors.length < need && i < need * 4; i++) {
    const list = perChar[i % chars.length];
    const c = list[Math.floor(i / chars.length)];
    if (c && !distractors.includes(c)) distractors.push(c);
  }
  return shuffle([...chars, ...distractors.slice(0, need)], random);
}

// ---------- confusions (PLAN §11.4: "Theo dõi chữ hay nhầm") ----------

export type Confusion = { right: string; wrong: string; n: number; at: string };
export const MAX_CONFUSIONS = 20;

/** Single-character pairs that differ between the answer and what was picked (待 vs 持). */
export function confusedPairs(answer: string, picked: string) {
  const a = [...answer];
  const p = [...picked];
  if (a.length !== p.length) return [];
  return a.flatMap((c, i) => (c !== p[i] ? [{ right: c, wrong: p[i] }] : []));
}

/** Adds pairs to `extra.confusions` (count + last time), newest first, capped. */
export function withConfusions(existing: unknown, pairs: { right: string; wrong: string }[], now: Date): Confusion[] {
  const list: Confusion[] = Array.isArray(existing)
    ? (existing as Confusion[]).filter((c) => c && typeof c.right === "string" && typeof c.wrong === "string")
    : [];
  for (const p of pairs) {
    const found = list.find((c) => c.right === p.right && c.wrong === p.wrong);
    if (found) {
      found.n += 1;
      found.at = now.toISOString();
    } else list.push({ ...p, n: 1, at: now.toISOString() });
  }
  return list.sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_CONFUSIONS);
}
