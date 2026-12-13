/**
 * Approximate list prices in USD per 1M tokens, for the monthly estimate in Settings.
 * Unknown models show tokens only. Update when providers change prices.
 */
export const MODEL_PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-haiku-4-5": { input: 1, output: 5 },
};

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const price = MODEL_PRICES[model];
  if (!price) return null;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}

export type UsageRow = { model: string | null; provider: string | null; input_tokens: number | null; output_tokens: number | null };

export type UsageSummary = {
  model: string;
  provider: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
};

/** Groups usage rows by model with an estimated cost (null when the price is unknown). */
export function summarizeUsage(rows: UsageRow[]): { byModel: UsageSummary[]; totalUsd: number; hasUnknown: boolean } {
  const map = new Map<string, UsageSummary>();
  for (const r of rows) {
    const model = r.model ?? "?";
    const s = map.get(model) ?? {
      model,
      provider: r.provider ?? "?",
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    };
    s.calls++;
    s.inputTokens += r.input_tokens ?? 0;
    s.outputTokens += r.output_tokens ?? 0;
    map.set(model, s);
  }
  let totalUsd = 0;
  let hasUnknown = false;
  const byModel = [...map.values()].map((s) => {
    const costUsd = estimateCostUsd(s.model, s.inputTokens, s.outputTokens);
    if (costUsd === null) hasUnknown = true;
    else totalUsd += costUsd;
    return { ...s, costUsd };
  });
  byModel.sort((a, b) => (b.costUsd ?? 0) - (a.costUsd ?? 0) || b.calls - a.calls);
  return { byModel, totalUsd, hasUnknown };
}
