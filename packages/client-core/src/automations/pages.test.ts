import type { RemoteAutomationDetail } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import { DEFAULT_GUARDRAILS } from "./format";
import {
  automationPageChanged,
  automationPageInvalid,
  automationPageSummary,
  projectsSummary,
} from "./pages";

const SAVED: RemoteAutomationDetail = {
  id: "a1",
  name: "Triage",
  description: "",
  enabled: true,
  trigger_kind: "schedule",
  cron: "0 9 * * 1-5",
  timezone: "Europe/Amsterdam",
  catch_up: false,
  repo_roots: ["/w/Argus", "/w/conductor", "/w/site"],
  source_ids: [],
  playbook: "# Triage issues\n\nRead them.",
  extra_instructions: "",
  autonomy: null,
  model: null,
  runner: null,
  guardrails: DEFAULT_GUARDRAILS,
};

describe("automation pages", () => {
  it("leaves Schedule unchanged after picking another trigger and back", () => {
    const tried = {
      ...SAVED,
      trigger_kind: "once" as const,
      run_at: "2026-12-15T19:00",
    };
    expect(automationPageChanged("schedule", tried, SAVED)).toBe(true);
    expect(
      automationPageChanged(
        "schedule",
        { ...tried, trigger_kind: "schedule" },
        SAVED,
      ),
    ).toBe(false);
  });

  it("summarises each page", () => {
    expect(automationPageSummary("instructions", SAVED)).toBe("Triage issues");
    expect(automationPageSummary("schedule", SAVED)).toBe("09:00 weekdays");
    expect(automationPageSummary("scope", SAVED)).toBe("Argus, conductor +1");
    expect(automationPageSummary("behaviour", SAVED)).toBe("Inherit");
    expect(
      automationPageSummary("behaviour", { ...SAVED, autonomy: "propose" }),
    ).toBe("Propose");
    expect(automationPageSummary("memory", SAVED, { memoryCount: 3 })).toBe(
      "3 memories",
    );
    expect(projectsSummary([])).toBe("No projects");
  });

  it("marks only the page whose fields changed", () => {
    const draft = { ...SAVED, playbook: "New" };
    expect(automationPageChanged("instructions", draft, SAVED)).toBe(true);
    expect(automationPageChanged("schedule", draft, SAVED)).toBe(false);
    expect(
      automationPageChanged("scope", { ...SAVED, source_ids: ["gh"] }, SAVED),
    ).toBe(true);
  });

  it("flags an empty playbook or a broken trigger", () => {
    expect(
      automationPageInvalid("instructions", { ...SAVED, playbook: " " }),
    ).toBe(true);
    expect(automationPageInvalid("schedule", { ...SAVED, cron: "nope" })).toBe(
      true,
    );
    expect(automationPageInvalid("scope", { ...SAVED, cron: "nope" })).toBe(
      false,
    );
  });
});
