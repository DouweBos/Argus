import { describe, expect, it } from "vitest";
import { githubIssueBranch } from "../integrations/issueStart";
import {
  githubIssueDesignUrls,
  githubIssueImageUrls,
  parseGithubIssueRef,
} from "./issueContext";

describe("parseGithubIssueRef", () => {
  it("reads a number, a #number and an issue link", () => {
    expect(parseGithubIssueRef("42")).toEqual({ repo: null, number: 42 });
    expect(parseGithubIssueRef(" #7 ")).toEqual({ repo: null, number: 7 });
    expect(
      parseGithubIssueRef(
        "https://github.com/acme/app/issues/12#issuecomment-1",
      ),
    ).toEqual({ repo: "acme/app", number: 12 });
  });

  it("refuses anything else", () => {
    expect(parseGithubIssueRef("ENG-1")).toBeNull();
    expect(
      parseGithubIssueRef("https://github.com/acme/app/pull/3"),
    ).toBeNull();
  });
});

describe("githubIssueImageUrls", () => {
  it("finds markdown and html images once, in reading order", () => {
    const a = "https://github.com/user-attachments/assets/a";
    const b = "https://example.com/b.png";
    expect(
      githubIssueImageUrls([
        `![shot](${a})`,
        `<img width="300" src="${b}">`,
        `![again](${a})`,
      ]),
    ).toEqual([a, b]);
  });
});

describe("githubIssueDesignUrls", () => {
  it("finds figma links", () => {
    expect(
      githubIssueDesignUrls([
        "See https://www.figma.com/design/K/App?node-id=1-2.",
      ]),
    ).toEqual(["https://www.figma.com/design/K/App?node-id=1-2"]);
  });
});

describe("githubIssueBranch", () => {
  it("is the number then the title", () => {
    expect(githubIssueBranch(42, "Fix the login crash!")).toBe(
      "42-fix-the-login-crash",
    );
  });
});
