import type { AgentConversation, LlmStreamEvent } from "./types";
import { describe, expect, it } from "vitest";
import { emptyConversation, reduceEvent, withUserMessage } from "./reducer";

const usage = { input_tokens: 1, output_tokens: 1 };
const state = (s: "idle" | "requires_action" | "running"): LlmStreamEvent => ({
  type: "system",
  subtype: "session_state_changed",
  state: s,
});
const say = (text: string): LlmStreamEvent =>
  ({
    type: "assistant",
    message: { content: [{ type: "text", text }], model: "m", usage },
  }) as LlmStreamEvent;
const launch = (id: string, name: string): LlmStreamEvent =>
  ({
    type: "assistant",
    message: {
      content: [
        { type: "tool_use", id, name, input: { run_in_background: true } },
      ],
      model: "m",
      usage,
    },
  }) as LlmStreamEvent;
const launched = (id: string): LlmStreamEvent =>
  ({
    type: "user",
    message: {
      content: [{ type: "tool_result", tool_use_id: id, content: "started" }],
    },
  }) as LlmStreamEvent;
const started = (id: string): LlmStreamEvent => ({
  type: "system",
  subtype: "task_started",
  task_id: "t",
  tool_use_id: id,
  is_backgrounded: true,
});
const settled = (id: string): LlmStreamEvent => ({
  type: "system",
  subtype: "task_notification",
  task_id: "t",
  tool_use_id: id,
  status: "completed",
});
const done = (origin?: string): LlmStreamEvent =>
  ({
    type: "result",
    subtype: "success",
    duration_ms: 1,
    usage,
    ...(origin ? { origin: { kind: origin } } : {}),
  }) as LlmStreamEvent;

const fold = (conv: AgentConversation, events: LlmStreamEvent[]) =>
  events.reduce(reduceEvent, conv);

/** A turn you sent that starts a background call and ends while it runs. */
function backgroundTurn(name: string): AgentConversation {
  const sent = withUserMessage(emptyConversation(), "run it in the background");

  return fold(sent, [
    state("running"),
    launch("bg", name),
    started("bg"),
    launched("bg"),
    say("OK"),
    done(),
    state("idle"),
  ]);
}

const wakes = (conv: AgentConversation) =>
  conv.messages
    .filter((m) => m.wake)
    .map((m) => [m.wake!.reason, m.textBlocks[0]]);

describe("turns the agent took on its own", () => {
  it("marks the turn a finished background command started, as it starts", () => {
    const conv = fold(backgroundTurn("Bash"), [
      settled("bg"),
      state("running"),
    ]);

    expect(conv.messages.at(-1)?.wake).toEqual({ reason: "command" });
    expect(wakes(fold(conv, [say("Done"), done("task-notification")]))).toEqual(
      [["command", "A background command finished"]],
    );
  });

  it("names a background agent", () => {
    const conv = fold(backgroundTurn("Agent"), [
      settled("bg"),
      state("running"),
    ]);

    expect(wakes(conv)).toEqual([["agent", "A background agent finished"]]);
  });

  it("marks a scheduled check-in where its turn began, once the runner says so", () => {
    const conv = fold(backgroundTurn("Bash"), [
      done(),
      state("idle"),
      state("running"),
      say("Nothing left to do"),
      done("scheduled"),
      state("idle"),
    ]);
    const idx = conv.messages.findIndex((m) => m.wake);

    expect(conv.messages[idx]?.wake).toEqual({ reason: "scheduled" });
    expect(conv.messages[idx + 1]?.textBlocks).toEqual(["Nothing left to do"]);
  });

  it("leaves turns you sent alone, and a running state mid-turn", () => {
    let conv = backgroundTurn("Bash");
    conv = withUserMessage(conv, "and now?");
    conv = fold(conv, [
      state("running"),
      say("Asking"),
      state("requires_action"),
      settled("bg"),
      state("running"),
      say("Answered"),
      done(),
      state("idle"),
    ]);

    expect(wakes(conv)).toEqual([]);
  });

  it("doesn't label a turn with no runner origin and no settled task", () => {
    const conv = fold(backgroundTurn("Bash"), [
      state("running"),
      say("Hidden continue"),
      done(),
      state("idle"),
    ]);

    expect(wakes(conv)).toEqual([]);
  });
});
