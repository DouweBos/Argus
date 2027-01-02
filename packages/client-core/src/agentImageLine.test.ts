import { describe, expect, it } from "vitest";
import {
  agentImagesIn,
  isolateAgentImageLines,
  parseAgentImageLine,
} from "./agentImageLine";

describe("parseAgentImageLine", () => {
  it("reads a line that is only an image", () => {
    expect(parseAgentImageLine("![Home screen](/tmp/shot.png)")).toEqual([
      { alt: "Home screen", path: "/tmp/shot.png" },
    ]);
  });

  it("reads several images on one line", () => {
    expect(
      parseAgentImageLine("  ![a](/w/a.png) ![](/w/b.jpg)  ![c](C:\\w\\c.gif)"),
    ).toEqual([
      { alt: "a", path: "/w/a.png" },
      { alt: "", path: "/w/b.jpg" },
      { alt: "c", path: "C:\\w\\c.gif" },
    ]);
  });

  it("reads an image with a title", () => {
    expect(parseAgentImageLine('![x](/w/a.png "Home")')).toEqual([
      { alt: "x", path: "/w/a.png" },
    ]);
  });

  it("reads an angle-bracketed path with spaces", () => {
    expect(parseAgentImageLine("![x](</w/My Shots/a.png>)")).toEqual([
      { alt: "x", path: "/w/My Shots/a.png" },
    ]);
  });

  it("leaves an image in the middle of a sentence as text", () => {
    expect(parseAgentImageLine("See ![x](/w/a.png) here")).toBeNull();
    expect(parseAgentImageLine("![x](/w/a.png) is the home screen")).toBeNull();
  });

  it("leaves web and relative images as text", () => {
    expect(parseAgentImageLine("![x](https://example.com/a.png)")).toBeNull();
    expect(
      parseAgentImageLine("![x](/w/a.png) ![y](http://x/b.png)"),
    ).toBeNull();
    expect(parseAgentImageLine("![x](docs/a.png)")).toBeNull();
    expect(parseAgentImageLine("![x](//example.com/a.png)")).toBeNull();
    expect(parseAgentImageLine("plain text")).toBeNull();
    expect(parseAgentImageLine("")).toBeNull();
  });
});

describe("isolateAgentImageLines", () => {
  it("makes each image line its own paragraph and leaves fences alone", () => {
    const text = [
      "Here it is:",
      "![shot](/w/a.png)",
      "Looks right.",
      "```",
      "![code](/w/b.png)",
      "```",
    ].join("\n");
    expect(isolateAgentImageLines(text)).toBe(
      [
        "Here it is:",
        "",
        "![shot](/w/a.png)",
        "",
        "Looks right.",
        "```",
        "![code](/w/b.png)",
        "```",
      ].join("\n"),
    );
  });
});

describe("agentImagesIn", () => {
  it("lists a message's images across its blocks, outside fences", () => {
    expect(
      agentImagesIn([
        "![a](/w/a.png)\n```\n![no](/w/no.png)\n```",
        "text ![mid](/w/mid.png)\n![b](/w/b.png) ![c](/w/c.png)",
      ]).map((i) => i.path),
    ).toEqual(["/w/a.png", "/w/b.png", "/w/c.png"]);
  });
});
