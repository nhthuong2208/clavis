import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWithRetry } from "./retry";

const res = (status: number, headers: Record<string, string> = {}) => new Response("{}", { status, headers });

describe("fetchWithRetry", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retries 503 then returns the successful response", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(200));
    vi.stubGlobal("fetch", fetchMock);
    const sleep = vi.fn().mockResolvedValue(undefined);
    const r = await fetchWithRetry("https://x", {}, { sleep });
    expect(r.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("honours Retry-After and gives up after the last delay", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(429, { "retry-after": "3" }));
    vi.stubGlobal("fetch", fetchMock);
    const sleep = vi.fn().mockResolvedValue(undefined);
    const r = await fetchWithRetry("https://x", {}, { sleep });
    expect(r.status).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledWith(3000);
  });

  it("does not retry client errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(400));
    vi.stubGlobal("fetch", fetchMock);
    expect((await fetchWithRetry("https://x", {}, { sleep: vi.fn() })).status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
