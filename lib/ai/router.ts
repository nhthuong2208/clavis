import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { PROVIDER_LABEL, type RouteConfig } from "./defaults";
import { getApiKey } from "./keys";
import { anthropicAdapter } from "./providers/anthropic";
import { geminiAdapter } from "./providers/gemini";
import { openaiAdapter } from "./providers/openai";
import { loadAiRouting } from "./routing";
import { generateStructured } from "./structured";
import { AIError, type AIProvider, type AIRequest, type ProviderAdapter } from "./types";

/**
 * The only entry point for AI calls (PLAN §2.3): reads the routing table, calls the
 * configured provider/model, validates JSON with zod (one corrective retry) and logs
 * every call to `ai_usage`. Server-only; callers must have run `requireOwner()`.
 */
export async function runAI<S extends z.ZodType>(sb: SupabaseClient, req: AIRequest<S>) {
  const routing = await loadAiRouting(sb);
  const route = routing[req.task];
  const { data } = await callRoute(sb, route, req.task, req);
  return { data, route };
}

/** "Kiểm tra kết nối": a tiny structured request against one provider/model. */
export async function testConnection(sb: SupabaseClient, route: RouteConfig) {
  const started = Date.now();
  await callRoute(sb, route, "test", {
    system: "Bạn là bộ kiểm tra kết nối.",
    user: 'Trả về đúng JSON {"ok": true}.',
    schema: z.object({ ok: z.boolean() }),
    maxTokens: 1024,
  });
  return { ms: Date.now() - started };
}

function adapterFor(provider: AIProvider): ProviderAdapter {
  const key = getApiKey(provider);
  if (!key) {
    throw new AIError(
      `Chưa có API key cho ${PROVIDER_LABEL[provider]}. Thêm biến môi trường trên server rồi deploy lại, hoặc chọn provider khác trong Cài đặt.`,
      "no_key",
    );
  }
  if (provider === "anthropic") return anthropicAdapter(key);
  if (provider === "openai") return openaiAdapter(key);
  return geminiAdapter(key);
}

async function callRoute<S extends z.ZodType>(
  sb: SupabaseClient,
  route: RouteConfig,
  task: string,
  req: Pick<AIRequest<S>, "system" | "user" | "images" | "schema" | "maxTokens">,
) {
  const adapter = adapterFor(route.provider);
  let started = Date.now();
  const timed: ProviderAdapter = async (call) => {
    started = Date.now();
    return adapter(call);
  };
  return generateStructured<S>(
    timed,
    {
      model: route.model,
      system: req.system,
      user: req.user,
      images: req.images,
      schema: req.schema,
      maxTokens: req.maxTokens ?? 16000,
    },
    async (usage) => {
      const { error } = await sb.from("ai_usage").insert({
        task,
        provider: route.provider,
        model: route.model,
        input_tokens: usage.inputTokens,
        output_tokens: usage.outputTokens,
        ms: Date.now() - started,
      });
      if (error) console.error("ai_usage insert failed", error.message);
    },
  );
}
