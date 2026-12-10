import { describe, expect, it } from "vitest";
import { argusLink } from "./argusLink";

describe("argusLink", () => {
  it("builds the routing doc's paths", () => {
    expect(argusLink.agent("s1", "a1")).toBe("argus://sessions/s1/agents/a1");
    expect(argusLink.session("s1")).toBe("argus://sessions/s1/agents");
    expect(argusLink.run("a1", "r1")).toBe("argus://automations/a1/runs/r1");
    expect(argusLink.automation("a1")).toBe("argus://automations/a1");
    expect(argusLink.teammate("t1")).toBe("argus://teammates/t1");
  });

  it("escapes ids", () => {
    expect(argusLink.teammate("a/b c")).toBe("argus://teammates/a%2Fb%20c");
  });
});
