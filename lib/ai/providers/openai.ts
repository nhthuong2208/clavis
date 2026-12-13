import "server-only";
import { AIError, type ProviderAdapter } from "../types";
import { fetchWithRetry } from "./retry";
import { readError, withSchemaHint } from "./schema-hint";

/** OpenAI Chat Completions over fetch, JSON mode; schema is described in the prompt. */
export function openaiAdapter(apiKey: string): ProviderAdapter {
  return async ({ model, system, messages, images, schema, maxTokens }) => {
    const chat = [
      { role: "system", content: withSchemaHint(system, schema) },
      ...messages.map((m, i) =>
        i === 0 && images?.length
          ? {
              role: "user",
              content: [
                ...images.map((img) => ({
                  type: "image_url",
                  image_url: { url: `data:${img.mediaType};base64,${img.base64}` },
                })),
                { type: "text", text: m.content },
              ],
            }
          : { role: m.role, content: m.content },
      ),
    ];

    let res: Response;
    try {
      res = await fetchWithRetry("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: chat,
          response_format: { type: "json_object" },
          max_completion_tokens: maxTokens,
        }),
      });
    } catch (e) {
      throw new AIError(`Không kết nối được OpenAI: ${e instanceof Error ? e.message : e}`, "provider_error");
    }
    if (!res.ok) throw statusError("OpenAI", res.status, await readError(res));

    const data = (await res.json()) as {
      choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const choice = data.choices?.[0];
    if (choice?.message?.refusal) throw new AIError("OpenAI từ chối yêu cầu này.", "bad_request");
    return {
      text: choice?.message?.content ?? "",
      usage: { inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 },
      truncated: choice?.finish_reason === "length",
    };
  };
}

export function statusError(provider: string, status: number, message: string) {
  if (status === 401 || status === 403) return new AIError(`API key ${provider} không hợp lệ hoặc không có quyền.`, "auth");
  if (status === 404) return new AIError(`Không tìm thấy model (${provider}): ${message}`, "bad_request");
  if (status === 429) return new AIError(`${provider} đang giới hạn tốc độ hoặc hết hạn mức (429).`, "rate_limited");
  if (status === 503 || status === 502 || status === 504) {
    return new AIError(
      `${provider} đang quá tải (${status}), đã tự thử lại nhưng chưa được. Thử lại sau ít phút, hoặc đổi sang model khác trong Cài đặt.`,
      "rate_limited",
    );
  }
  if (status === 400) return new AIError(`${provider} từ chối request: ${message}`, "bad_request");
  return new AIError(`Lỗi từ ${provider} (${status}): ${message}`, "provider_error");
}
