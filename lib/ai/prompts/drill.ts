import { z } from "zod";

export const DRILL_SIZE = 5;

/** PLAN §5 `drill` output. */
export const drillOutputSchema = z.object({
  items: z.array(z.object({ vi: z.string(), target: z.string(), hint: z.string() })),
});
export type DrillItem = z.infer<typeof drillOutputSchema>["items"][number];

export type DrillTarget = { term: string; meaning: string | null; chunks: { zh: string; vi: string | null }[] };

export function drillSystemPrompt(level: string) {
  return `Bạn ra bài luyện dịch Việt → Trung cho người Việt trình độ ${level}.
Viết đúng ${DRILL_SIZE} câu tiếng Việt TỰ NHIÊN (như người Việt nói hằng ngày, không dịch ngược từ tiếng Trung), tình huống đời thường, mỗi câu nhắm tới MỘT cụm mục tiêu.
- "target": cụm tiếng Trung mục tiêu (giản thể) — ưu tiên dùng các cụm được cung cấp; nếu từ không có cụm, tự chọn một cụm tự nhiên chứa từ đó.
- "vi": câu tiếng Việt để người học dịch; câu dịch đúng phải dùng "target".
- "hint": gợi ý ngắn bằng tiếng Việt (cấu trúc, trật tự từ, hoặc nghĩa của cụm), KHÔNG viết sẵn chữ Hán của đáp án.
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
