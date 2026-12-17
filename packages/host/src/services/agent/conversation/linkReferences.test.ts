import { describe, expect, it } from "vitest";
import {
  agentLinkCount,
  commitCandidates,
  type LinkContext,
  linkReferences,
  pullRequestCandidates,
} from "./linkReferences";

const AGENT = "7f3a9c12-0000-4000-8000-000000000001";
const SESSION = "5b5b5b5b-0000-4000-8000-000000000002";

function ctx(repos: string[] = ["acme/web"]): LinkContext {
  return {
    entity: (id) => {
      if (AGENT.startsWith(id)) {
        return {
          kind: "agent",
          label: "Fix login",
          link: `argus://sessions/s/agents/${AGENT}`,
        };
      }
      if (SESSION.startsWith(id)) {
        return {
          kind: "session",
          label: "Checkout",
          link: `argus://sessions/${SESSION}/agents`,
        };
      }

      return null;
    },
    repos,
    knownRepos: [
      "plexinc/luma",
      "plexinc/react-native-client",
      "a/dup",
      "b/dup",
    ],
    linearTeams: new Set(["ARG"]),
    commit: (sha) =>
      "a1b2c3d4e5f6".startsWith(sha)
        ? {
            kind: "commit",
            label: sha.slice(0, 7),
            link: `argus://sessions/s/git/history?commit=${sha}`,
          }
        : null,
    pullRequests: new Set([2, 5, 482]),
  };
}

const link = (text: string, repos?: string[]) =>
  linkReferences(text, ctx(repos)).text;

describe("linkReferences", () => {
  it.each([
    [
      `agent ${AGENT} finished`,
      `agent [Fix login](argus://sessions/s/agents/${AGENT}) finished`,
    ],
    [
      "agent 7f3a9c12 finished",
      `agent [Fix login](argus://sessions/s/agents/${AGENT}) finished`,
    ],
    [
      "session 5b5b5b5b is green",
      `session [Checkout](argus://sessions/${SESSION}/agents) is green`,
    ],
    ["7f3a9c1 is too short for an agent", "7f3a9c1 is too short for an agent"],
    [
      "unknown 9e9e9e9e-0000-4000-8000-000000000009 stays",
      "unknown 9e9e9e9e-0000-4000-8000-000000000009 stays",
    ],
    [
      "see https://github.com/acme/web/pull/482.",
      "see [acme/web#482](argus://pull-requests/acme/web/482).",
    ],
    [
      "https://github.com/acme/web/pull/482/files is long",
      "[acme/web#482](argus://pull-requests/acme/web/482) is long",
    ],
    [
      "watching https://github.com/acme/web/actions/runs/9120004412.",
      "watching [Actions run](argus://actions/acme/web/runs/9120004412).",
    ],
    [
      "https://github.com/acme/web/actions/runs/91/job/77 failed",
      "[Actions run](argus://actions/acme/web/runs/91) failed",
    ],
    [
      "https://github.com/acme/web/actions/runs/91/attempts/2",
      "[Actions run](argus://actions/acme/web/runs/91)",
    ],
    [
      "https://github.com/acme/web/actions/workflows/ci.yml stays",
      "https://github.com/acme/web/actions/workflows/ci.yml stays",
    ],
    [
      "opened acme/api#12",
      "opened [acme/api#12](argus://pull-requests/acme/api/12)",
    ],
    [
      "PR #482 is green",
      "PR [#482](argus://pull-requests/acme/web/482) is green",
    ],
    [
      "https://example.com/a1b2c3d4 stays",
      "https://example.com/a1b2c3d4 stays",
    ],
    [
      "fixes https://linear.app/acme/issue/ARG-311/login-loop",
      "fixes [ARG-311](argus://issues/ARG-311)",
    ],
    [
      "ARG-311 and ENG-4 and UTF-8 and arg-311",
      "[ARG-311](argus://issues/ARG-311) and ENG-4 and UTF-8 and arg-311",
    ],
    [
      "commit a1b2c3d landed",
      "commit [a1b2c3d](argus://sessions/s/git/history?commit=a1b2c3d) landed",
    ],
    [
      "deadbeef and facade and 1234567 stay",
      "deadbeef and facade and 1234567 stay",
    ],
    ["`7f3a9c12` and `#482` stay", "`7f3a9c12` and `#482` stay"],
    [
      "```\nagent 7f3a9c12\n```\nagent 7f3a9c12",
      `\`\`\`\nagent 7f3a9c12\n\`\`\`\nagent [Fix login](argus://sessions/s/agents/${AGENT})`,
    ],
    [
      "[the agent](argus://agents/7f3a9c12) stays",
      "[the agent](argus://agents/7f3a9c12) stays",
    ],
    [
      "started [run 49857326695](https://github.com/acme/web/actions/runs/49857326695).",
      "started [run 49857326695](argus://actions/acme/web/runs/49857326695).",
    ],
    [
      "[the PR](https://github.com/acme/web/pull/482/files) and [ARG-311](https://linear.app/acme/issue/ARG-311/x)",
      "[the PR](argus://pull-requests/acme/web/482) and [ARG-311](argus://issues/ARG-311)",
    ],
    [
      "[docs](https://example.com/a) and ![shot](https://github.com/acme/web/pull/1) stay",
      "[docs](https://example.com/a) and ![shot](https://github.com/acme/web/pull/1) stay",
    ],
    [
      "<https://github.com/acme/web/pull/1> stays",
      "<https://github.com/acme/web/pull/1> stays",
    ],
    ["color #482a and &#39; stay", "color #482a and &#39; stay"],
  ])("%s", (input, expected) => {
    expect(link(input)).toBe(expected);
  });

  it("links a bare repo#n against every project's remotes", () => {
    expect(link("reviewed **luma#4635** today")).toBe(
      "reviewed **[luma#4635](argus://pull-requests/plexinc/luma/4635)** today",
    );
    expect(link("against react-native-client#7637,")).toBe(
      "against [react-native-client#7637](argus://pull-requests/plexinc/react-native-client/7637),",
    );
    expect(link("web#3 is ours")).toBe(
      "[web#3](argus://pull-requests/acme/web/3) is ours",
    );
    expect(link("dup#1 and other#2 and C#7 stay")).toBe(
      "dup#1 and other#2 and C#7 stay",
    );
  });

  it("links a bare #n only when it is a known pull request", () => {
    expect(link("PR #6 is not one")).toBe("PR #6 is not one");
  });

  it("links a bare #n only when the project has exactly one GitHub remote", () => {
    expect(link("PR #5", [])).toBe("PR #5");
    expect(link("PR #5", ["acme/web", "upstream/web"])).toBe("PR #5");
    expect(link("PR #5", ["acme/web"])).toBe(
      "PR [#5](argus://pull-requests/acme/web/5)",
    );
  });

  it("reports what it linked", () => {
    expect(linkReferences("ARG-1 and #2", ctx()).linked).toEqual([
      "issue",
      "pullRequest",
    ]);
  });
});

describe("commitCandidates", () => {
  it("finds hex runs outside code that could be commits", () => {
    expect(commitCandidates("a1b2c3d and `b2c3d4e` and deadbeef")).toEqual([
      "a1b2c3d",
    ]);
  });
});

describe("pullRequestCandidates", () => {
  it("skips numbers that also number a list item", () => {
    expect(
      pullRequestCandidates(
        "left #5 alone, see #12 and `#7`",
        "1. a\n5. initial focus\n",
      ),
    ).toEqual([12]);
    expect(pullRequestCandidates("1. fixed #2\n2. done")).toEqual([]);
  });
});

describe("agentLinkCount", () => {
  it("counts the links the agent wrote", () => {
    expect(agentLinkCount("[a](argus://x) [b](https://y) [c](argus://z)")).toBe(
      2,
    );
  });
});
