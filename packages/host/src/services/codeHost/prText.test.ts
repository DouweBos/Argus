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

  it("turns a GitHub issue into an external pill that opens on GitHub", () => {
    const issue: NumberRef = {
      kind: "issue",
      title: "Invite list is empty",
      state: "CLOSED",
      isDraft: false,
      url: "https://github.com/plexinc/luma/issues/12",
    };
    const [block] = textBlocks(
      "Fixes #12.",
      ctx({ numbers: new Map([[12, issue]]) }),
    );
    expect(block?.markdown).toBe(
      "Fixes [#12 Invite list is empty](argus://external/issue?url=https%3A%2F%2Fgithub.com%2Fplexinc%2Fluma%2Fissues%2F12&state=closed).",
    );
  });

  it("turns GitLab's !123 into a merge request pill and #123 into an issue pill", () => {
    const mr: NumberRef = { ...stacked, isDraft: false, state: "MERGED" };
    const issue: NumberRef = {
      kind: "issue",
      title: "Crash on launch",
      state: "OPEN",
      isDraft: false,
      url: "https://gitlab.com/acme/apps/luma/-/issues/7",
    };
    const [block] = textBlocks(
      "After !4435, fixes #7. See https://gitlab.com/acme/apps/luma/-/merge_requests/4435",
      ctx({
        repo: "acme/apps/luma",
        numbers: new Map([[7, issue]]),
        mergeRequests: new Map([[4435, mr]]),
      }),
    );
    expect(block?.markdown).toBe(
      "After [!4435 feat(watch-together): Serve the invite list](argus://pull-requests/acme/apps/luma/4435?state=merged), fixes [#7 Crash on launch](argus://external/issue?url=https%3A%2F%2Fgitlab.com%2Facme%2Fapps%2Fluma%2F-%2Fissues%2F7&state=open). See [!4435 feat(watch-together): Serve the invite list](argus://pull-requests/acme/apps/luma/4435?state=merged)",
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

  it("finds GitLab's !numbers apart from #numbers", () => {
    expect(referencedNumbers(["!3 and #4, a!5"], "!")).toEqual([3]);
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
