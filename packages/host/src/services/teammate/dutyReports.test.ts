import { describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import { dutyReportPrompt, reportText } from "./dutyReports";

vi.mock("../automation/proposals/manager", () => ({
  getProposal: (id: string) =>
    id === "p1"
      ? {
          id,
          title: "Delete 4 GB of stale builds",
          summary: "Old DerivedData",
          status: "pending",
        }
      : null,
}));

const run = {
  error: null,
  report_blocks: null,
  report_markdown: null,
  status: "succeeded" as const,
};

describe("dutyReportPrompt", () => {
  it("hands over the report for the teammate to tell in its own words", () => {
    const prompt = dutyReportPrompt(
      { name: "Review requested" },
      { ...run, report_markdown: "Verdict: request changes" },
    );
    expect(prompt).toContain('duty "Review requested" just finished');
    expect(prompt).toContain("<report>\nVerdict: request changes\n</report>");
  });

  it("says nothing for a run without a report, or one that didn't finish", () => {
    expect(dutyReportPrompt({ name: "x" }, run)).toBeNull();
    expect(
      dutyReportPrompt({ name: "x" }, { ...run, status: "cancelled" }),
    ).toBeNull();
  });

  it("passes on why a run failed", () => {
    const prompt = dutyReportPrompt(
      { name: "Fix my red CI" },
      { ...run, status: "failed", error: "rate limited" },
    );
    expect(prompt).toContain("just failed: rate limited");
  });
});

describe("reportText", () => {
  it("prefers the blocks over the markdown", () => {
    const text = reportText({
      report_markdown: "one line",
      report_blocks: [
        { type: "heading", text: "Draft review" },
        { type: "stats", items: [{ label: "Blocking comments", value: "3" }] },
        { type: "table", columns: ["#", "File"], rows: [[1, "a.ts"]] },
        { type: "list", items: [{ text: "Add a test" }] },
      ],
    });
    expect(text).toBe(
      "## Draft review\n\nBlocking comments: 3\n\n# | File\n1 | a.ts\n\n- Add a test",
    );
  });
});

describe("reportText links", () => {
  it("names and links the proposals and sessions a report holds", () => {
    appState.sessions.set("s1", {
      id: "s1",
      branch: "argus/cleanup",
      display_name: "Cleanup",
      description: "",
      status: "active",
    } as never);
    const text = reportText({
      report_markdown: null,
      report_blocks: [
        { type: "proposals", ids: ["p1", "gone"] },
        { type: "sessions", ids: ["s1"] },
      ],
    });
    expect(text).toBe(
      [
        "- [Delete 4 GB of stale builds](argus://inbox/proposals/p1) — Old DerivedData (pending)",
        "- (a proposal that no longer exists)",
        "",
        "- [Cleanup](argus://sessions/s1/agents) (active)",
      ].join("\n"),
    );
    appState.sessions.delete("s1");
  });
});
