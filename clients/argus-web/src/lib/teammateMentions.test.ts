import { describe, expect, it } from "vitest";
import { splitTeammateMentions } from "./teammateMentions";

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
