import type { z } from "zod";

export const AI_TASKS = ["extract", "enrich", "compare", "drill", "grade", "dialog", "gloss"] as const;
export type AITask = (typeof AI_TASKS)[number];

export const AI_PROVIDERS = ["anthropic", "openai", "gemini"] as const;
export type AIProvider = (typeof AI_PROVIDERS)[number];

export type AIImage = { mediaType: "image/jpeg" | "image/png"; base64: string };

/** What a task asks the router for (PLAN §2.3). */
export type AIRequest<S extends z.ZodType> = {
  task: AITask;
  system: string;
  user: string;
  images?: AIImage[];
  /** Output is parsed as JSON and validated with this schema. */
  schema: S;
  maxTokens?: number;
};

export type AIUsage = { inputTokens: number; outputTokens: number };

/** One provider call: returns raw text (expected to be JSON) + token usage. */
export type ProviderCall = {
  model: string;
  system: string;
  /** Conversation so far; a retry appends the bad answer and a correction. */
  messages: { role: "user" | "assistant"; content: string }[];
  images?: AIImage[];
  schema: z.ZodType;
  maxTokens: number;
};

export type ProviderResult = {
  text: string;
  usage: AIUsage;
  /** True when the model stopped early (max tokens, refusal…). */
  truncated?: boolean;
};

export type ProviderAdapter = (call: ProviderCall) => Promise<ProviderResult>;

/** Error with a message safe to show in the UI (Vietnamese). */
export class AIError extends Error {
  constructor(
    message: string,
    readonly code:
      | "no_key"
      | "bad_output"
      | "provider_error"
      | "rate_limited"
      | "auth"
      | "bad_request" = "provider_error",
  ) {
    super(message);
    this.name = "AIError";
  }
}
