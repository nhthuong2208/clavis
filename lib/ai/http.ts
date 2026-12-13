import { AIError } from "./types";

const STATUS: Record<AIError["code"], number> = {
  no_key: 400,
  bad_request: 400,
  auth: 502,
  rate_limited: 429,
  bad_output: 502,
  provider_error: 502,
};

/** JSON error response for AI route handlers (Vietnamese message + code). */
export function aiErrorResponse(e: unknown, fallback: string) {
  if (e instanceof AIError) {
    return Response.json({ error: e.message, code: e.code }, { status: STATUS[e.code] });
  }
  console.error(fallback, e);
  const message = e instanceof Error ? e.message : "Lỗi không xác định";
  return Response.json({ error: `${fallback}: ${message}` }, { status: 500 });
}
