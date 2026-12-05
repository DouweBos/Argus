import { describe, expect, it } from "vitest";
import { hostFeatures } from "./hostFeatures";

describe("hostFeatures", () => {
  it("has every Mac feature on a Mac", () => {
    const { platform, ...flags } = hostFeatures("darwin");
    expect(platform).toBe("darwin");
    expect(Object.values(flags).every(Boolean)).toBe(true);
  });

  it.each(["win32", "linux"] as const)("has none on %s", (os) => {
    const { platform, ...flags } = hostFeatures(os);
    expect(platform).toBe(os);
    expect(Object.values(flags).some(Boolean)).toBe(false);
  });
});
