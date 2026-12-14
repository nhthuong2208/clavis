import { z } from "zod";

/** PLAN §10.7: words per `gloss` request. */
export const GLOSS_BATCH_SIZE = 50;

/** Output of the `gloss` task: only a short meaning and the Sino-Vietnamese reading. */
export const glossOutputSchema = z.object({
  items: z.array(z.object({ term: z.string(), meaning_vi: z.string(), han_viet: z.string() })),
});
export type GlossOutput = z.infer<typeof glossOutputSchema>;

export function glossSystemPrompt() {
  return `Bạn là từ điển Trung – Việt ngắn gọn. Với MỖI từ trong danh sách (từ vựng HSK 3.0), trả về:
- "term": giữ nguyên đúng như đầu vào.
- "meaning_vi": nghĩa tiếng Việt phổ biến nhất, ngắn gọn (tối đa khoảng 8 từ; nhiều nghĩa thì cách nhau bằng dấu ";"), theo đúng cách đọc pinyin đã cho.
- "han_viet": âm Hán Việt, viết thường, mỗi chữ Hán một âm (ví dụ "chú ý").
Trả về đúng một mục cho mỗi từ, theo thứ tự đầu vào. Chỉ trả JSON.`;
}

export function glossUserPrompt(words: { term: string; reading: string | null; pos: string | null }[]) {
  const input = words.map((w) => ({ term: w.term, pinyin: w.reading ?? undefined, pos: w.pos ?? undefined }));
  return `Các từ (JSON):\n${JSON.stringify(input)}`;
}
