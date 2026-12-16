import { describe, expect, it } from "vitest";
import { linearKeysIn, parseFollowLink } from "./links";
import {
  heuristicFeatureTerms,
  mentionsTerms,
  parseTerms,
} from "./pullRequest";

describe("follow links", () => {
  it("reads a Slack thread from its parent's and a reply's link", () => {
    expect(
      parseFollowLink("https://acme.slack.com/archives/C123/p1700000000123456"),
    ).toMatchObject({
      kind: "slack_thread",
      ref: { channel: "C123", thread_ts: "1700000000.123456" },
    });
    expect(
      parseFollowLink(
        "https://acme.slack.com/archives/C123/p1700000001000000?thread_ts=1700000000.123456&cid=C123",
      ).ref.thread_ts,
    ).toBe("1700000000.123456");
  });

  it("reads a channel, a PR, a Linear issue and a project", () => {
    expect(parseFollowLink("https://acme.slack.com/archives/C9").kind).toBe(
      "slack_channel",
    );
    expect(
      parseFollowLink("https://github.com/acme/app/pull/12/files"),
    ).toMatchObject({
      kind: "pull_request",
      url: "https://github.com/acme/app/pull/12",
      ref: { repo: "acme/app", number: 12 },
    });
    expect(
      parseFollowLink("https://linear.app/acme/issue/eng-7/apple-pay").ref
        .identifier,
    ).toBe("ENG-7");
    expect(
      parseFollowLink(
        "https://linear.app/acme/project/checkout-redesign-1a2b3c4d5e6f/overview",
      ).ref.project_id,
    ).toBe("1a2b3c4d5e6f");
  });

  it("refuses anything else", () => {
    expect(() => parseFollowLink("not a link")).toThrow();
    expect(() => parseFollowLink("https://example.com/x")).toThrow();
  });

  it("finds Linear keys in a PR's title, branch and body", () => {
    expect(
      linearKeysIn(
        "feat: pay [ENG-12]",
        "ENG-13-apple-pay",
        "see https://linear.app/a/issue/eng-14",
      ),
    ).toEqual(["ENG-12", "ENG-13", "ENG-14"]);
  });
});

describe("feature terms", () => {
  const facts = {
    title: "feat(checkout): add Apple Pay [ENG-12]",
    body: "",
    branch: "",
    url: "",
    state: "OPEN",
    mergedAt: null,
    files: ["src/payments/ApplePay.tsx", "src/components/Button.tsx"],
  };

  it("falls back to the title, scope and changed areas", () => {
    expect(heuristicFeatureTerms(facts)).toEqual([
      "add Apple Pay",
      "checkout",
      "payments",
    ]);
  });

  it("parses a model's list and matches whole words, case ignored", () => {
    expect(parseTerms('Sure: ["Apple Pay", "apple pay", "x"]')).toEqual([
      "Apple Pay",
    ]);
    expect(mentionsTerms("is apple pay broken?", ["Apple Pay"])).toBe(
      "Apple Pay",
    );
    expect(mentionsTerms("pineapple payments", ["Apple Pay"])).toBeNull();
  });
});
