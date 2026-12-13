import { describe, expect, it } from "vitest";
import { mergeRouting, DEFAULT_AI_ROUTING } from "./defaults";
import { estimateCostUsd, summarizeUsage } from "./pricing";

describe("pricing", () => {
  it("estimates cost from per-1M prices", () => {
    expect(estimateCostUsd("claude-haiku-5-5", 1_000_000, 1_000_000)).toBeCloseTo(0.6);
    expect(estimateCostUsd("unknown-model", 1, 1)).toBeNull();
  });

  it("summarizes usage by model and flags unknown prices", () => {
    const s = summarizeUsage([
      { model: "claude-sonnet-5-5", provider: "anthropic", input_tokens: 500_000, output_tokens: 100_000 },
      { model: "claude-sonnet-5-5", provider: "anthropic", input_tokens: 500_000, output_tokens: 0 },
      { model: "my-model", provider: "openai", input_tokens: 10, output_tokens: 10 },
    ]);
    expect(s.byModel[0]).toMatchObject({ model: "claude-sonnet-5-5", calls: 2, inputTokens: 1_000_000 });
    expect(s.totalUsd).toBeCloseTo(3);
    expect(s.hasUnknown).toBe(true);
  });
});

describe("mergeRouting", () => {
  it("keeps valid stored routes and falls back per task", () => {
    const r = mergeRouting({
      enrich: { provider: "openai", model: "gpt-5-mini" },
      compare: { provider: "nope", model: "x" },
      grade: { provider: "anthropic", model: "bad model name" },
    });
    expect(r.enrich).toEqual({ provider: "openai", model: "gpt-5-mini" });
    expect(r.compare).toEqual(DEFAULT_AI_ROUTING.compare);
    expect(r.grade).toEqual(DEFAULT_AI_ROUTING.grade);
    expect(mergeRouting(null)).toEqual(DEFAULT_AI_ROUTING);
  });
});
