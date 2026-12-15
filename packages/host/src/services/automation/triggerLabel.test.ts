import { describe, expect, it } from "vitest";
import { runTriggerLabel } from "./triggerLabel";

describe("runTriggerLabel", () => {
  it.each([
    ["manual", "Run Now", null],
    ["manual (remote)", "Run Now", null],
    ["schedule 2026-12-15 09:00", "Scheduled", null],
    ["once 2026-12-15 09:00", "Scheduled", null],
    ["catch-up (due 2026-12-15T08:00:00.000Z)", "Catch-up", null],
    ["assigned acme/app#12", "Assigned", "acme/app#12"],
    ["ci_failed acme/app#7", "CI failed", "acme/app#7"],
    ["new_issue ENG-42", "New issue", "ENG-42"],
    ["3 events", "3 events", null],
    ["slack #triage", "Slack #triage", null],
    ["webhook deploy", "Webhook", null],
    ['Revision requested on "Fix it"', 'Revision requested on "Fix it"', null],
  ])("reads %s", (reason, label, item) => {
    expect(runTriggerLabel(reason)).toEqual({ label, item });
  });
});
