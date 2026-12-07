import type { ConversationMessage } from "./types";
import { describe, expect, it } from "vitest";
import {
  deriveTitle,
  fromSavedMessages,
  UNTITLED_CONVERSATION,
} from "./reducer";

const reply: ConversationMessage = {
  id: "m",
  role: "assistant",
  textBlocks: ["done"],
  toolCalls: [],
  timestamp: 0,
};

describe("untitled conversations", () => {
  it("labels a history with no user turn as untitled", () => {
    expect(deriveTitle([reply])).toBe(UNTITLED_CONVERSATION);
  });

  it("doesn't restore the untitled label as the chat's title", () => {
    expect(
      fromSavedMessages([reply], { title: UNTITLED_CONVERSATION }).title,
    ).toBeUndefined();
    expect(fromSavedMessages([reply], { title: "Named" }).title).toBe("Named");
  });
});
