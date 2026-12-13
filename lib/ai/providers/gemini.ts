import "server-only";
import { AIError, type ProviderAdapter } from "../types";
import { statusError } from "./openai";
import { fetchWithRetry } from "./retry";
import { readError, withSchemaHint } from "./schema-hint";

/** Gemini generateContent over fetch, JSON mime type; schema is described in the prompt. */
export function geminiAdapter(apiKey: string): ProviderAdapter {
  return async ({ model, system, messages, images, schema, maxTokens }) => {
    const contents = messages.map((m, i) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [
        ...(i === 0 && images?.length
          ? images.map((img) => ({ inlineData: { mimeType: img.mediaType, data: img.base64 } }))
          : []),
        { text: m.content },
      ],
    }));

    let res: Response;
    try {
      res = await fetchWithRetry(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: withSchemaHint(system, schema) }] },
            contents,
            generationConfig: { responseMimeType: "application/json", maxOutputTokens: maxTokens },
          }),
        },
      );
    } catch (e) {
      throw new AIError(`Không kết nối được Gemini: ${e instanceof Error ? e.message : e}`, "provider_error");
    }
    if (!res.ok) throw statusError("Gemini", res.status, await readError(res));

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
      promptFeedback?: { blockReason?: string };
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    };
    if (data.promptFeedback?.blockReason) throw new AIError("Gemini chặn yêu cầu này.", "bad_request");
    const candidate = data.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .filter((p) => !p.thought)
      .map((p) => p.text ?? "")
      .join("");
    const u = data.usageMetadata;
    return {
      text,
      usage: {
        inputTokens: u?.promptTokenCount ?? 0,
        outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
      },
      truncated: candidate?.finishReason === "MAX_TOKENS",
    };
  };
}
