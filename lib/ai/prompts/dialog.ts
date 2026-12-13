import { z } from "zod";

/** PLAN §5 `dialog` output. */
export const dialogOutputSchema = z.object({
  title: z.string(),
  lines: z.array(z.object({ who: z.string(), zh: z.string(), py: z.string(), vi: z.string() })),
  chunks: z.array(z.object({ zh: z.string(), py: z.string(), vi: z.string(), is_new: z.boolean() })),
});
export type DialogResult = z.infer<typeof dialogOutputSchema>;

export const DIALOG_TOPICS = [
  "Đi khám bệnh",
  "Phỏng vấn xin việc",
  "Mua sắm online, đổi trả hàng",
  "Phàn nàn với chủ nhà",
  "Gọi đồ ăn ở nhà hàng",
  "Hỏi đường, đi tàu điện",
  "Rủ bạn đi chơi cuối tuần",
  "Nói chuyện với đồng nghiệp về dự án",
];

export function dialogSystemPrompt(level: string) {
  return `Bạn viết hội thoại tiếng Trung theo tình huống cho người Việt trình độ ${level}.
- 8–12 lượt thoại giữa A và B ("who": "A" hoặc "B"), tự nhiên như người bản xứ nói, giản thể.
- Chủ yếu dùng các từ người học đã biết; thêm 3–5 từ/cụm mới hữu ích cho tình huống (i+1), không quá khó so với trình độ.
- Mỗi lượt có "zh", "py" (pinyin có dấu, tách theo từ), "vi" (dịch tự nhiên).
- "chunks": 5–8 cụm hay trong hội thoại ("zh", "py", "vi"); "is_new": true nếu cụm không thuộc danh sách từ đã biết.
- "title": tên ngắn của hội thoại bằng tiếng Việt.
Chỉ trả JSON.`;
}

/** Earlier dialogues on the same topic: title + first line, so the model writes a different one. */
export type PreviousDialog = { title: string; firstLine: string | null };

export function dialogUserPrompt(topic: string, knownWords: string[], previous: PreviousDialog[] = []) {
  return [
    `Chủ đề: ${topic}`,
    previous.length > 0
      ? `Người học đã có các hội thoại sau cùng chủ đề. Hãy viết một tình huống KHÁC hẳn (bối cảnh, nhân vật, vấn đề, diễn biến và các cụm chính khác), không lặp lại:\n${previous
          .map((p) => `- ${p.title}${p.firstLine ? ` (mở đầu: ${p.firstLine})` : ""}`)
          .join("\n")}`
      : "",
    knownWords.length > 0 ? `Các từ người học đã biết: ${knownWords.join("、")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
