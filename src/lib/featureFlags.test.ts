import { afterEach, describe, expect, it, vi } from "vitest";
import { isInventoryEnabled } from "./featureFlags";

describe("isInventoryEnabled", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to true when VITE_ENABLE_INVENTORY is unset", () => {
    vi.stubEnv("VITE_ENABLE_INVENTORY", undefined as unknown as string);
    expect(isInventoryEnabled()).toBe(true);
  });

  it("defaults to true when VITE_ENABLE_INVENTORY is empty or whitespace", () => {
    vi.stubEnv("VITE_ENABLE_INVENTORY", "   ");
    expect(isInventoryEnabled()).toBe(true);
  });

  it("returns false for false, FALSE, trimmed false, and 0", () => {
    for (const value of ["false", "FALSE", " false ", "0", " 0 "]) {
      vi.stubEnv("VITE_ENABLE_INVENTORY", value);
      expect(isInventoryEnabled()).toBe(false);
    }
  });

  it("returns true for true, TRUE, 1, or unrecognized values", () => {
    for (const value of ["true", "TRUE", "1", "yes", "anything"]) {
      vi.stubEnv("VITE_ENABLE_INVENTORY", value);
      expect(isInventoryEnabled()).toBe(true);
    }
  });
});
