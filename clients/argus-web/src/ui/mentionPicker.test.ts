import type { Teammate } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  applyItem,
  headerFor,
  MAX_RESULTS,
  mentionPlaceholder,
  searchItems,
  teammateItems,
} from "./mentionPicker";

function teammate(handle: string, name: string, enabled = true): Teammate {
  return {
    id: `t-${handle}`,
    handle,
    name,
    enabled,
    color: "blue",
    avatar: { kind: "initials" },
  } as Teammate;
}

const REVIEWER = teammate("reviewer", "Reviewer");
const TEAM = [
  teammate("ci-fixer", "CI Fixer"),
  teammate("release-captain", "Release Captain", false),
  REVIEWER,
  teammate("previewer", "Previews"),
  teammate("re", "Re"),
];

describe("teammateItems", () => {
  it("ranks exact, then prefix, then contains, against handle and name", () => {
    expect(teammateItems(TEAM, "re").map((i) => i.teammate?.handle)).toEqual([
      "re",
      "release-captain",
      "reviewer",
      "previewer",
    ]);
  });

  it("lists at most four, in their order, on an empty query", () => {
    expect(teammateItems(TEAM, "").map((i) => i.teammate?.handle)).toEqual([
      "ci-fixer",
      "release-captain",
      "reviewer",
      "previewer",
    ]);
  });

  it("hints @handle and marks a paused teammate", () => {
    const [captain] = teammateItems(TEAM, "captain");
    expect(captain).toMatchObject({
      display: "Release Captain",
      hint: "@release-captain · Paused",
    });
    expect(teammateItems(TEAM, "fixer")[0]?.hint).toBe("@ci-fixer");
  });
});

describe("searchItems", () => {
  it("puts teammates above the files and keeps twelve rows in all", () => {
    const files = Array.from({ length: 20 }, (_, i) => `src/review${i}.ts`);
    const items = searchItems(files, ["src"], TEAM, "re");
    expect(items).toHaveLength(MAX_RESULTS);
    expect(items.slice(0, 4).every((i) => i.teammate)).toBe(true);
    expect(items.slice(4).some((i) => i.teammate)).toBe(false);
    expect(headerFor({ query: "re", startIndex: 0 }, items)).toBe("Teammates");
  });

  it("lists files only when no teammate matches", () => {
    const items = searchItems(["app.ts"], [], TEAM, "app");
    expect(items.map((i) => i.display)).toEqual(["app.ts"]);
    expect(headerFor({ query: "app", startIndex: 0 }, items)).toBe("Files");
  });
});

describe("applyItem", () => {
  const handles = new Set(TEAM.map((t) => t.handle));

  it("inserts @handle and a space for a teammate", () => {
    const [item] = teammateItems(TEAM, "review");
    expect(
      applyItem(item!, { query: "review", startIndex: 4 }, "ask @review now", handles),
    ).toEqual({ text: "ask @reviewer  now", caret: 14, drillsIn: false });
  });

  it("inserts a file whose path reads as a handle as @./path", () => {
    const file = { display: "reviewer", hint: "", isDir: false };
    expect(
      applyItem(file, { query: "rev", startIndex: 0 }, "@rev", handles).text,
    ).toBe("@./reviewer ");
  });

  it("leaves other files and directories as they are", () => {
    const file = { display: "reviewer.md", hint: "docs", isDir: false };
    expect(
      applyItem(file, { query: "rev", startIndex: 0 }, "@rev", handles).text,
    ).toBe("@docs/reviewer.md ");
    const dir = { display: "src", hint: "", isDir: true };
    expect(
      applyItem(dir, { query: "sr", startIndex: 0 }, "@sr", handles),
    ).toEqual({ text: "@src/", caret: 5, drillsIn: true });
  });
});

describe("mentionPlaceholder", () => {
  it("names teammates only when there are some to mention", () => {
    expect(mentionPlaceholder(true, true)).toBe(
      "Ask anything, @ for files and teammates, / for commands",
    );
    expect(mentionPlaceholder(false, true)).toBe(
      "Ask anything, @ for files, / for commands",
    );
    expect(mentionPlaceholder(false, false)).toBe(
      "Ask anything, @ for files, / for commands (⌘/Ctrl+Enter to send)",
    );
  });
});
