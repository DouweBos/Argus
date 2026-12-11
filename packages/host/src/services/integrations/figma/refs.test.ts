import { describe, expect, it } from "vitest";
import { figmaUrlProblem, parseFigmaUrl, withNodeId } from "./refs";

describe("parseFigmaUrl", () => {
  it("reads the file key and converts the node id", () => {
    expect(
      parseFigmaUrl(
        "https://www.figma.com/design/AbC123/My-App?node-id=12-34&t=x",
      ),
    ).toEqual({ fileKey: "AbC123", nodeId: "12:34" });
  });

  it("converts every separator in nested instance ids", () => {
    expect(
      parseFigmaUrl("https://www.figma.com/design/K/App?node-id=I1-2;3-4")
        ?.nodeId,
    ).toBe("I1:2;3:4");
  });

  it("accepts older file links and whole-file links", () => {
    expect(parseFigmaUrl("https://figma.com/file/Key9/Name")).toEqual({
      fileKey: "Key9",
      nodeId: null,
    });
  });

  it("reads branch links from the branch file", () => {
    expect(
      parseFigmaUrl(
        "https://www.figma.com/design/MainKey1/branch/BranchKey2/My-App?m=auto&node-id=19039-31365",
      ),
    ).toEqual({ fileKey: "BranchKey2", nodeId: "19039:31365" });
    expect(
      parseFigmaUrl(
        "https://www.figma.com/design/MainKey1/branch/BranchKey2/My-App",
      ),
    ).toEqual({ fileKey: "BranchKey2", nodeId: null });
  });

  it("keeps the file key for plain design links", () => {
    expect(
      parseFigmaUrl(
        "https://www.figma.com/design/MainKey1/branch-notes?node-id=1-2",
      ),
    ).toEqual({ fileKey: "MainKey1", nodeId: "1:2" });
  });

  it("rejects other URLs", () => {
    expect(parseFigmaUrl("https://example.com/design/abc")).toBeNull();
    expect(parseFigmaUrl("not a url")).toBeNull();
  });
});

describe("figmaUrlProblem", () => {
  it("accepts design links, page links included", () => {
    expect(
      figmaUrlProblem("https://www.figma.com/design/K/App?node-id=96-10717"),
    ).toBeNull();
  });

  it.each([
    ["https://www.figma.com/board/K/Flow?node-id=1-2", "a FigJam board"],
    ["https://www.figma.com/slides/K/Deck", "a Figma Slides deck"],
    ["https://www.figma.com/make/K/Proto", "a Figma Make file"],
  ])("names the kind of %s", (url, kind) => {
    expect(figmaUrlProblem(url)).toBe(
      `"${url}" is ${kind}, not a Figma design file: Argus only reads design files (figma.com/design/…).`,
    );
  });

  it("tells a non-Figma link from a Figma link it can't read", () => {
    expect(figmaUrlProblem("https://example.com/design/K")).toMatch(
      /isn't a figma\.com link/,
    );
    expect(figmaUrlProblem("https://www.figma.com/files/recent")).toMatch(
      /isn't a link to a Figma design file/,
    );
  });

  it("rejects a node-id that isn't one", () => {
    expect(
      figmaUrlProblem("https://www.figma.com/design/K/App?node-id=abc"),
    ).toMatch(/has a node-id Argus can't read \("abc"\)/);
  });
});

describe("withNodeId", () => {
  it("points the link at another node", () => {
    expect(
      parseFigmaUrl(
        withNodeId(
          "https://www.figma.com/design/K/App?node-id=96-10717",
          "96:2",
        ),
      ),
    ).toEqual({ fileKey: "K", nodeId: "96:2" });
  });
});
