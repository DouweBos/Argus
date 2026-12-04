import { describe, expect, it } from "vitest";
import type { RemoteMessage, RemoteToolCall } from "../../lib/protocol";
import { isCallPending, pendingSubagentCalls, promptTitle } from "./pendingCalls";

const call = (
  id: string,
  extra: Partial<RemoteToolCall> = {},
): RemoteToolCall => ({
  id,
  name: "Bash",
  input: {},
  result_blocks: [],
  status: "done",
  ...extra,
});
const nest = (...calls: RemoteToolCall[]) =>
  calls.map((c) => ({ kind: "tool_use" as const, tool_call: c }));
const msg = (id: string, tool_calls: RemoteToolCall[]): RemoteMessage => ({
  id,
  role: "assistant",
  text_blocks: [],
  tool_calls,
  timestamp: 0,
});

describe("pendingSubagentCalls", () => {
  const secret = call("s1", {
    name: "mcp__argus__request_secret",
    input: { label: "Token" },
    status: "pending",
  });
  const deep = call("d1", { pending_permission: true });
  const messages = [
    msg("m1", [
      call("top", { status: "pending" }),
      call("agent1", {
        name: "Agent",
        status: "running",
        children: [
          { kind: "text", text: "looking" },
          ...nest(call("done"), secret),
        ],
      }),
    ]),
    msg("m2", [
      call("agent2", {
        name: "Agent",
        children: nest(call("inner", { name: "Agent", children: nest(deep) })),
      }),
    ]),
  ];
  const state = { prompts: {}, answered: {} };

  it("finds pending calls at any depth, in order, never top-level ones", () => {
    const found = pendingSubagentCalls(messages, (tc) =>
      isCallPending("a", tc, true, state),
    );
    expect(found.map((c) => c.id)).toEqual(["s1", "d1"]);
  });

  it("counts a live prompt and drops answered or saved-chat calls", () => {
    const pending = (live: boolean, s: Parameters<typeof isCallPending>[3]) =>
      pendingSubagentCalls(messages, (tc) => isCallPending("a", tc, live, s));
    expect(
      pending(true, { prompts: { "a:done": {} }, answered: { "a:s1": true } }).map(
        (c) => c.id,
      ),
    ).toEqual(["done", "d1"]);
    expect(pending(false, state)).toEqual([]);
  });

  it("heads each call by what it asks for", () => {
    expect(promptTitle(secret)).toBe("The agent needs a secret");
    expect(promptTitle(call("q", { name: "AskUserQuestion" }))).toBe(
      "Question from the agent",
    );
    expect(
      promptTitle(call("p", { name: "ExitPlanMode", input: { plan: "x" } })),
    ).toBe("Plan ready for review");
    expect(promptTitle(deep)).toBe("Permission needed");
  });
});
