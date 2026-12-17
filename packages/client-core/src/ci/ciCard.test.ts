import type { CiCardRow, CiRun, CiStatus } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  ciCardPhase,
  ciChecksFold,
  ciProgressLabel,
  ciRowDetail,
  ciRowDuration,
  ciRowsFold,
  ciRunContext,
  ciRunElapsed,
  ciRunGitHubUrl,
  ciUpdatedLabel,
  formatCiElapsed,
  isCapabilityDenied,
  isChecksCardActive,
  isRunCardActive,
  shouldReadCiCard,
} from "./ciCard";

const T0 = Date.parse("2026-12-15T10:00:00Z");
const at = (sec: number) => new Date(T0 + sec * 1000).toISOString();

function run(status: CiStatus, over: Partial<CiRun> = {}): CiRun {
  return {
    id: 42,
    number: 812,
    attempt: 1,
    title: "fix: login loop",
    workflowId: 1,
    workflowName: "CI",
    workflowPath: ".github/workflows/ci.yml",
    event: "push",
    branch: "main",
    headSha: "abc",
    status,
    actor: "octo",
    createdAt: at(0),
    updatedAt: at(300),
    startedAt: at(10),
    url: "https://github.com/o/r/actions/runs/42",
    ...over,
  };
}

function row(status: CiStatus, over: Partial<CiCardRow> = {}): CiCardRow {
  return {
    id: `${status}-${Math.random()}`,
    name: "build",
    status,
    startedAt: null,
    completedAt: null,
    step: null,
    runId: 42,
    jobId: 1,
    url: null,
    description: null,
    workflow: null,
    event: null,
    ...over,
  };
}

const card = (r: CiRun | null, rows: CiCardRow[], unavailable = null) => ({
  repo: "o/r",
  run: r,
  rows,
  unavailable,
  sessionId: null,
});

describe("isRunCardActive", () => {
  it("polls while the run or a job is queued or running", () => {
    expect(isRunCardActive(card(run("in_progress"), []))).toBe(true);
    expect(isRunCardActive(card(run("queued"), []))).toBe(true);
    expect(isRunCardActive(card(run("success"), [row("in_progress")]))).toBe(
      true,
    );
  });

  it("stops once the run finishes or can't be read", () => {
    expect(isRunCardActive(card(run("success"), [row("success")]))).toBe(false);
    expect(isRunCardActive(card(run("failure"), [row("failure")]))).toBe(false);
    expect(
      isRunCardActive({ ...card(null, []), unavailable: "not_found" }),
    ).toBe(false);
    expect(isRunCardActive({ ...card(null, []), unavailable: "no_gh" })).toBe(
      false,
    );
  });
});

describe("isChecksCardActive", () => {
  it("polls while any check is pending", () => {
    const checks = (rows: CiCardRow[]) => ({
      repo: "o/r",
      number: 1,
      headSha: "abc",
      rows,
      unavailable: null,
      sessionId: null,
    });
    expect(isChecksCardActive(checks([row("success"), row("queued")]))).toBe(
      true,
    );
    expect(isChecksCardActive(checks([row("success"), row("failure")]))).toBe(
      false,
    );
  });
});

describe("shouldReadCiCard", () => {
  const base = {
    read: false,
    active: false,
    onScreen: true,
    pageVisible: true,
  };

  it("reads a card once when it first shows", () => {
    expect(shouldReadCiCard(base)).toBe(true);
    expect(shouldReadCiCard({ ...base, read: true })).toBe(false);
  });

  it("keeps reading an active card only while it is visible", () => {
    const active = { ...base, read: true, active: true };
    expect(shouldReadCiCard(active)).toBe(true);
    expect(shouldReadCiCard({ ...active, onScreen: false })).toBe(false);
    expect(shouldReadCiCard({ ...active, pageVisible: false })).toBe(false);
  });
});

describe("elapsed", () => {
  it("formats seconds, minutes and hours", () => {
    expect(formatCiElapsed(12_400)).toBe("12s");
    expect(formatCiElapsed(245_000)).toBe("4m 05s");
    expect(formatCiElapsed(3_720_000)).toBe("1h 02m");
  });

  it("ticks a running run from its start and totals a finished one", () => {
    expect(ciRunElapsed(run("in_progress"), T0 + 70_000)).toBe("1m 00s");
    expect(ciRunElapsed(run("success"), T0 + 900_000)).toBe("4m 50s");
    expect(ciRunElapsed(run("queued"), T0 + 125_000)).toBe("Queued 2m");
    expect(ciRunElapsed(run("queued"), T0 + 5_000)).toBe("Queued");
  });

  it("ticks a running job and has no duration before it starts", () => {
    expect(ciRowDuration(row("queued"), T0)).toBeUndefined();
    expect(
      ciRowDuration(row("in_progress", { startedAt: at(0) }), T0 + 30_000),
    ).toBe("30s");
    expect(
      ciRowDuration(
        row("success", { startedAt: at(0), completedAt: at(90) }),
        T0 + 999_000,
      ),
    ).toBe("1m 30s");
  });
});

describe("row labels", () => {
  it("names a job's step and a check's description", () => {
    expect(
      ciRowDetail(
        row("in_progress", { step: { name: "Build", number: 4, count: 9 } }),
      ),
    ).toBe("Build · step 4 of 9");
    expect(ciRowDetail(row("success", { description: "Preview ready" }))).toBe(
      "Preview ready",
    );
    expect(ciRowDetail(row("queued"))).toBeUndefined();
  });

  it("counts finished jobs", () => {
    expect(
      ciProgressLabel([row("success"), row("in_progress"), row("queued")]),
    ).toBe("1 of 3 jobs done");
    expect(ciProgressLabel([row("failure")], "check")).toBe(
      "1 of 1 check done",
    );
  });

  it("adds a rerun's attempt to the subtitle", () => {
    expect(ciRunContext(run("queued", { attempt: 2 }))).toBe(
      "main · push · attempt 2",
    );
  });
});

describe("ciRowsFold", () => {
  const seven = Array.from({ length: 7 }, () => row("success"));

  it("folds a passed run's jobs behind its summary", () => {
    expect(ciRowsFold("success", seven)).toEqual({
      shown: 0,
      summary: "7 jobs passed",
    });
    expect(ciRowsFold("skipped", seven.slice(0, 1))).toEqual({
      shown: 0,
      summary: "1 job",
    });
  });

  it("shows a failed run's failed jobs and folds the rest", () => {
    const rows = [row("failure"), row("failure"), ...seven];
    expect(ciRowsFold("failure", rows)).toEqual({ shown: 2 });
  });

  it("caps a running run at five rows", () => {
    expect(ciRowsFold("in_progress", seven)).toEqual({ shown: 5 });
  });
});

describe("ciRunGitHubUrl", () => {
  it("prefers the run's url and falls back to the repository", () => {
    expect(ciRunGitHubUrl("o/r", 42, run("success"))).toBe(
      "https://github.com/o/r/actions/runs/42",
    );
    expect(ciRunGitHubUrl("a/b", 7)).toBe(
      "https://github.com/a/b/actions/runs/7",
    );
    expect(ciRunGitHubUrl(null, 7)).toBeNull();
  });
});

describe("ciUpdatedLabel", () => {
  it("says how old the last good read is", () => {
    expect(ciUpdatedLabel(T0, T0 + 20_000)).toBe("Updated just now");
    expect(ciUpdatedLabel(T0, T0 + 190_000)).toBe("Updated 3m ago");
    expect(ciUpdatedLabel(T0, T0 + 2 * 3_600_000)).toBe("Updated 2h ago");
  });
});

describe("ciCardPhase", () => {
  it("shows the retry row when rate-limited before any read", () => {
    expect(ciCardPhase(false, "rate_limited")).toBe("retrying");
    expect(ciCardPhase(false, null)).toBe("loading");
    expect(ciCardPhase(false, "error")).toBe("loading");
  });

  it("turns into the card once a read lands", () => {
    expect(ciCardPhase(true, "rate_limited")).toBe("card");
    expect(ciCardPhase(true, null)).toBe("card");
  });

  it("hides the card for a scoped grant", () => {
    expect(ciCardPhase(false, "denied")).toBe("hidden");
    expect(ciCardPhase(true, "denied")).toBe("hidden");
  });
});

describe("isCapabilityDenied", () => {
  it("matches only the gateway's capability_denied code", () => {
    expect(isCapabilityDenied({ code: "capability_denied" })).toBe(true);
    expect(isCapabilityDenied({ code: "timeout" })).toBe(false);
    expect(isCapabilityDenied(new Error("capability_denied"))).toBe(false);
    expect(isCapabilityDenied(null)).toBe(false);
  });
});

describe("ciChecksFold", () => {
  it("shows failing and pending checks and folds away once all pass", () => {
    expect(ciChecksFold([row("success"), row("failure")])).toEqual({
      shown: 1,
    });
    expect(ciChecksFold([row("success"), row("queued")])).toEqual({
      shown: 5,
    });
    expect(ciChecksFold([row("success"), row("skipped")])).toBeNull();
  });
});
