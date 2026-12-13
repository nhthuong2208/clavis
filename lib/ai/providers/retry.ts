/** HTTP statuses worth retrying: rate limits and temporary server overload. */
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const DEFAULT_DELAYS_MS = [2_000, 6_000];
const MAX_RETRY_AFTER_MS = 20_000;

/**
 * fetch() with retries on 429/5xx and network errors (like the Anthropic SDK does),
 * honouring Retry-After up to 20 s. Returns the last response when retries run out.
 */
export async function fetchWithRetry(
  url: string,
  init: Omit<RequestInit, "signal">,
  { timeoutMs = 120_000, delaysMs = DEFAULT_DELAYS_MS, sleep = defaultSleep } = {},
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= delaysMs.length;
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      if (last) throw e;
      await sleep(delaysMs[attempt]);
      continue;
    }
    if (!RETRYABLE.has(res.status) || last) return res;
    const retryAfter = Number(res.headers.get("retry-after"));
    await res.body?.cancel().catch(() => undefined);
    await sleep(
      Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, MAX_RETRY_AFTER_MS) : delaysMs[attempt],
    );
  }
}

function defaultSleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
