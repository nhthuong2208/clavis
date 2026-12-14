import { z } from "zod";
import { AI_PROVIDERS, AI_TASKS, type AIProvider, type AITask } from "./types";

export type RouteConfig = { provider: AIProvider; model: string };
export type AIRouting = Record<AITask, RouteConfig>;

/** PLAN §2.2. Editable in Settings (settings key `ai_routing`). */
export const DEFAULT_AI_ROUTING: AIRouting = {
  extract: { provider: "anthropic", model: "claude-sonnet-5-5" }, // vision
  enrich: { provider: "anthropic", model: "claude-haiku-5-5" }, // many small batches, cheap
  compare: { provider: "anthropic", model: "claude-opus-5-5" }, // needs depth
  drill: { provider: "anthropic", model: "claude-haiku-5-5" },
  grade: { provider: "anthropic", model: "claude-sonnet-5-5" },
  dialog: { provider: "anthropic", model: "claude-sonnet-5-5" },
  gloss: { provider: "anthropic", model: "claude-haiku-5-5" }, // PLAN §10.7: whole HSK list, cheapest model
};

export const TASK_LABEL: Record<AITask, { name: string; hint: string }> = {
  extract: { name: "Trích xuất", hint: "Đọc ảnh/PDF, lọc từ trong văn bản (cần vision)" },
  enrich: { name: "Bổ sung từ", hint: "Pinyin, Hán Việt, cụm, ví dụ — chạy nhiều, nên rẻ" },
  compare: { name: "Phân biệt từ", hint: "Từ dễ nhầm, gợi ý nhóm từ kho — cần model mạnh" },
  drill: { name: "Tạo câu luyện", hint: "Câu dịch Việt → Trung" },
  grade: { name: "Chấm câu dịch", hint: "Chấm điểm, chỉ lỗi dịch từng chữ" },
  dialog: { name: "Hội thoại", hint: "Hội thoại tình huống" },
  gloss: { name: "Dịch nghĩa HSK", hint: "Chỉ nghĩa + Hán Việt cho danh sách HSK, lô 50 từ — nên chọn model rẻ nhất" },
};

export const PROVIDER_LABEL: Record<AIProvider, string> = {
  anthropic: "Anthropic (Claude)",
  openai: "OpenAI",
  gemini: "Google Gemini",
};

/** Suggestions only: any model name can be typed in Settings. */
export const MODEL_SUGGESTIONS: Record<AIProvider, string[]> = {
  anthropic: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"],
  openai: ["gpt-5-mini", "gpt-5"],
  // gemini-2.5-* is closed to new API users (Dec 2026); Google suggests gemini-3.5-flash-lite.
  gemini: ["gemini-3.5-flash-lite"],
};

/** Cheap model used by "Kiểm tra kết nối" when no task routes to that provider. */
export const TEST_MODEL: Record<AIProvider, string> = {
  anthropic: "claude-haiku-5-5",
  openai: "gpt-5-mini",
  gemini: "gemini-3.5-flash-lite",
};

const routeSchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  model: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[\w.:/@-]+$/, "Tên model chỉ gồm chữ, số và . _ - : / @"),
});

export const aiRoutingSchema = z.object(
  Object.fromEntries(AI_TASKS.map((t) => [t, routeSchema])) as Record<AITask, typeof routeSchema>,
);

/** Merges a stored (possibly partial or stale) value over the defaults, per task. */
export function mergeRouting(stored: unknown): AIRouting {
  const result = { ...DEFAULT_AI_ROUTING };
  if (stored && typeof stored === "object") {
    for (const task of AI_TASKS) {
      const parsed = routeSchema.safeParse((stored as Record<string, unknown>)[task]);
      if (parsed.success) result[task] = parsed.data;
    }
  }
  return result;
}
