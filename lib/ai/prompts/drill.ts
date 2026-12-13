import { z } from "zod";

/** Sentences per drill the learner can choose (PLAN §4.3b suggests 5). */
export const DRILL_COUNTS = [3, 5, 8, 10] as const;
export const DEFAULT_DRILL_COUNT = 5;
export const MAX_DRILL_COUNT = 10;

/** PLAN §5 `drill` output. */
const vocab = z.object({ vi: z.string(), zh: z.string(), py: z.string() });

export const drillOutputSchema = z.object({
  items: z.array(z.object({ vi: z.string(), target: z.string(), hint: z.string(), vocab: z.array(vocab) })),
});
export type DrillItem = z.infer<typeof drillOutputSchema>["items"][number];

export type DrillTarget = { term: string; meaning: string | null; chunks: { zh: string; vi: string | null }[] };

export function drillSystemPrompt(level: string, count: number) {
  return `Bạn ra bài luyện dịch Việt → Trung cho người Việt trình độ ${level}.
Viết đúng ${count} câu tiếng Việt TỰ NHIÊN (như người Việt nói hằng ngày, không dịch ngược từ tiếng Trung), tình huống đời thường, mỗi câu nhắm tới MỘT cụm mục tiêu (nếu số từ ít hơn số câu, một từ có thể dùng cho nhiều câu với cụm khác nhau).
- "target": cụm tiếng Trung mục tiêu (giản thể) — ưu tiên dùng các cụm được cung cấp; nếu từ không có cụm, tự chọn một cụm tự nhiên chứa từ đó.
- "vi": câu tiếng Việt để người học dịch; câu dịch đúng phải dùng "target".
- "hint": gợi ý ngắn bằng tiếng Việt (cấu trúc, trật tự từ, hoặc nghĩa của cụm), KHÔNG viết sẵn chữ Hán của đáp án.
- "vocab": 2–5 từ/cụm KHÁC cần để dịch câu mà người học trình độ ${level} có thể chưa biết, mỗi mục {"vi": nghĩa tiếng Việt như trong câu, "zh", "py"}. KHÔNG đưa cụm mục tiêu ("target") hay từ chính của nó vào đây.
Các câu khác nhau về tình huống; độ khó vừa trình độ. Chỉ trả JSON.`;
}

export function drillUserPrompt(targets: DrillTarget[]) {
  return `Từ và cụm mục tiêu (JSON):\n${JSON.stringify(
    targets.map((t) => ({
      term: t.term,
      meaning: t.meaning ?? undefined,
      chunks: t.chunks.map((c) => (c.vi ? `${c.zh} (${c.vi})` : c.zh)),
    })),
  )}`;
}
