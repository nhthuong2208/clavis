import { z } from "zod";

export const GRADE_VERDICTS = ["natural", "understandable", "wrong"] as const;

/** PLAN §5 `grade` output. */
export const gradeOutputSchema = z.object({
  score: z.number().int(),
  verdict: z.enum(GRADE_VERDICTS),
  corrected: z.string(),
  natural: z.array(z.object({ zh: z.string(), py: z.string() })),
  issues: z.array(z.string()),
  chunks_to_learn: z.array(z.object({ zh: z.string(), py: z.string(), vi: z.string() })),
});
export type GradeResult = z.infer<typeof gradeOutputSchema>;

export const VERDICT_LABEL: Record<GradeResult["verdict"], string> = {
  natural: "Tự nhiên",
  understandable: "Hiểu được",
  wrong: "Sai",
};

export function gradeSystemPrompt(level: string) {
  return `Bạn chấm câu dịch Việt → Trung của người Việt trình độ ${level}. Nhận xét bằng tiếng Việt, thân thiện, cụ thể.
- "score": 0–100.
- "verdict": "natural" (người bản xứ nói vậy), "understandable" (hiểu được nhưng chưa tự nhiên/có lỗi nhỏ), "wrong" (sai nghĩa hoặc sai ngữ pháp nặng).
- "corrected": câu đã sửa, GIỮ SÁT ý và cách diễn đạt của người học, chỉ sửa chỗ sai (nếu câu đã đúng thì chép lại).
- "natural": 1–2 cách nói tự nhiên của người bản xứ, MỖI câu có "zh" và "py" (pinyin có dấu, tách theo từ).
- "issues": danh sách lỗi; ĐẶC BIỆT chỉ rõ chỗ "dịch từng chữ" từ tiếng Việt (trật tự từ, lượng từ, giới từ, bổ ngữ, từ thừa…). Để trống nếu không có lỗi.
- "chunks_to_learn": 2–5 cụm/từ nên học rút ra từ câu đúng tự nhiên ("zh", "py", "vi") — gồm cụm mục tiêu, những chỗ người học dùng sai hoặc bỏ trống, và các cụm hữu ích khác trong câu.
Chấm có xét cụm mục tiêu: dùng cách khác nhưng đúng và tự nhiên vẫn được điểm cao, nhưng nhắc cụm mục tiêu. Chỉ trả JSON.`;
}

export function gradeUserPrompt(input: { vi: string; target: string; answer: string }) {
  return `Câu tiếng Việt: ${input.vi}\nCụm mục tiêu: ${input.target}\nBài dịch của người học: ${input.answer}`;
}
