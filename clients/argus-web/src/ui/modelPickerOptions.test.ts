import { describe, expect, it } from "vitest";
import type { RemoteModelInfo, RemoteRunner } from "../lib/protocol";
import { pickerRunners, runnerModelOptions } from "./modelPickerOptions";

const runner = (id: string, extra: Partial<RemoteRunner> = {}): RemoteRunner => ({
  id,
  display_name: id,
  is_custom: false,
  default_model: null,
  models: [],
  ...extra,
});

const own: RemoteModelInfo[] = [
  { value: "opus", displayName: "Opus", description: "Most capable" },
];

describe("model picker options", () => {
  it("offers tabs only with more than one runner installed", () => {
    expect(pickerRunners([runner("claude-code")])).toEqual([]);
    expect(
      pickerRunners([runner("claude-code"), runner("codex", { available: false })]),
    ).toEqual([]);
    expect(pickerRunners([runner("claude-code"), runner("codex")])).toHaveLength(2);
  });

  it("lists the agent's own models on its own runner", () => {
    expect(runnerModelOptions(runner("claude-code"), "claude-code", own)).toEqual([
      { value: "opus", name: "Opus", description: "Most capable" },
    ]);
  });

  it("lists another runner's declared models, else what it reported", () => {
    const declared = runner("codex", {
      models: [{ value: "gpt-5.5", display_name: "GPT-5.5", description: null }],
      reported_models: own,
    });
    expect(runnerModelOptions(declared, "claude-code", own)).toEqual([
      { value: "gpt-5.5", name: "GPT-5.5", description: undefined },
    ]);
    const reported = runner("codex", { reported_models: own });
    expect(runnerModelOptions(reported, "claude-code", [])[0]?.value).toBe("opus");
  });

  it("offers the default model for a runner that lists none", () => {
    expect(runnerModelOptions(runner("codex"), "claude-code", own)).toEqual([
      { value: null, name: "Default" },
    ]);
  });
});
