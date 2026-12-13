import { z } from "zod";

export const EXTRACT_MODES = ["focus", "all"] as const;
export type ExtractMode = (typeof EXTRACT_MODES)[number];

export const EXTRACT_MODE_LABEL: Record<ExtractMode, string> = {
  focus: "Chỉ từ trọng tâm (từ mới, tô đậm, có ghi nghĩa)",
  all: "Tất cả từ từ HSK3 trở lên",
};

/** Characters of PDF/pasted text per request (PLAN §4.1). */
export const EXTRACT_TEXT_BATCH = 6000;

/** PLAN §5 `extract` output (no numeric/string constraints: structured outputs). */
export const extractOutputSchema = z.object({
  words: z.array(z.object({ term: z.string(), reading: z.string(), meaning_vi: z.string() })),
});
export type ExtractOutput = z.infer<typeof extractOutputSchema>;

export function extractSystemPrompt(level: string, mode: ExtractMode) {
  const modeRule =
    mode === "focus"
      ? 'Chế độ "focus": chỉ lấy các từ/cụm từ người học đang học — từ mới, từ được tô đậm/gạch chân/đóng khung, từ có ghi nghĩa hoặc pinyin bên cạnh, danh sách từ vựng của bài.'
      : 'Chế độ "all": lấy mọi từ/cụm từ có nghĩa từ cấp HSK3 trở lên (bỏ các từ quá cơ bản như 我, 是, 的, 好).';
  return `Bạn trích xuất từ vựng tiếng Trung cho người Việt trình độ ${level}.
Tài liệu có thể là slide bài học, bài tập, hoặc vở ghi viết tay.
${modeRule}
Bỏ qua số trang, tiêu đề, hướng dẫn làm bài, tên riêng không cần học. Dùng chữ giản thể; mỗi từ chỉ liệt kê một lần.
Nếu tài liệu có ghi nghĩa/pinyin thì giữ nguyên; nếu không thì tự điền chính xác ("reading": pinyin có dấu thanh, "meaning_vi": nghĩa tiếng Việt ngắn gọn).
Nếu không có từ nào phù hợp, trả về danh sách rỗng. Chỉ trả JSON.`;
}

export function extractUserPrompt(input: { text?: string; label?: string }) {
  const where = input.label ? ` (${input.label})` : "";
  return input.text
    ? `Trích xuất từ vựng trong tài liệu sau${where}:\n\n${input.text}`
    : `Trích xuất từ vựng trong ảnh này${where}.`;
}
