import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { extractJson, generateStructured } from "./structured";
import { AIError, type ProviderAdapter } from "./types";

const schema = z.object({ items: z.array(z.object({ term: z.string() })) });
const base = { model: "m", system: "s", user: "u", schema, maxTokens: 100 };
const usage = { inputTokens: 10, outputTokens: 5 };

describe("extractJson", () => {
  it("parses plain JSON, fenced JSON and JSON wrapped in prose", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Đây là kết quả:\n{"a":[1,2]}\nHết.')).toEqual({ a: [1, 2] });
  });

  it("throws when there is no JSON", () => {
    expect(() => extractJson("không có gì")).toThrow();
  });
});

describe("generateStructured", () => {
  it("returns validated data on the first try", async () => {
    const adapter = vi.fn<ProviderAdapter>().mockResolvedValue({ text: '{"items":[{"term":"注意"}]}', usage });
    const onAttempt = vi.fn();
    const result = await generateStructured(adapter, base, onAttempt);
    expect(result.data.items[0].term).toBe("注意");
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(onAttempt).toHaveBeenCalledWith(usage);
  });

  it("retries once with the validation error, then succeeds", async () => {
    const adapter = vi
      .fn<ProviderAdapter>()
      .mockResolvedValueOnce({ text: '{"items":[{"word":"注意"}]}', usage })
      .mockResolvedValueOnce({ text: '{"items":[{"term":"注意"}]}', usage });
    const result = await generateStructured(adapter, base);
    expect(result.data.items).toHaveLength(1);
    expect(result.attempts).toHaveLength(2);
    const retry = adapter.mock.calls[1][0].messages;
    expect(retry).toHaveLength(3);
    expect(retry[1].role).toBe("assistant");
    expect(retry[2].content).toMatch(/items\.0\.term/);
  });

  it("gives up after the retry with a bad_output AIError", async () => {
    const adapter = vi.fn<ProviderAdapter>().mockResolvedValue({ text: "xin lỗi", usage });
    await expect(generateStructured(adapter, base)).rejects.toSatisfy(
      (e) => e instanceof AIError && e.code === "bad_output",
    );
    expect(adapter).toHaveBeenCalledTimes(2);
  });

  it("does not retry provider errors", async () => {
    const adapter = vi.fn<ProviderAdapter>().mockRejectedValue(new AIError("no key", "no_key"));
    await expect(generateStructured(adapter, base)).rejects.toThrow("no key");
    expect(adapter).toHaveBeenCalledTimes(1);
  });
});
