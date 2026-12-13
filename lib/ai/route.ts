import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { getOwner } from "@/lib/auth/session";
import { loadStudySettings, type StudySettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { aiErrorResponse } from "./http";

/**
 * Builds a POST handler for an AI route: owner check (401), body validation (400),
 * then `handler` with the user's Supabase client and study settings; AIError → JSON error.
 */
export function aiPostHandler<B extends z.ZodType>(
  bodySchema: B,
  handler: (ctx: { sb: SupabaseClient; settings: StudySettings; body: z.infer<B> }) => Promise<unknown>,
  failure: string,
) {
  return async function POST(request: Request) {
    if (!(await getOwner())) {
      return Response.json({ error: "Phiên đăng nhập đã hết, hãy đăng nhập lại." }, { status: 401 });
    }
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
    try {
      const sb = await createClient();
      const settings = await loadStudySettings(sb);
      return Response.json(await handler({ sb, settings, body: body.data }));
    } catch (e) {
      return aiErrorResponse(e, failure);
    }
  };
}
