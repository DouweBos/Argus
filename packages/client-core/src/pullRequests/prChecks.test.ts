import type { CiCardRow, CiStatus } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  prCheckDetail,
  prCheckGroups,
  prCheckRequired,
  prCheckRowsOf,
  prCheckTarget,
  prCheckTitle,
  requiredCheckNames,
} from "./prChecks";

function row(status: CiStatus, over: Partial<CiCardRow> = {}): CiCardRow {
  return {
    id: `${status}:${over.name ?? ""}`,
    name: "Integration",
    status,
    startedAt: null,
    completedAt: null,
    step: null,
    runId: null,
    jobId: null,
    url: null,
    description: null,
    workflow: null,
    event: null,
    ...over,
  };
}

const NOW = Date.parse("2026-12-16T12:00:00Z");

describe("pull request checks", () => {
  it("groupsFailingInProgressSkippedPassedWithTheFirstTwoOpen", () => {
    const groups = prCheckGroups([
      row("success"),
      row("skipped"),
      row("in_progress"),
      row("failure"),
      row("queued"),
      row("neutral"),
      row("cancelled"),
    ]);

    expect(groups.map((g) => [g.label, g.startsOpen])).toEqual([
      ["2 failing checks", true],
      ["2 in progress checks", true],
      ["2 skipped checks", false],
      ["1 successful check", false],
    ]);
  });

  it("namesAnActionsJobByItsWorkflowAndEvent", () => {
    expect(
      prCheckTitle(
        row("queued", { workflow: "Run tests", event: "pull_request" }),
      ),
    ).toBe("Run tests / Integration (pull_request)");
    expect(prCheckTitle(row("success", { name: "Preview" }))).toBe("Preview");
  });

  it("saysWhenItStartedOrHowLongItTook", () => {
    expect(
      prCheckDetail(
        row("in_progress", {
          startedAt: "2026-12-16T11:53:00Z",
          description: "This check has started...",
        }),
        NOW,
      ),
    ).toBe("Started 7 minutes ago — This check has started...");
    expect(
      prCheckDetail(
        row("skipped", { completedAt: "2026-12-16T11:53:00Z" }),
        NOW,
      ),
    ).toBe("Skipped 7 minutes ago");
    expect(
      prCheckDetail(
        row("failure", {
          startedAt: "2026-12-16T11:50:00Z",
          completedAt: "2026-12-16T11:52:05Z",
        }),
        NOW,
      ),
    ).toBe("Failing after 2m");
  });

  it("marksTheChecksBranchProtectionRequires", () => {
    const required = requiredCheckNames([
      {
        name: "Integration",
        isRequired: true,
        conclusion: null,
        status: "in_progress",
        detailsUrl: null,
        description: null,
      },
    ]);

    expect(prCheckRequired(row("queued"), required)).toBe(true);
    expect(prCheckRequired(row("queued", { name: "Lint" }), required)).toBe(
      false,
    );
  });

  it("opensAnActionsJobsRunAndOtherChecksOnTheWeb", () => {
    expect(prCheckTarget(row("failure", { runId: 9, jobId: 4 }))).toEqual({
      kind: "run",
      runId: 9,
      jobId: 4,
    });
    expect(
      prCheckTarget(row("success", { url: "https://vercel.example/p" })),
    ).toEqual({ kind: "web", url: "https://vercel.example/p" });
    expect(
      prCheckTarget(row("success", { url: "data:text/plain,x" })),
    ).toBeNull();
  });

  it("readsThePullRequestsOwnChecksUntilTheLiveReadLands", () => {
    const rows = prCheckRowsOf([
      {
        name: "Integration",
        isRequired: false,
        conclusion: "timed_out",
        status: "completed",
        detailsUrl: "https://github.com/a/b/actions/runs/12/job/34",
        description: null,
      },
    ]);

    expect([rows[0]!.status, rows[0]!.runId, rows[0]!.jobId]).toEqual([
      "failure",
      12,
      34,
    ]);
  });
});
