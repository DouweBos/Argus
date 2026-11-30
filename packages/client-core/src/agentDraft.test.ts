import type { RemoteMessage } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  type HeldDraft,
  applyDraft,
  draftSettledBy,
  type RemoteAgentDraftEvent,
} from "./agentDraft";

function batch(
  id: string,
  offset: number,
  text: string,
  kind: "text" | "thinking" = "text",
): RemoteAgentDraftEvent {
  return { agent_id: "a", draft: { id, kind, offset, text } };
}

const held = (text: string, id = "b1"): HeldDraft => ({
  id,
  kind: "text",
  text,
});

describe("applyDraft", () => {
  it("starts a block at offset 0", () => {
    expect(applyDraft(undefined, batch("b1", 0, "Hel"))).toEqual(held("Hel"));
  });

  it("appends at the held length", () => {
    expect(applyDraft(held("Hel"), batch("b1", 3, "lo"))).toEqual(
      held("Hello"),
    );
  });

  it("rewrites from an earlier offset", () => {
    expect(applyDraft(held("Hello"), batch("b1", 4, "!"))).toEqual(
      held("Hell!"),
    );
  });

  it("replaces the held draft when a new block starts", () => {
    expect(applyDraft(held("old"), batch("b2", 0, "hmm", "thinking"))).toEqual({
      id: "b2",
      kind: "thinking",
      text: "hmm",
    });
  });

  it("drops a batch past the held text", () => {
    expect(applyDraft(held("Hel"), batch("b1", 5, "x"))).toBeNull();
  });

  it("drops a batch for another block that doesn't start it", () => {
    expect(applyDraft(held("Hel"), batch("b2", 3, "x"))).toBeNull();
    expect(applyDraft(undefined, batch("b1", 3, "x"))).toBeNull();
  });

  it("clears on null", () => {
    expect(applyDraft(held("Hel"), { agent_id: "a", draft: null })).toBeNull();
  });

  it("counts offsets in UTF-16 code units", () => {
    const start = applyDraft(undefined, batch("b1", 0, "Hi 👋"));
    expect(start?.text.length).toBe(5);
    expect(applyDraft(start, batch("b1", 5, " there"))?.text).toBe(
      "Hi 👋 there",
    );
  });
});

describe("draftSettledBy", () => {
  const msg = (text: string, role: RemoteMessage["role"] = "assistant") =>
    ({ id: "m", role, text_blocks: [text], tool_calls: [] }) as RemoteMessage;

  it("finds the finished message for a text draft", () => {
    expect(draftSettledBy(held("Hello wor"), [msg("Hello world")])).toBe(true);
  });

  it("ignores other messages, thinking and empty drafts", () => {
    expect(draftSettledBy(held("Hello"), [msg("Bye")])).toBe(false);
    expect(draftSettledBy(held("Hello"), [msg("Hello", "user")])).toBe(false);
    expect(
      draftSettledBy({ id: "b", kind: "thinking", text: "Hello" }, [
        msg("Hello"),
      ]),
    ).toBe(false);
    expect(draftSettledBy(held("  "), [msg("anything")])).toBe(false);
  });
});
