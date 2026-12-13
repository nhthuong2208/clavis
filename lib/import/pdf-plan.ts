/** Pure helpers for PDF import planning (PLAN §4.1, source 3). */

export const PDF_MODES = ["auto", "text", "image"] as const;
export type PdfMode = (typeof PDF_MODES)[number];

export const PDF_MODE_LABEL: Record<PdfMode, string> = {
  auto: "Tự động",
  text: "Chỉ text",
  image: "Đọc như ảnh",
};

/** A page with at least this many Han characters of extractable text is sent as text in auto mode. */
export const MIN_HAN_FOR_TEXT = 8;

export function countHan(text: string) {
  return text.match(/\p{Script=Han}/gu)?.length ?? 0;
}

export type PageText = { page: number; text: string };

/** Splits pages into those sent as text and those rendered and sent to vision. */
export function planPages(pages: PageText[], mode: PdfMode) {
  if (mode === "text") return { textPages: pages.filter((p) => p.text.trim()), imagePages: [] as number[] };
  if (mode === "image") return { textPages: [] as PageText[], imagePages: pages.map((p) => p.page) };
  const textPages = pages.filter((p) => countHan(p.text) >= MIN_HAN_FOR_TEXT);
  const textSet = new Set(textPages.map((p) => p.page));
  return { textPages, imagePages: pages.map((p) => p.page).filter((n) => !textSet.has(n)) };
}

export type TextBatch = { pages: number[]; text: string };

/** Groups consecutive page texts into batches of about `maxChars` (a long page is split). */
export function batchPageTexts(pages: PageText[], maxChars: number): TextBatch[] {
  const batches: TextBatch[] = [];
  let current: TextBatch | null = null;
  const push = (page: number, text: string) => {
    if (current && current.text.length + text.length + 2 > maxChars) {
      batches.push(current);
      current = null;
    }
    if (!current) current = { pages: [], text: "" };
    if (!current.pages.includes(page)) current.pages.push(page);
    current.text += (current.text ? "\n\n" : "") + text;
  };
  for (const p of pages) {
    const text = p.text.trim();
    if (!text) continue;
    for (let i = 0; i < text.length; i += maxChars) push(p.page, text.slice(i, i + maxChars));
  }
  if (current) batches.push(current);
  return batches;
}

/** Same batching for pasted text (split on blank lines / line breaks where possible). */
export function batchText(text: string, maxChars: number): string[] {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let cur = "";
  for (const line of lines) {
    const pieces = line.length > maxChars ? line.match(new RegExp(`[\\s\\S]{1,${maxChars}}`, "g")) ?? [] : [line];
    for (const piece of pieces) {
      if (cur && cur.length + piece.length + 1 > maxChars) {
        out.push(cur);
        cur = "";
      }
      cur += (cur ? "\n" : "") + piece;
    }
  }
  if (cur.trim()) out.push(cur);
  return out.filter((s) => s.trim());
}

export function formatPages(pages: number[]) {
  if (pages.length === 0) return "";
  const first = pages[0];
  const last = pages[pages.length - 1];
  return first === last ? `Trang ${first}` : `Trang ${first}–${last}`;
}
