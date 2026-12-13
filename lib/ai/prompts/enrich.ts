import { z } from "zod";

/** Words per enrich request (PLAN §4.1: batches of 8–10). */
export const ENRICH_BATCH_SIZE = 8;
/** Known words sent as vocabulary hints (PLAN §5). */
export const MAX_KNOWN_WORDS = 150;

const pair = z.object({ zh: z.string(), py: z.string(), vi: z.string() });

/** PLAN §5 `enrich` output. Kept free of numeric/string constraints for structured outputs. */
export const enrichOutputSchema = z.object({
  items: z.array(
    z.object({
      term: z.string(),
      reading: z.string(),
      han_viet: z.string(),
      meaning_vi: z.string(),
      pos: z.string(),
      hsk: z.number().int().nullable(),
      chunks: z.array(pair),
      examples: z.array(pair),
      note: z.string(),
    }),
  ),
});

export type EnrichOutput = z.infer<typeof enrichOutputSchema>;
export type EnrichItem = EnrichOutput["items"][number];

export function enrichSystemPrompt(level: string) {
  return `Bạn là trợ lý từ vựng tiếng Trung cho người Việt trình độ ${level}.
Với MỖI từ trong danh sách, điền:
- "term": giữ nguyên đúng như đầu vào.
- "reading": pinyin có dấu thanh, các âm tiết viết liền như trong từ điển (ví dụ "zhùyì"); với chữ đa âm, chọn cách đọc đúng theo nghĩa thường dùng nhất (hoặc theo gợi ý nghĩa nếu có).
- "han_viet": âm Hán Việt, viết thường, mỗi chữ Hán một âm (ví dụ "chú ý").
- "meaning_vi": nghĩa tiếng Việt ngắn gọn, tự nhiên; nếu có "meaning_hint" thì giữ ý đó.
- "pos": loại từ bằng tiếng Việt (danh từ, động từ, tính từ, phó từ, lượng từ, liên từ, giới từ, thành ngữ, cụm từ…).
- "hsk": cấp HSK 3.0 (số 1–9), hoặc null nếu không thuộc HSK.
- "chunks": 3–4 cụm thường dùng (搭配) tự nhiên nhất có chứa từ, mỗi cụm có "zh", "py" (pinyin có dấu, cách nhau theo từ), "vi".
- "examples": 2 câu ví dụ ngắn, đời thường; mỗi câu PHẢI chứa nguyên văn từ đó; chỉ dùng từ vựng không vượt quá trình độ ${level}, ưu tiên dùng các từ người học đã biết; có "zh", "py", "vi".
- "note": 1 câu tiếng Việt về cách dùng hoặc dễ nhầm với từ nào (để trống nếu không có gì đáng chú ý).
Dùng chữ giản thể. Trả về đúng một mục cho mỗi từ, theo thứ tự đầu vào. Chỉ trả JSON.`;
}

export function enrichUserPrompt(words: { term: string; meaning_hint?: string | null }[], knownWords: string[]) {
  const input = words.map((w) => (w.meaning_hint ? { term: w.term, meaning_hint: w.meaning_hint } : { term: w.term }));
  return [
    `Các từ cần bổ sung (JSON):\n${JSON.stringify(input)}`,
    knownWords.length > 0 ? `Các từ người học đã biết (dùng trong câu ví dụ khi tự nhiên): ${knownWords.join("、")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
