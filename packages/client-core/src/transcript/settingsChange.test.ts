import type { RemoteModelInfo } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import { settingsChangeLabel } from "./settingsChange";

const models: RemoteModelInfo[] = [
  {
    value: "sonnet",
    displayName: "Sonnet",
    description: "",
    resolvedModel: "claude-sonnet-5-5",
  },
];

describe("settingsChangeLabel", () => {
  it("names the new runner and its model", () => {
    expect(
      settingsChangeLabel({
        runner: { from: "Claude Code", to: "Codex" },
        model: { from: "claude-opus-5-5", to: "gpt-5.5" },
      }),
    ).toBe("Switched to Codex · gpt-5.5");
    expect(
      settingsChangeLabel({ runner: { from: "Codex", to: "Claude Code" } }),
    ).toBe("Switched to Claude Code");
  });

  it("names a model the way the picker does", () => {
    expect(
      settingsChangeLabel({ model: { from: null, to: "sonnet" } }, models),
    ).toBe("Model changed to Sonnet 5.5");
    expect(
      settingsChangeLabel({ model: { from: "x", to: "claude-opus-5-5[1m]" } }),
    ).toBe("Model changed to Opus 5.5");
    expect(settingsChangeLabel({ model: { from: "x", to: null } })).toBe(
      "Model changed to Default",
    );
  });

  it("names an effort level, null as the default", () => {
    expect(settingsChangeLabel({ effort: { from: null, to: "high" } })).toBe(
      "Effort changed to High",
    );
    expect(settingsChangeLabel({ effort: { from: "high", to: null } })).toBe(
      "Effort changed to Default",
    );
  });

  it("puts a model and effort change on one line", () => {
    expect(
      settingsChangeLabel(
        {
          model: { from: null, to: "sonnet" },
          effort: { from: null, to: "high" },
        },
        models,
      ),
    ).toBe("Sonnet 5.5 · High effort");
  });

  it("says nothing for an empty change", () => {
    expect(settingsChangeLabel({})).toBeNull();
  });
});
