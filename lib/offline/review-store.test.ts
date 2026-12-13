import { describe, expect, it } from "vitest";
import { isNetworkError } from "./review-store";

describe("isNetworkError", () => {
  it("recognises browser / Supabase network failures", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError({ message: "TypeError: Load failed" })).toBe(true);
    expect(isNetworkError(new Error("duplicate key value violates unique constraint"))).toBe(false);
  });
});
