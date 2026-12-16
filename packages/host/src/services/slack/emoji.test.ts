import { describe, expect, it } from "vitest";
import { renderSlackEmoji } from "./emoji";

describe("renderSlackEmoji", () => {
  it("renders known shortcodes and drops the rest", () => {
    expect(renderSlackEmoji("RN details tabs feedback :thread:")).toBe(
      "RN details tabs feedback 🧵",
    );
    expect(renderSlackEmoji(":rocket: Ship it :party-parrot: now")).toBe(
      "🚀 Ship it now",
    );
    expect(renderSlackEmoji("Nice :+1::skin-tone-3:")).toBe("Nice 👍");
  });

  it("leaves times and plain colons alone", () => {
    expect(renderSlackEmoji("Standup at 10:30:45: notes")).toBe(
      "Standup at 10:30:45: notes",
    );
    expect(renderSlackEmoji("See https://example.com")).toBe(
      "See https://example.com",
    );
  });
});
