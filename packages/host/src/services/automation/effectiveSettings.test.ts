import type { Teammate } from "../teammate/models";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_GUARDRAILS } from "./guardrails";

const teammates = vi.hoisted(() => new Map<string, Partial<Teammate>>());
vi.mock("../teammate/registry", () => ({
  findTeammate: (id: string | null) =>
    id ? ((teammates.get(id) as Teammate | undefined) ?? null) : null,
}));

const { effectiveRunSettings } = await import("./effectiveSettings");

function job(extra: Record<string, unknown> = {}) {
  return {
    teammate_id: "rn",
    runner: null,
    model: null,
    claude_account_id: null,
    guardrails: { ...DEFAULT_GUARDRAILS },
    ...extra,
  };
}

describe("effectiveRunSettings", () => {
  beforeEach(() => {
    teammates.clear();
    teammates.set("rn", {
      runner: "claude-code",
      model: "opus",
      claude_account_id: "work",
      guardrails: {
        ...DEFAULT_GUARDRAILS,
        max_run_minutes: 120,
        retry_other_accounts: !DEFAULT_GUARDRAILS.retry_other_accounts,
        path_denylist: ["infra/**"],
      },
    });
  });

  it("follows a teammate pinned after the job was added", () => {
    const settings = effectiveRunSettings(job());

    expect(settings.claude_account_id).toBe("work");
    expect(settings.runner).toBe("claude-code");
    expect(settings.model).toBe("opus");
    expect(settings.guardrails.max_run_minutes).toBe(120);
    expect(settings.guardrails.retry_other_accounts).toBe(
      !DEFAULT_GUARDRAILS.retry_other_accounts,
    );
    expect(settings.guardrails.path_denylist).toEqual(["infra/**"]);
    expect(settings.from_teammate).toEqual(
      expect.arrayContaining([
        "claude_account_id",
        "runner",
        "model",
        "guardrails.max_run_minutes",
        "guardrails.retry_other_accounts",
        "guardrails.path_denylist",
      ]),
    );
  });

  it("keeps what the job sets itself", () => {
    const settings = effectiveRunSettings(
      job({
        claude_account_id: "home",
        model: "sonnet",
        guardrails: { ...DEFAULT_GUARDRAILS, max_run_minutes: 15 },
      }),
    );

    expect(settings.claude_account_id).toBe("home");
    expect(settings.model).toBe("sonnet");
    expect(settings.guardrails.max_run_minutes).toBe(15);
    expect(settings.from_teammate).not.toContain("claude_account_id");
  });

  it("doesn't carry the teammate's model onto another runner", () => {
    const settings = effectiveRunSettings(job({ runner: "custom:apex" }));

    expect(settings.runner).toBe("custom:apex");
    expect(settings.model).toBeNull();
  });

  it("leaves a standalone automation as it is", () => {
    const settings = effectiveRunSettings(job({ teammate_id: null }));

    expect(settings.claude_account_id).toBeNull();
    expect(settings.from_teammate).toEqual([]);
  });
});
