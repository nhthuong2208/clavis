import { normalizeTerm } from "@/lib/lang/zh";

export const COMPARE_MIN = 2;
export const COMPARE_MAX = 4;

/** "知道 认识、了解" → ["知道","认识","了解"] (simplified, unique). */
export function parseCompareWords(input: string | string[]): string[] {
  const parts = Array.isArray(input) ? input : input.split(/[\s,，、;；/／|]+/);
  return [...new Set(parts.map((p) => normalizeTerm(p)).filter(Boolean))];
}

export function compareWordsError(words: string[]) {
  if (words.length < COMPARE_MIN) return `Nhập ít nhất ${COMPARE_MIN} từ khác nhau.`;
  if (words.length > COMPARE_MAX) return `Tối đa ${COMPARE_MAX} từ mỗi lần.`;
  return null;
}
