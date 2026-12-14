import { describe, expect, it } from "vitest";
import { orderRoadmap, parseHskState, withPriority, withTriagePosition } from "./state";

describe("hsk state", () => {
  it("parses missing / broken values to an empty state", () => {
    expect(parseHskState(null)).toEqual({ triage: {}, priority: [] });
    expect(parseHskState({ triage: { "4": "x" } })).toEqual({ triage: {}, priority: [] });
    expect(parseHskState({ triage: { "4": 1200 } })).toEqual({ triage: { "4": 1200 }, priority: [] });
  });

  it("keeps the latest priority first, without duplicates", () => {
    let s = parseHskState({});
    s = withPriority(s, "a", true);
    s = withPriority(s, "b", true);
    s = withPriority(s, "a", true);
    expect(s.priority).toEqual(["a", "b"]);
    expect(withPriority(s, "a", false).priority).toEqual(["b"]);
    expect(withTriagePosition(s, "7-9", 6000).triage).toEqual({ "7-9": 6000 });
  });

  it("orders the roadmap: priority words (oldest first), then official order", () => {
    const words = [
      { id: "x", hsk_order: 1500 },
      { id: "y", hsk_order: 20 },
      { id: "p1", hsk_order: 1900 },
      { id: "p2", hsk_order: 1800 },
    ];
    // p2 marked after p1 → priority list is newest first: ["p2", "p1"].
    expect(orderRoadmap(words, ["p2", "p1"]).map((w) => w.id)).toEqual(["p1", "p2", "y", "x"]);
  });
});
