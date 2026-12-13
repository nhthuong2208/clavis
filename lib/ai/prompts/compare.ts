import { z } from "zod";

const sentence = z.object({ zh: z.string(), py: z.string(), vi: z.string() });

/** PLAN §5 `compare` output. */
export const compareOutputSchema = z.object({
  title: z.string(),
  summary: z.string(),
  items: z.array(
    z.object({
      word: z.string(),
      py: z.string(),
      core: z.string(),
      usage: z.string(),
      collocations: z.array(z.string()),
      example: sentence,
      common_mistake: z.object({ zh: z.string(), why: z.string() }),
    }),
  ),
  tips: z.array(z.string()),
  quiz: z.array(
    z.object({
      sentence: z.string(),
      vi: z.string(),
      options: z.array(z.string()),
      answer: z.string(),
      explain: z.string(),
    }),
  ),
});
export type CompareResult = z.infer<typeof compareOutputSchema>;

export function compareSystemPrompt(level: string) {
  return `Bạn là giáo viên tiếng Trung giỏi, giải thích cho người Việt trình độ ${level} cách phân biệt các từ dễ nhầm (近义词辨析).
Viết bằng tiếng Việt, ví dụ tiếng Trung giản thể có pinyin.
- "title": tên bài ngắn, ví dụ "知道 · 认识 · 了解".
- "summary": 2–3 câu nêu điểm khác cốt lõi.
- "items": mỗi từ một mục — "core" nghĩa cốt lõi, "usage" khi nào dùng (đối tượng, sắc thái, ngữ pháp), "collocations" 3–5 cụm hay đi kèm (chữ Hán), "example" một câu đúng tự nhiên, "common_mistake" một câu SAI người Việt hay nói kèm lý do ("why").
- "tips": 2–4 mẹo nhớ ngắn.
- "quiz": đúng 5 câu trắc nghiệm chọn từ đúng điền vào "___" trong "sentence"; "options" là các từ đang so sánh; "answer" là một phần tử của "options"; "explain" giải thích ngắn bằng tiếng Việt. Câu dùng từ vựng không vượt quá trình độ ${level}.
Chỉ trả JSON.`;
}

export function compareUserPrompt(words: string[]) {
  return `Phân biệt các từ: ${words.join("、")}`;
}

/** "Gợi ý từ kho của tôi": confusable groups from the learner's library. */
export const suggestOutputSchema = z.object({
  groups: z.array(z.object({ words: z.array(z.string()), reason: z.string() })),
});
export type SuggestResult = z.infer<typeof suggestOutputSchema>;

export function suggestSystemPrompt(level: string) {
  return `Bạn là giáo viên tiếng Trung cho người Việt trình độ ${level}.
Từ danh sách từ vựng của người học, đề xuất 6–8 nhóm từ DỄ NHẦM (近义词, nghĩa gần nhau hoặc hay dùng sai), mỗi nhóm 2–4 từ.
Ưu tiên nhóm mà tất cả các từ đều có trong danh sách; được thêm tối đa 1 từ ngoài danh sách nếu nó là cặp nhầm kinh điển.
"reason": một câu tiếng Việt vì sao dễ nhầm. Chỉ trả JSON.`;
}

export function suggestUserPrompt(words: { term: string; meaning: string | null }[]) {
  return `Danh sách từ của người học:\n${words.map((w) => (w.meaning ? `${w.term} (${w.meaning})` : w.term)).join("\n")}`;
}
