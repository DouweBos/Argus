import { describe, expect, it } from "vitest";
import {
  ASK_TEAMMATE_TOOL,
  askTeammateConversation,
  toolLabel,
  toolSummary,
} from "./helpers";

describe("ask_teammate", () => {
  it("is labelled by the teammate it asks", () => {
    expect(toolLabel(ASK_TEAMMATE_TOOL, { handle: "@reviewer" }, true)).toBe(
      "Asking @reviewer…",
    );
    expect(toolLabel(ASK_TEAMMATE_TOOL, { handle: "reviewer" }, false)).toBe(
      "Asked @reviewer",
    );
  });

  it("summarises as the question, clipped to 80 characters", () => {
    expect(toolSummary(ASK_TEAMMATE_TOOL, { message: "Is it safe?" })).toBe(
      "Is it safe?",
    );
    expect(toolSummary(ASK_TEAMMATE_TOOL, { message: "x".repeat(100) })).toBe(
      `${"x".repeat(80)}…`,
    );
  });

  it("splits the conversation link off the answer", () => {
    expect(
      askTeammateConversation(
        ASK_TEAMMATE_TOOL,
        "Cap it at five.\n\n[Conversation with @reviewer](argus://teammates/t%2F1/threads/th1)",
      ),
    ).toEqual({
      answer: "Cap it at five.",
      path: "/teammates/t%2F1/threads/th1",
    });
    expect(
      askTeammateConversation(ASK_TEAMMATE_TOOL, [
        {
          type: "text",
          text: "Yes.\n\n[Conversation with @qa](argus://teammates/t2/threads/th2)",
        },
      ]),
    ).toEqual({ answer: "Yes.", path: "/teammates/t2/threads/th2" });
  });

  it("finds no conversation without the link, or on another tool", () => {
    expect(
      askTeammateConversation(ASK_TEAMMATE_TOOL, "Cap it at five."),
    ).toBeNull();
    expect(askTeammateConversation(ASK_TEAMMATE_TOOL, undefined)).toBeNull();
    expect(
      askTeammateConversation(
        "Bash",
        "[Conversation with @qa](argus://teammates/t2/threads/th2)",
      ),
    ).toBeNull();
  });

  it("leaves other tools named as they are", () => {
    expect(toolLabel("Bash", {}, true)).toBe("Bash");
  });
});
