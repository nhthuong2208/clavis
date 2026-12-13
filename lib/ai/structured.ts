import type { z } from "zod";
import { AIError, type AIUsage, type ProviderAdapter, type ProviderCall } from "./types";

/** Pulls the JSON value out of a model answer (tolerates ```json fences and surrounding prose). */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const body = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(body);
  } catch {
    const start = body.search(/[{[]/);
    const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1));
    throw new SyntaxError("Không tìm thấy JSON trong câu trả lời");
  }
}

function describeError(error: unknown) {
  if (error && typeof error === "object" && "issues" in error) {
    const issues = (error as z.ZodError).issues.slice(0, 8);
    return issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
  }
  return error instanceof Error ? error.message : String(error);
}

export type StructuredResult<T> = {
  data: T;
  /** One entry per provider call (the retry adds a second). */
  attempts: AIUsage[];
};

/**
 * Calls the provider, parses JSON, validates with zod; on failure retries once,
 * telling the model what was wrong (PLAN §2.3). Throws AIError("bad_output") after that.
 */
export async function generateStructured<S extends z.ZodType>(
  adapter: ProviderAdapter,
  call: Omit<ProviderCall, "messages" | "schema"> & { user: string; schema: S },
  onAttempt?: (usage: AIUsage) => void | Promise<void>,
): Promise<StructuredResult<z.infer<S>>> {
  const { user, ...rest } = call;
  const messages: ProviderCall["messages"] = [{ role: "user", content: user }];
  const attempts: AIUsage[] = [];
  let lastError = "";

  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await adapter({ ...rest, messages });
    attempts.push(result.usage);
    await onAttempt?.(result.usage);
    try {
      const parsed = call.schema.safeParse(extractJson(result.text));
      if (parsed.success) return { data: parsed.data as z.infer<S>, attempts };
      lastError = describeError(parsed.error);
    } catch (e) {
      lastError = describeError(e);
    }
    if (result.truncated) lastError = `câu trả lời bị cắt giữa chừng (${lastError})`;
    messages.push(
      { role: "assistant", content: result.text || "(trống)" },
      {
        role: "user",
        content: `Câu trả lời trên không hợp lệ: ${lastError}. Hãy trả lời lại, CHỈ một JSON đúng schema, không kèm giải thích.`,
      },
    );
  }
  throw new AIError(`AI trả về dữ liệu không đúng định dạng: ${lastError}`, "bad_output");
}
