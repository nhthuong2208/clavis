"use server";

import { z } from "zod";
import { requireOwner } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { testConnection } from "./router";
import { AIError, AI_PROVIDERS } from "./types";

const inputSchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  model: z.string().trim().min(1).max(100).regex(/^[\w.:/@-]+$/),
});

export type TestResult = { ok: true; ms: number } | { ok: false; error: string };

/** "Kiểm tra kết nối" for one provider (sends a tiny request; logged in ai_usage as task "test"). */
export async function testProviderAction(input: { provider: string; model: string }): Promise<TestResult> {
  await requireOwner();
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Provider hoặc tên model không hợp lệ." };
  try {
    const sb = await createClient();
    const { ms } = await testConnection(sb, parsed.data);
    return { ok: true, ms };
  } catch (e) {
    if (e instanceof AIError) return { ok: false, error: e.message };
    console.error("testProviderAction failed", e);
    return { ok: false, error: "Lỗi không xác định khi gọi AI." };
  }
}
