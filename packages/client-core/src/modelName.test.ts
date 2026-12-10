import type { RemoteModelInfo } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import { modelLabelFor, prettyModelName, shortModelName } from "./modelName";

// Same cases as ArgusCore's ModelNameTests.
describe("model name", () => {
  it("reads a Claude model id as its family and version", () => {
    expect(prettyModelName("claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(prettyModelName("claude-opus-4-7[1m]")).toBe("Claude Opus 4.7");
    expect(prettyModelName("claude-sonnet-4-5-20250929")).toBe(
      "Claude Sonnet 4.5",
    );
    expect(prettyModelName("claude-opus-5")).toBe("Claude Opus 5");
  });

  it("doesn't guess at anything else", () => {
    expect(prettyModelName("opus")).toBeNull();
    expect(prettyModelName("default")).toBeNull();
    expect(prettyModelName("claude-3-5-sonnet-20241022")).toBeNull();
    expect(prettyModelName("callstack/Apex")).toBeNull();
  });

  it("shows an alias by the model it resolves to, the default included", () => {
    const models: RemoteModelInfo[] = [
      {
        value: "default",
        displayName: "Default (recommended)",
        description: "",
        resolvedModel: "claude-opus-5-5",
      },
      { value: "sonnet", displayName: "Sonnet", description: "" },
    ];
    expect(modelLabelFor(null, models)).toBe("Claude Opus 5.5");
    expect(modelLabelFor("sonnet", models)).toBe("Sonnet");
    expect(modelLabelFor("claude-haiku-4-5", models)).toBe("Claude Haiku 4.5");
    expect(modelLabelFor("custom", models)).toBe("custom");
    expect(modelLabelFor(null, [])).toBeNull();
  });

  it("drops the family beside the runner's mark", () => {
    expect(shortModelName("Claude Opus 5.5")).toBe("Opus 5.5");
    expect(shortModelName("GPT-5.5")).toBe("GPT-5.5");
  });
});
