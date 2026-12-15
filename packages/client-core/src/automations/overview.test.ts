// Same strings as ArgusCore's AutomationOverviewModelTests.
import type {
  RemoteAutomationDetail,
  RemoteAutomationRun,
} from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import { DEFAULT_GUARDRAILS } from "./format";
import {
  automationStatusLine,
  runOutcomeText,
  runStrip,
  trackRecordFunnel,
} from "./overview";
import {
  automationRunsWhen,
  automationSentence,
  automationWaitFor,
  cronPhrase,
  sentenceText,
} from "./sentence";

const NOW = new Date(1_800_000_000_000);
const NOW_MS = NOW.getTime();

function run(
  id: string,
  status: RemoteAutomationRun["status"],
  minutesAgo: number,
  extra: Partial<RemoteAutomationRun> = {},
): RemoteAutomationRun {
  const started = NOW_MS - minutesAgo * 60_000;

  return {
    id,
    automation_id: "a1",
    automation_name: "A",
    is_quick: false,
    status,
    trigger_reason: "manual",
    started_at: started,
    finished_at: status === "running" ? null : started + 120_000,
    cost_usd: null,
    error: null,
    unread_report: false,
    host_session_id: null,
    host_agent_id: null,
    ...extra,
  };
}

function automation(enabled = true, next: number | null = null) {
  return { enabled, next_run_at: next };
}

function detail(
  patch: Partial<RemoteAutomationDetail>,
): RemoteAutomationDetail {
  return {
    id: "a1",
    name: "Triage",
    description: "",
    enabled: true,
    trigger_kind: "manual",
    cron: null,
    timezone: null,
    catch_up: false,
    repo_roots: [],
    source_ids: [],
    playbook: "p",
    extra_instructions: "",
    autonomy: null,
    model: null,
    runner: null,
    guardrails: DEFAULT_GUARDRAILS,
    ...patch,
  };
}

describe("automationSentence", () => {
  it("links each setting to its page", () => {
    const triage = detail({
      trigger_kind: "schedule",
      cron: "0 9 * * 1-5",
      repo_roots: ["/w/Argus", "/w/conductor"],
      source_ids: ["github"],
      autonomy: "propose",
    });
    const parts = automationSentence(triage, {
      sourceLabel: () => "GitHub issues",
    });
    expect(sentenceText(parts)).toBe(
      "At 9:00 on weekdays, in Argus and conductor, reads GitHub issues and proposes what's worth doing.",
    );
    expect(parts.flatMap((p) => (p.page ? [p.page] : []))).toEqual([
      "schedule",
      "scope",
      "scope",
      "behaviour",
    ]);
    expect(
      sentenceText(
        automationSentence(triage, {
          tense: "firstRun",
          sourceLabel: () => "GitHub issues",
        }),
      ),
    ).toBe(
      "Its first run will read GitHub issues in Argus and conductor and propose what's worth doing.",
    );
  });

  it("reads signal triggers as when clauses", () => {
    const signal = detail({
      trigger_kind: "signal",
      signal: {
        on: ["assigned"],
        labels: [],
        fire: "each",
        max_runs_per_hour: 6,
      },
    });
    expect(automationRunsWhen(signal)).toBe(
      "Runs when an issue is assigned to you",
    );
    expect(automationWaitFor(signal)).toBe(
      "or wait until an issue is assigned to you",
    );
    expect(sentenceText(automationSentence(signal))).toMatch(
      /^When an issue is assigned to you, with no project, follows its playbook/,
    );
  });

  it("reads a daily signal trigger as a time after its followed events", () => {
    const daily = detail({
      trigger_kind: "signal",
      signal: {
        on: ["thread_reply", "pr_comment"],
        labels: [],
        fire: "daily",
        daily_at: "09:00",
        max_runs_per_hour: 6,
      },
    });
    expect(automationRunsWhen(daily)).toBe(
      "Runs at 9:00 every day, after a followed thread gets a reply or a followed pull request gets a comment",
    );
    expect(automationWaitFor(daily)).toBe(
      "or wait for its first scheduled run",
    );
  });

  it.each([
    ["*/15 * * * *", "Every 15 minutes"],
    ["0 9 * * *", "At 9:00 every day"],
    ["30 14 * * 1", "At 14:30 on Mondays"],
    ["0 8 3 * *", "At 8:00 on the 3rd of each month"],
  ])("reads %s as %s", (cron, phrase) => {
    expect(cronPhrase(cron)).toBe(phrase);
  });
});

describe("automationStatusLine", () => {
  it("prefers running, then paused, then a failed last run", () => {
    const failed = run("f", "failed", 60, { error: "Out of credits\nmore" });
    const running = run("r", "running", 3);
    const on = automation(true, NOW_MS + 3_600_000);
    expect(automationStatusLine(on, null, [failed, running], NOW).text).toBe(
      "Running now · 3m",
    );
    expect(
      automationStatusLine(automation(false), null, [failed], NOW).action,
    ).toEqual({ kind: "turnOn" });
    const line = automationStatusLine(on, null, [failed], NOW);
    expect(line.text).toBe("Last run failed: Out of credits");
    expect(line.action).toEqual({ kind: "openRun", runId: "f" });
    expect(automationStatusLine(on, null, [], NOW).text).toMatch(
      /^Next run today at/,
    );
  });
});

describe("runStrip", () => {
  it("keeps the last thirty, oldest first", () => {
    const runs = Array.from({ length: 32 }, (_, i) =>
      run(`r${i}`, "succeeded", (i + 1) * 60, { cost_usd: 0.5 }),
    );
    runs.push(run("s", "skipped", 0.5));
    const strip = runStrip(runs, NOW);
    expect(strip.bars).toHaveLength(30);
    expect(strip.bars.at(-1)?.id).toBe("s");
    expect(strip.summary).toBe("29 succeeded · 1 skipped · $14.50");
  });
});

describe("runOutcomeText", () => {
  it("reads the report or the reason", () => {
    expect(
      runOutcomeText(
        run("s", "skipped", 1, {
          error: "Skipped — the precheck exited with code 1.\nNo issues",
        }),
      ),
    ).toBe("Skipped: the precheck exited with code 1.");
    expect(
      runOutcomeText(
        run("d", "succeeded", 1, { report_preview: "3 proposals" }),
      ),
    ).toBe("3 proposals");
  });
});

describe("trackRecordFunnel", () => {
  it("counts kept and shows three dismissals", () => {
    expect(trackRecordFunnel(null)).toBeNull();
    const funnel = trackRecordFunnel({
      automation_id: "a1",
      sample: 10,
      accepted: 3,
      auto_started: 1,
      dismissed: 4,
      pending: 0,
      resolved: 1,
      superseded: 0,
      withdrawn: 0,
      merged: 2,
      abandoned: 0,
      reverted: 0,
      acceptance_rate: 0.5,
      dismissals: [1, 2, 3, 4].map((n) => ({ title: `t${n}`, reason: "r" })),
      accepted_notes: [],
    });
    expect(funnel).toMatchObject({ proposed: 10, kept: 5, merged: 2 });
    expect(funnel?.dismissals).toHaveLength(3);
    expect(funnel?.moreDismissals).toBe(1);
  });
});
