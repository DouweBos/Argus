import type { NumberRef } from "./prTypes";
import { describe, expect, it } from "vitest";
import {
  htmlToMarkdown,
  linearIdCandidates,
  linearUrlIds,
  referencedNumbers,
  type TextContext,
  textBlocks,
} from "./prText";

const stacked: NumberRef = {
  kind: "pull_request",
  title: "feat(watch-together): Serve the invite list",
  state: "OPEN",
  isDraft: true,
  url: "https://github.com/plexinc/luma/pull/4435",
};

function ctx(over: Partial<TextContext> = {}): TextContext {
  return {
    repo: "plexinc/luma",
    numbers: new Map([[4435, stacked]]),
    linear: new Map([["SUBS-6651", "Watch Together: move the Home row"]]),
    ...over,
  };
}

describe("textBlocks", () => {
  it("hides HTML comments and turns <details> into a collapsed block", () => {
    const blocks = textBlocks(
      [
        "<!-- linear-linkback -->",
        "<details>",
        '<summary><a href="https://linear.app/plex/issue/SUBS-6651/watch-together">SUBS-6651 Watch Together</a></summary>',
        "<p>",
        "The row is built by the client.",
        "</p>",
        "</details>",
      ].join("\n"),
      ctx(),
    );
    expect(blocks).toEqual([
      {
        kind: "details",
        summary: "[SUBS-6651 Watch Together](argus://issues/SUBS-6651)",
        markdown: "The row is built by the client.",
      },
    ]);
  });

  it("turns #123 and Linear ids into pills, but not inside code", () => {
    const [block] = textBlocks(
      "Stacked on #4435, see `#4435` and SUBS-6651.\n\n```\n#4435 SUBS-6651\n```",
      ctx(),
    );
    expect(block?.markdown).toBe(
      "Stacked on [#4435 feat(watch-together): Serve the invite list](argus://pull-requests/plexinc/luma/4435?state=draft), see `#4435` and [SUBS-6651 Watch Together: move the Home row](argus://issues/SUBS-6651).\n\n```\n#4435 SUBS-6651\n```",
    );
  });

  it("leaves unknown numbers, ids and existing links alone", () => {
    const [block] = textBlocks(
      "Fixes #9 in UTF-8; [#4435](https://example.test) stays.",
      ctx(),
    );
    expect(block?.markdown).toBe(
      "Fixes #9 in UTF-8; [#4435](https://example.test) stays.",
    );
  });

  it("escapes a title so it can't end the pill early", () => {
    const [block] = textBlocks(
      "#1",
      ctx({ numbers: new Map([[1, { ...stacked, title: "a [b] *c*" }]]) }),
    );
    expect(block?.markdown).toBe(
      "[#1 a \\[b\\] \\*c\\*](argus://pull-requests/plexinc/luma/1?state=draft)",
    );
  });

  it("links bare URLs to the repo's own PRs and to Linear", () => {
    const [block] = textBlocks(
      "See https://github.com/plexinc/luma/pull/4435 and https://linear.app/plex/issue/SUBS-6651/x",
      ctx(),
    );
    expect(block?.markdown).toContain(
      "See [#4435 feat(watch-together): Serve the invite list](argus://pull-requests/plexinc/luma/4435?state=draft)",
    );
    expect(block?.markdown).toContain("(argus://issues/SUBS-6651)");
  });

  it("keeps an unclosed <details> as a block and nested ones inline", () => {
    const blocks = textBlocks(
      "Intro\n<details><summary>Outer</summary>\nA\n<details><summary>Inner</summary>B</details>",
      ctx(),
    );
    expect(blocks.map((b) => b.kind)).toEqual(["markdown", "details"]);
    expect(blocks[1]?.summary).toBe("Outer");
    expect(blocks[1]?.markdown).toContain("**Inner**");
  });
});

describe("htmlToMarkdown", () => {
  it("maps the HTML GitHub allows", () => {
    expect(
      htmlToMarkdown('<b>bold</b> <code>x</code><br><img src="a.png" alt="A">'),
    ).toBe("**bold** `x`\n![A](a.png)");
  });
});

describe("references", () => {
  it("finds #numbers outside code and comments", () => {
    expect(
      referencedNumbers(["#1 and (#2) `#3` <!-- #4 --> a#5"]).sort(),
    ).toEqual([1, 2]);
  });

  it("finds Linear ids in URLs, text and the branch", () => {
    expect([
      ...linearUrlIds(["https://linear.app/plex/issue/subs-1/x"]).keys(),
    ]).toEqual(["SUBS-1"]);
    expect(
      linearIdCandidates(["ENG-12 fixed"], "douwe/subs-6651-move-the-row"),
    ).toEqual(["ENG-12", "SUBS-6651"]);
  });
});
