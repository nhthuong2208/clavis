import "server-only";
import type { AIProvider } from "./types";

const ENV: Record<AIProvider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
};

/** Server-only: the API key never leaves the server. */
export function getApiKey(provider: AIProvider): string | null {
  return process.env[ENV[provider]]?.trim() || null;
}

/** Which providers have a key configured (booleans only — safe to send to the client). */
export function availableProviders(): Record<AIProvider, boolean> {
  return {
    anthropic: !!getApiKey("anthropic"),
    openai: !!getApiKey("openai"),
    gemini: !!getApiKey("gemini"),
  };
}
