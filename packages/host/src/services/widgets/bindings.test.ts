import { describe, expect, it } from "vitest";
import { resolveText, resolveValue } from "./bindings";

const NOW = Date.parse("2026-12-19T12:00:00Z");
const data = {
  repo: "argus",
  prs: [
    { title: "A", checks: "SUCCESS", cost: 2 },
    { title: "B", checks: "FAILURE", cost: 3.5 },
  ],
  rate: 0.996,
  spend: 42.3,
  release: "2026-12-22T12:00:00Z",
};

describe("bindings", () => {
  it("keeps a lone binding's type", () => {
    expect(resolveValue("{{ prs.length }}", data)).toBe(2);
    expect(resolveValue("{{ prs }}", data)).toBe(data.prs);
    expect(resolveValue("{{ prs[1].title }}", data)).toBe("B");
  });

  it("fills text around bindings", () => {
    expect(
      resolveText("{{ repo }} · {{ prs | count }} PRs to review", data),
    ).toBe("argus · 2 PRs to review");
  });

  it("applies filters in order", () => {
    expect(resolveText("{{ rate | percent }}", data)).toBe("99.6%");
    expect(resolveText("{{ spend | money }}", data)).toBe("$42");
    expect(resolveValue("{{ prs | where:checks=failure | count }}", data)).toBe(
      1,
    );
    expect(resolveValue("{{ prs | sum:cost }}", data)).toBe(5.5);
    expect(resolveText("{{ missing | default:none }}", data)).toBe("none");
    expect(resolveValue("{{ release | days }}", data, NOW)).toBe(3);
    expect(resolveText("{{ release | date }}", data, NOW)).toMatch(
      /^Dec 2[23]$/,
    );
  });

  it("reads a missing path as empty", () => {
    expect(resolveText("[{{ nope.deeper }}]", data)).toBe("[]");
  });

  it("throws on an unknown filter", () => {
    expect(() => resolveText("{{ repo | shout }}", data)).toThrow();
  });
});
