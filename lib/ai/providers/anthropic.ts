import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { AIError, type ProviderAdapter } from "../types";

export function anthropicAdapter(apiKey: string): ProviderAdapter {
  const client = new Anthropic({ apiKey, timeout: 120_000 });

  return async ({ model, system, messages, images, schema, maxTokens }) => {
    const params: Anthropic.MessageParam[] = messages.map((m, i) => {
      if (i === 0 && images?.length) {
        return {
          role: "user",
          content: [
            ...images.map(
              (img): Anthropic.ImageBlockParam => ({
                type: "image",
                source: { type: "base64", media_type: img.mediaType, data: img.base64 },
              }),
            ),
            { type: "text", text: m.content },
          ],
        };
      }
      return { role: m.role, content: m.content };
    });

    try {
      const response = await client.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        messages: params,
        output_config: { format: zodOutputFormat(schema) },
      });
      const text = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");
      if (response.stop_reason === "refusal") {
        throw new AIError("Claude từ chối yêu cầu này.", "bad_request");
      }
      return {
        text,
        usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
        truncated: response.stop_reason === "max_tokens",
      };
    } catch (e) {
      throw toAIError(e);
    }
  };
}

function toAIError(e: unknown): unknown {
  if (e instanceof AIError) return e;
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return new AIError("API key Anthropic không hợp lệ hoặc không có quyền.", "auth");
  }
  if (e instanceof Anthropic.NotFoundError) {
    return new AIError(`Không tìm thấy model (Anthropic): ${e.message}`, "bad_request");
  }
  if (e instanceof Anthropic.RateLimitError) {
    return new AIError("Anthropic đang giới hạn tốc độ (429). Thử lại sau ít phút.", "rate_limited");
  }
  if (e instanceof Anthropic.BadRequestError) {
    return new AIError(`Anthropic từ chối request: ${e.message}`, "bad_request");
  }
  if (e instanceof Anthropic.APIError) {
    return new AIError(`Lỗi từ Anthropic (${e.status ?? "mạng"}): ${e.message}`, "provider_error");
  }
  return e;
}
