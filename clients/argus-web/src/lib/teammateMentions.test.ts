import { describe, expect, it } from "vitest";
import { mentionTargets, splitTeammateMentions } from "./teammateMentions";

const TEAM = new Map([
  ["reviewer", "t1"],
  ["ci-fixer", "t2"],
]);

function mentioned(text: string): string[] {
  return splitTeammateMentions(text, TEAM).flatMap((s) =>
    s.kind === "teammate" ? [s.handle] : [],
  );
}

describe("splitTeammateMentions", () => {
  it("splits text around each known handle", () => {
    expect(splitTeammateMentions("ask @reviewer, then @ci-fixer.", TEAM)).toEqual([
      { kind: "text", text: "ask " },
      { kind: "teammate", handle: "reviewer", teammate: "t1" },
      { kind: "text", text: ", then " },
      { kind: "teammate", handle: "ci-fixer", teammate: "t2" },
      { kind: "text", text: "." },
    ]);
  });

  it("matches a handle that opens the message or sits in brackets", () => {
    expect(mentioned("@reviewer look")).toEqual(["reviewer"]);
    expect(mentioned("(@reviewer)")).toEqual(["reviewer"]);
  });

  it("leaves paths, files and unknown handles as text", () => {
    expect(mentioned("@reviewer.md @./reviewer @docs/reviewer")).toEqual([]);
    expect(mentioned("@reviewers @nobody a@reviewer")).toEqual([]);
  });

  it("returns the text whole when no teammate can be named", () => {
    expect(splitTeammateMentions("hi @reviewer", new Map())).toEqual([
      { kind: "text", text: "hi @reviewer" },
    ]);
  });
});

describe("mentionTargets", () => {
  const byId = new Map([
    ["id-1", "t1"],
    ["id-2", "t2"],
  ]);

  it("names a recorded handle's teammate by id, so a rename follows it", () => {
    const targets = mentionTargets(
      [{ handle: "old-reviewer", teammate_id: "id-1" }],
      TEAM,
      byId,
    );

    expect(splitTeammateMentions("ask @old-reviewer", targets)).toEqual([
      { kind: "text", text: "ask " },
      { kind: "teammate", handle: "old-reviewer", teammate: "t1" },
    ]);
  });

  it("leaves a deleted teammate's handle as text, even when another took it", () => {
    const targets = mentionTargets(
      [{ handle: "reviewer", teammate_id: "id-gone" }],
      TEAM,
      byId,
    );

    expect(splitTeammateMentions("ask @reviewer and @ci-fixer", targets)).toEqual([
      { kind: "text", text: "ask @reviewer and " },
      { kind: "teammate", handle: "ci-fixer", teammate: "t2" },
    ]);
  });

  it("names whoever has the handle now without a record", () => {
    expect(mentionTargets(undefined, TEAM, byId)).toBe(TEAM);
    expect(mentionTargets([], TEAM, byId)).toBe(TEAM);
  });
});
