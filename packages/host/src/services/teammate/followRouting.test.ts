/** Which teammates a follow request belongs with, decided in code. */

import type { FollowTarget } from "./followRouting";
import type { Teammate } from "./models";
import type { Automation, SignalFollow } from "../automation/models";
import { describe, expect, it } from "vitest";
import { followCandidates, NO_LINKS } from "./followRouting";

function follow(patch: Partial<SignalFollow>): SignalFollow {
  return {
    id: "f",
    kind: "slack_channel",
    url: "https://acme.slack.com/archives/C1",
    title: "#checkout",
    reason: "feedback",
    feature_terms: [],
    parent_id: null,
    via: null,
    added_at: 0,
    ends_at: null,
    ended_at: null,
    unreachable: null,
    ref: {},
    ...patch,
  };
}

function teammate(
  id: string,
  follows: SignalFollow[] | null,
): { teammate: Teammate; duties: Automation[] } {
  const duty = {
    id: `${id}-duty`,
    trigger:
      follows === null
        ? { kind: "manual" }
        : {
            kind: "signal",
            on: [],
            labels: [],
            fire: "each",
            max_runs_per_hour: 4,
          },
    follows: follows ?? [],
  } as unknown as Automation;

  return {
    teammate: { id, name: id, handle: id } as Teammate,
    duties: [duty],
  };
}

const THREAD: FollowTarget = {
  kind: "slack_thread",
  url: "https://acme.slack.com/archives/C1/p10",
  ref: { channel: "C1", thread_ts: "1.0" },
};
const PR: FollowTarget = {
  kind: "pull_request",
  url: "https://github.com/acme/web/pull/42",
  ref: { repo: "acme/web", number: 42 },
};

const related = (
  team: ReturnType<typeof teammate>[],
  target: FollowTarget,
  links = NO_LINKS,
  text = "",
) =>
  followCandidates(team, target, links, text)
    .filter((c) => c.related)
    .map((c) => c.id);

describe("follow request routing", () => {
  it("relates the same thread or channel, the same PR, its linked issues and projects, and feature terms in a channel", () => {
    const team = [
      teammate("channel", [follow({ ref: { channel: "C1" } })]),
      teammate("other-channel", [follow({ ref: { channel: "C2" } })]),
      teammate("pr", [
        follow({ kind: "pull_request", ref: { repo: "Acme/Web", number: 42 } }),
      ]),
      teammate("issue", [
        follow({ kind: "linear_issue", ref: { identifier: "ENG-7" } }),
      ]),
      teammate("project", [
        follow({ kind: "linear_project", ref: { project_id: "p1" } }),
      ]),
      teammate("terms", [
        follow({
          kind: "pull_request",
          ref: { repo: "acme/web", number: 9 },
          feature_terms: ["one-tap checkout"],
        }),
      ]),
      teammate("ended", [follow({ ref: { channel: "C1" }, ended_at: 1 })]),
    ];

    expect(related(team, THREAD)).toEqual(["channel"]);
    expect(
      related(team, THREAD, NO_LINKS, "people hate the one-tap checkout"),
    ).toEqual(["channel", "terms"]);
    expect(related(team, PR)).toEqual(["pr"]);
    expect(related(team, PR, { issues: ["ENG-7"], projects: ["p1"] })).toEqual([
      "issue",
      "pr",
      "project",
    ]);
    expect(
      related(team, {
        kind: "linear_issue",
        url: "https://linear.app/acme/issue/ENG-7",
        ref: { identifier: "ENG-7" },
      }),
    ).toEqual(["issue"]);
  });

  it("lists only teammates with a signal duty, the related ones first", () => {
    const list = followCandidates(
      [
        teammate("b-none", []),
        teammate("no-signal", null),
        teammate("a-related", [follow({ ref: { channel: "C1" } })]),
        teammate("c-none", []),
      ],
      THREAD,
      NO_LINKS,
      "",
    );

    expect(list.map((c) => [c.id, c.related])).toEqual([
      ["a-related", true],
      ["b-none", false],
      ["c-none", false],
    ]);
  });
});
