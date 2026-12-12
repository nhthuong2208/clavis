import { afterEach, describe, expect, it, vi } from "vitest";
import { isOwnerEmail } from "./owner";

describe("isOwnerEmail", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("matches case- and whitespace-insensitively", () => {
    vi.stubEnv("APP_OWNER_EMAIL", " Me@Example.com ");
    expect(isOwnerEmail("me@example.com")).toBe(true);
    expect(isOwnerEmail("ME@EXAMPLE.COM")).toBe(true);
  });

  it("rejects other emails and empty input", () => {
    vi.stubEnv("APP_OWNER_EMAIL", "me@example.com");
    expect(isOwnerEmail("you@example.com")).toBe(false);
    expect(isOwnerEmail(undefined)).toBe(false);
    expect(isOwnerEmail("")).toBe(false);
  });

  it("rejects everyone when APP_OWNER_EMAIL is not set", () => {
    vi.stubEnv("APP_OWNER_EMAIL", "");
    expect(isOwnerEmail("")).toBe(false);
    expect(isOwnerEmail("me@example.com")).toBe(false);
  });
});
