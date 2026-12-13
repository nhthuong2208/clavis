import { toSimplified } from "@/lib/lang/zh";

/**
 * Card types unlocked after the first `recall` review (PLAN §4.2, cards 3–5):
 * cloze / chunk need a usable context; listen needs nothing but the term.
 */
export const CONTEXT_CARD_TYPES = ["cloze", "chunk", "listen"] as const;
export type ContextCardType = (typeof CONTEXT_CARD_TYPES)[number];

type Ctx = { kind: string; text: string; translation_vi: string | null };

/** Example sentences usable for a cloze card: they must contain the term verbatim. */
export function clozeExamples<T extends Ctx>(term: string, contexts: T[]): T[] {
  return contexts.filter((c) => c.kind === "example" && term.length > 0 && c.text.includes(term));
}

/** Chunks usable for a chunk card: the front shows the Vietnamese, so it must exist. */
export function usableChunks<T extends Ctx>(contexts: T[]): T[] {
  return contexts.filter((c) => c.kind === "chunk" && c.text.trim() && c.translation_vi?.trim());
}

export function qualifyingContextTypes(term: string, contexts: Ctx[]): ContextCardType[] {
  const types: ContextCardType[] = [];
  if (clozeExamples(term, contexts).length > 0) types.push("cloze");
  if (usableChunks(contexts).length > 0) types.push("chunk");
  types.push("listen");
  return types;
}

/** Rotates through the available contexts as the card gets reviewed. */
export function pickContext<T>(list: T[], reps: number): T | null {
  if (list.length === 0) return null;
  return list[Math.abs(reps) % list.length];
}

/** Splits a sentence around every occurrence of the term (for blanking / highlighting). */
export function splitOnTerm(text: string, term: string): string[] {
  return term ? text.split(term) : [text];
}

export const CLOZE_BLANK = "____";

export function maskTerm(text: string, term: string) {
  return splitOnTerm(text, term).join(CLOZE_BLANK);
}

/** Compares typed Chinese ignoring spaces, punctuation and traditional/simplified differences. */
export function sameHan(a: string, b: string) {
  const han = (s: string) => toSimplified(s).replace(/[^\p{Script=Han}〇]/gu, "");
  const x = han(a);
  return x.length > 0 && x === han(b);
}
