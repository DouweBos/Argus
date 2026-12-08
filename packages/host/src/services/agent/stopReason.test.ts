import { describe, expect, it } from "vitest";
import { classifyStop, stderrHint } from "./stopReason";

const exit = {
  code: 1,
  signal: null,
  hint: null,
  diskLow: false,
  limitStalled: false,
};

describe("stopReason", () => {
  it("reads a full disk from stderr", () => {
    expect(
      stderrHint("Error: ENOSPC: no space left on device, write", false),
    ).toBe("disk_full");
    expect(stderrHint("token expired", true)).toBe("auth");
    expect(stderrHint("warming up", false)).toBeNull();
  });

  it("puts a full disk ahead of everything else", () => {
    expect(classifyStop({ ...exit, diskLow: true, limitStalled: true })).toBe(
      "disk_full",
    );
    expect(
      classifyStop({ ...exit, hint: "disk_full", signal: "SIGKILL" }),
    ).toBe("disk_full");
  });

  it("tells limits, sign-outs, kills, crashes and clean exits apart", () => {
    expect(classifyStop({ ...exit, limitStalled: true })).toBe("usage_limit");
    expect(classifyStop({ ...exit, hint: "auth" })).toBe("auth");
    expect(classifyStop({ ...exit, code: 0, signal: "SIGKILL" })).toBe(
      "killed",
    );
    expect(classifyStop({ ...exit, code: 137 })).toBe("killed");
    expect(classifyStop(exit)).toBe("crashed");
    expect(classifyStop({ ...exit, code: 0 })).toBe("exited");
  });
});
