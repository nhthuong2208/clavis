import { describe, expect, it } from "vitest";
import { buildTrainingItems, validWeights } from "./optimize";

const log = (card_id: string, day: number, rating: number, state: number | null = 2) => ({
  card_id,
  rating,
  state,
  reviewed_at: new Date(Date.UTC(2026, 11, 1) + day * 86_400_000).toISOString(),
});

describe("buildTrainingItems", () => {
  it("emits one item per review after the first, with day deltas", () => {
    const items = buildTrainingItems([log("a", 3, 3), log("a", 0, 3, 0), log("a", 1, 2)]);
    expect(items).toEqual([
      [
        { rating: 3, deltaT: 0 },
        { rating: 2, deltaT: 1 },
      ],
      [
        { rating: 3, deltaT: 0 },
        { rating: 2, deltaT: 1 },
        { rating: 3, deltaT: 2 },
      ],
    ]);
  });

  it("restarts a history when a card was reset to New", () => {
    const items = buildTrainingItems([log("a", 0, 3, 0), log("a", 2, 3), log("a", 5, 1, 0), log("a", 6, 3)]);
    expect(items.at(-1)).toEqual([
      { rating: 1, deltaT: 0 },
      { rating: 3, deltaT: 1 },
    ]);
  });

  it("ignores single reviews and invalid ratings", () => {
    expect(buildTrainingItems([log("a", 0, 3, 0), log("b", 0, 9, 0), log("b", 1, 3)])).toEqual([]);
  });
});

describe("validWeights", () => {
  it("accepts finite parameter arrays only", () => {
    expect(validWeights(Array(34).fill(0.5))).toBe(true);
    expect(validWeights([1, 2])).toBe(false);
    expect(validWeights([...Array(33).fill(1), Number.NaN])).toBe(false);
  });
});
