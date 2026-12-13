import type { Word, WordContext } from "@/lib/db/types";

function csvField(value: string) {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * CSV importable by Anki (2.1.55+ reads the `#` header lines): Front = term,
 * Back = pinyin · Hán Việt · meaning · chunks · examples (HTML), Tags = word tags + "clavis".
 */
export function toAnkiCsv(words: Word[], contexts: WordContext[] = []) {
  const byWord = new Map<string, WordContext[]>();
  for (const c of contexts) byWord.set(c.word_id, [...(byWord.get(c.word_id) ?? []), c]);

  const lines = ["#separator:Comma", "#html:true", "#columns:Front,Back,Tags", "#tags column:3"];
  for (const w of words) {
    const ctx = byWord.get(w.id) ?? [];
    const back: string[] = [];
    if (w.reading) back.push(`<b>${escapeHtml(w.reading)}</b>`);
    const hv = typeof w.extra?.han_viet === "string" ? w.extra.han_viet : "";
    if (hv) back.push(`<i>${escapeHtml(hv)}</i>`);
    if (w.meaning_vi) back.push(escapeHtml(w.meaning_vi));
    const chunks = ctx.filter((c) => c.kind === "chunk");
    if (chunks.length) {
      back.push(chunks.map((c) => `${escapeHtml(c.text)}${c.translation_vi ? ` — ${escapeHtml(c.translation_vi)}` : ""}`).join("<br>"));
    }
    for (const ex of ctx.filter((c) => c.kind === "example").slice(0, 2)) {
      back.push(`${escapeHtml(ex.text)}${ex.translation_vi ? `<br><small>${escapeHtml(ex.translation_vi)}</small>` : ""}`);
    }
    if (w.note) back.push(`<small>💡 ${escapeHtml(w.note)}</small>`);
    const tags = [...w.tags.map((t) => t.trim().replace(/\s+/g, "_")).filter(Boolean), "clavis"].join(" ");
    lines.push([w.term, back.join("<br><br>"), tags].map(csvField).join(","));
  }
  return `${lines.join("\n")}\n`;
}
