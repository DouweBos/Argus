/** A run Following fired keeps its work inside Argus, whatever its autonomy. */

import type { AutomationEvent } from "./models";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@argus/host/bus", () => ({ emitHostEvent: vi.fn() }));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const {
  createAutomation,
  createRun,
  getAutomation,
  resetAutomationCache,
  updateRun,
} = await import("./manager");
const { automationSessionAutonomy } = await import("./sessionOwner");
const { catchUpLine, followingSection, STAYS_IN_ARGUS } =
  await import("./followPrompt");
const { ReportPoster } = await import("../slack/automations");

let home: string;
let previousHome: string | undefined;

function feedbackDuty() {
  return createAutomation({
    name: "Watch feedback",
    playbook: "# Watch",
    autonomy: "pr",
    report_slack_channel: { id: "C1", name: "reports" },
    trigger: {
      kind: "signal",
      on: ["pr_comment"],
      labels: [],
      fire: "each",
      max_runs_per_hour: 4,
    },
  });
}

const followEvent: AutomationEvent = {
  origin: "follow",
  kind: "pr_comment",
  summary: "pr_comment",
  items: [],
  payload: {},
  received_at: 0,
};

describe("followed runs", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-followed-"));
    process.env.ARGUS_HOME = home;
    resetAutomationCache();
  });

  afterEach(() => {
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
  });

  it("holds the run's session at propose, whatever the automation's rung", () => {
    const automation = feedbackDuty();
    const plain = createRun(automation.id, "running", "manual");
    updateRun(plain.id, { host_session_id: "plain" });
    const followed = createRun(automation.id, "running", "pr_comment");
    updateRun(followed.id, { host_session_id: "followed", followed: true });

    expect(automationSessionAutonomy("plain")?.autonomy).toBe("pr");
    expect(automationSessionAutonomy("followed")?.autonomy).toBe("propose");
  });

  it("tells the run its work stays inside Argus, and to search Slack only with a Slack MCP server", () => {
    const automation = getAutomation(feedbackDuty().id)!;
    automation.follows = [
      {
        id: "f1",
        kind: "pull_request",
        url: "https://github.com/acme/app/pull/12",
        title: "Apple Pay",
        reason: "Added by you",
        feature_terms: ["Apple Pay"],
        parent_id: null,
        via: null,
        added_at: 0,
        ends_at: null,
        ended_at: null,
        unreachable: null,
        ref: { repo: "acme/app", number: 12 },
      },
    ];
    const withMcp = followingSection(automation, [followEvent], {
      slackMcp: true,
      since: 0,
    }).join("\n");
    expect(withMcp).toContain(STAYS_IN_ARGUS);
    expect(withMcp).toContain("Never search or read direct messages");
    const without = followingSection(automation, [], {
      slackMcp: false,
      since: 0,
    }).join("\n");
    expect(without).not.toContain(STAYS_IN_ARGUS);
    expect(without).toContain("feature_mentioned");
  });

  it("marks a catch-up run followed even when it found nothing", async () => {
    const { followedFlags } = await import("./runner");

    expect(followedFlags([], 5)).toEqual({ followed: true, catch_up_since: 5 });
    expect(followedFlags([followEvent], undefined)).toEqual({ followed: true });
    expect(followedFlags([], undefined)).toBeNull();
  });

  it("keeps a catch-up inside Argus, events or not, and searches Slack over its window", () => {
    const automation = getAutomation(feedbackDuty().id)!;
    automation.follows = [
      {
        id: "f1",
        kind: "pull_request",
        url: "https://github.com/acme/app/pull/12",
        title: "Apple Pay",
        reason: "Added by you",
        feature_terms: ["Apple Pay"],
        parent_id: null,
        via: null,
        added_at: 0,
        ends_at: null,
        ended_at: null,
        unreachable: null,
        ref: { repo: "acme/app", number: 12 },
      },
    ];
    const since = Date.UTC(2026, 11, 1);
    const lines = followingSection(automation, [], {
      slackMcp: true,
      since: 0,
      catchUpSince: since,
    }).join("\n");

    expect(lines).toContain(STAYS_IN_ARGUS);
    expect(lines).toContain(catchUpLine(new Date(since).toISOString()));
    expect(lines).toContain(
      `Search Slack with the Slack MCP tools for messages since ${new Date(since).toISOString()}`,
    );
  });

  it("tells the next run which follows ended since the last one", () => {
    const automation = getAutomation(feedbackDuty().id)!;
    const follow = {
      id: "f1",
      kind: "slack_channel" as const,
      url: "https://acme.slack.com/archives/C9",
      title: "#checkout-feedback",
      reason: "Added by you",
      feature_terms: [],
      parent_id: null,
      via: null,
      added_at: 0,
      ends_at: 50,
      ended_at: 50,
      unreachable: null,
      ref: { channel: "C9" },
    };
    automation.follows = [follow];
    const lines = (since: number) =>
      followingSection(automation, [], { slackMcp: false, since }).join("\n");
    expect(lines(10)).toContain("ended since the last run");
    expect(lines(10)).toContain("#checkout-feedback");
    expect(lines(60)).not.toContain("ended since the last run");
  });

  it("never posts a followed run's report to Slack", async () => {
    const automation = feedbackDuty();
    const postMessage = vi.fn().mockResolvedValue(undefined);
    const poster = new ReportPoster({
      api: () => ({ postMessage }),
      automation: () => getAutomation(automation.id),
      onPosted: () => undefined,
      now: () => 10,
    });
    const run = createRun(automation.id, "succeeded", "x");
    const report = { ...run, finished_at: 5, report_markdown: "Done" };
    await poster.runChanged({ ...report, followed: true });
    expect(postMessage).not.toHaveBeenCalled();
    await poster.runChanged(report);
    expect(postMessage).toHaveBeenCalledTimes(1);
  });
});
