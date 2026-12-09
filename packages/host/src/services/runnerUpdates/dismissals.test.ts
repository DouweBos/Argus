import { describe, expect, it } from "vitest";
import { isDismissed, withDismissal } from "./dismissals";

describe("isDismissed", () => {
  it("hides the dismissed version", () => {
    expect(isDismissed({ codex: "0.48.1" }, "codex", "0.48.1")).toBe(true);
  });

  it("shows a newer version than the one dismissed", () => {
    expect(isDismissed({ codex: "0.48.1" }, "codex", "0.49.0")).toBe(false);
  });

  it("only applies to the runner it was dismissed for", () => {
    expect(isDismissed({ codex: "0.48.1" }, "claude-code", "0.48.1")).toBe(
      false,
    );
  });
});

describe("withDismissal", () => {
  it("records the version", () => {
    expect(withDismissal({}, "codex", "0.48.1")).toEqual({ codex: "0.48.1" });
  });

  it("never lowers what's remembered", () => {
    const dismissed = { codex: "0.49.0" };
    expect(withDismissal(dismissed, "codex", "0.48.1")).toBe(dismissed);
  });

  it("raises it for a newer version", () => {
    expect(withDismissal({ codex: "0.48.1" }, "codex", "0.49.0")).toEqual({
      codex: "0.49.0",
    });
  });
});
