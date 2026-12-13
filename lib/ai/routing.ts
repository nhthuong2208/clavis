import type { SupabaseClient } from "@supabase/supabase-js";
import { aiRoutingSchema, mergeRouting, type AIRouting } from "./defaults";

const KEY = "ai_routing";

/** Reads the task → model table (settings key `ai_routing`), defaults filling any gaps. */
export async function loadAiRouting(sb: SupabaseClient): Promise<AIRouting> {
  const { data, error } = await sb.from("settings").select("value").eq("key", KEY).maybeSingle();
  if (error) throw error;
  return mergeRouting(data?.value);
}

export async function saveAiRouting(sb: SupabaseClient, routing: AIRouting) {
  const value = aiRoutingSchema.parse(routing);
  const { error } = await sb.from("settings").upsert({ key: KEY, value });
  if (error) throw error;
}
