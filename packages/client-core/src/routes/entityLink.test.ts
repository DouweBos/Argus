import { describe, expect, it } from "vitest";
import {
  externalIssueState,
  externalIssueUrl,
  extractEntityLinks,
  parseEntityLink,
  pullRequestPillState,
  watchedCi,
} from "./entityLink";

describe("parseEntityLink", () => {
  it.each([
    ["argus://sessions/s1/agents/a1", "agent"],
    ["argus://sessions/s1/agents", "session"],
    ["argus://sessions/s1/git/history", "session"],
    ["argus://sessions/s1/git/history?commit=abc1234", "commit"],
    ["argus://sessions/s1/git/branches/feat%2Fx", "branch"],
    ["argus://automations/a1", "automation"],
    ["argus://automations/a1/trigger", "automation"],
    ["argus://automations/a1/runs/r1", "run"],
    ["argus://automations/quick/runs/r1", "run"],
    ["argus://teammates/t1", "teammate"],
    ["argus://assistant", "assistant"],
    ["argus://pull-requests/acme/web/12", "pullRequest"],
    ["argus://actions/acme/web/runs/9120004412", "ciRun"],
    ["argus://sessions/s1/git/actions?run=91", "ciRun"],
    ["argus://sessions/s1/git/actions", "session"],
    ["argus://issues/ENG-42", "issue"],
    ["argus://inbox/proposals/p1", "proposal"],
    ["argus://inbox", "inbox"],
    ["argus://blueprints/b1", "blueprint"],
    ["argus://devices/ios/ABC", "device"],
    ["argus://usage/cost", "usage"],
    ["argus://settings/keyboard", "settings"],
    ["argus://notifications", "screen"],
  ])("%s is a %s", (url, kind) => {
    expect(parseEntityLink(url)?.kind).toBe(kind);
  });

  it("keeps the path and query", () => {
    expect(parseEntityLink("argus://automations/a1/runs/r1?host=mini")).toEqual(
      { path: "/automations/a1/runs/r1?host=mini", kind: "run" },
    );
  });

  it.each([
    "https://argus.houwert.dev/automations",
    "argus-file:///tmp/a.swift",
    "argus://nowhere/at/all",
  ])("ignores %s", (url) => {
    expect(parseEntityLink(url)).toBeNull();
  });
});

describe("extractEntityLinks", () => {
  it("lists each card-kind link once, in the order they first appear", () => {
    const refs = extractEntityLinks(
      [
        "[Fix login](argus://sessions/s1/agents/a1) opened [#482](argus://pull-requests/acme/web/482)",
        "for [ARG-311](argus://issues/arg-311); [Fix login](argus://sessions/s1/agents/a1) again.",
        "[Sweep](argus://automations/au/runs/r1) [Nightly](argus://automations/au)",
        "[Delete builds](argus://inbox/proposals/p1) [Checkout](argus://sessions/s2/agents)",
        "[a1b2c3d](argus://sessions/s1/git/history?commit=a1b2c3d)",
        "[group PR](argus://pull-requests/g/sub/proj/7/guide)",
      ].join("\n"),
    );
    expect(refs).toEqual([
      {
        kind: "agent",
        path: "/sessions/s1/agents/a1",
        sessionId: "s1",
        agentId: "a1",
      },
      {
        kind: "pullRequest",
        path: "/pull-requests/acme/web/482",
        repo: "acme/web",
        number: 482,
      },
      { kind: "issue", path: "/issues/arg-311", identifier: "ARG-311" },
      {
        kind: "run",
        path: "/automations/au/runs/r1",
        automationId: "au",
        runId: "r1",
      },
      { kind: "proposal", path: "/inbox/proposals/p1", proposalId: "p1" },
      { kind: "session", path: "/sessions/s2/agents", sessionId: "s2" },
      {
        kind: "pullRequest",
        path: "/pull-requests/g/sub/proj/7/guide",
        repo: "g/sub/proj",
        number: 7,
      },
    ]);
  });

  it("skips links in code and the one excluded", () => {
    const refs = extractEntityLinks(
      "`[a](argus://inbox/proposals/p0)`\n```\n[b](argus://inbox/proposals/p1)\n```\n[c](argus://inbox/proposals/p2) [me](argus://sessions/s1/agents)",
      (ref) => ref.kind === "session" && ref.sessionId === "s1",
    );
    expect(refs.map((r) => r.path)).toEqual(["/inbox/proposals/p2"]);
  });
});

describe("pullRequestPillState", () => {
  it("pullRequestPillsCarryTheirState", () => {
    const pr = parseEntityLink(
      "argus://pull-requests/acme/web/12?state=merged",
    );
    expect(pr && pullRequestPillState(pr)).toBe("merged");
    const bare = parseEntityLink("argus://pull-requests/acme/web/12");
    expect(bare && pullRequestPillState(bare)).toBeNull();
    const session = parseEntityLink("argus://sessions/s1?state=open");
    expect(session && pullRequestPillState(session)).toBeNull();
  });
});

describe("external issue links", () => {
  it("externalIssuesOpenTheirUrl", () => {
    const url = encodeURIComponent("https://github.com/acme/web/issues/12");
    const open = parseEntityLink(
      `argus://external/issue?url=${url}&state=closed`,
    );
    expect(open?.kind).toBe("externalIssue");
    expect(open && externalIssueUrl(open)).toBe(
      "https://github.com/acme/web/issues/12",
    );
    expect(open && externalIssueState(open)).toBe("closed");
  });

  it("onlyHttpUrlsOpen", () => {
    for (const bad of [
      ["java", "script:alert(1)"].join(""),
      "file:///etc/passwd",
      "",
    ]) {
      expect(
        parseEntityLink(
          `argus://external/issue?url=${encodeURIComponent(bad)}&state=open`,
        ),
      ).toBeNull();
    }
  });

  it("gitLabMergeRequestsArePullRequestPills", () => {
    const mr = parseEntityLink(
      "argus://pull-requests/group/sub/project/12?state=open",
    );
    expect(mr?.kind).toBe("pullRequest");
    expect(mr && pullRequestPillState(mr)).toBe("open");
  });
});

describe("actions run links", () => {
  it("names a run by repository, or by session, once per run", () => {
    expect(
      extractEntityLinks(
        "[CI](argus://actions/acme/web/runs/91) then [again](argus://sessions/s1/git/actions?run=91) and [other](argus://sessions/s1/git/actions?run=92)",
      ),
    ).toEqual([
      {
        kind: "ciRun",
        path: "/actions/acme/web/runs/91",
        repo: "acme/web",
        sessionId: null,
        runId: 91,
      },
      {
        kind: "ciRun",
        path: "/sessions/s1/git/actions?run=92",
        repo: null,
        sessionId: "s1",
        runId: 92,
      },
    ]);
  });

  it("is no link without a numeric run", () => {
    expect(parseEntityLink("argus://actions/acme/web/runs/latest")).toBeNull();
    expect(parseEntityLink("argus://actions/acme/web")).toBeNull();
  });
});

describe("watchedCi", () => {
  it.each([
    ["gh run watch 91", { kind: "run", repo: null, runId: 91 }],
    [
      "gh run watch 91 --exit-status -i 10",
      { kind: "run", repo: null, runId: 91 },
    ],
    [
      "gh -R acme/web run watch 91",
      { kind: "run", repo: "acme/web", runId: 91 },
    ],
    [
      "gh run watch --repo=acme/web 91 && echo done",
      { kind: "run", repo: "acme/web", runId: 91 },
    ],
    ["gh pr checks 482 --watch", { kind: "checks", repo: null, number: 482 }],
    [
      "gh pr checks --watch --fail-fast",
      { kind: "checks", repo: null, number: null },
    ],
    [
      "gh pr checks 482 --watch -R acme/web",
      { kind: "checks", repo: "acme/web", number: 482 },
    ],
  ])("reads %s", (command, want) => {
    expect(watchedCi(command)).toEqual(want);
  });

  it.each([
    "gh run watch",
    "gh pr checks 482",
    "gh pr checks feat/x --watch",
    "gh run view 91",
    "echo gh run watch 91",
    "gh run watch 91 -R not-a-repo",
  ])("ignores %s", (command) => {
    expect(watchedCi(command)).toBeNull();
  });
});
