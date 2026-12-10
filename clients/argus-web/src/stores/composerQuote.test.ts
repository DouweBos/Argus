// @vitest-environment jsdom
import type { Transport } from "@argus/remote-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAgentsStore } from "./agents";
import { useComposerQuoteStore } from "./composerQuote";
import { useConnectionStore } from "./connection";
import { resetHostStores } from "./hostSync";
import { pendingSwitchHint, useRunnerSwitchStore } from "./runnerSwitch";
import { useTranscriptsStore } from "./transcripts";

function fakeTransport(handlers: Record<string, (p: unknown) => unknown>) {
  const request = vi.fn(async (method: string, params: unknown) => {
    const handler = handlers[method];
    if (!handler) {
      throw Object.assign(new Error(`no ${method}`), { code: "not_found" });
    }

    return handler(params);
  });
  useConnectionStore.setState({
    transport: { request } as unknown as Transport,
    connection: "ready",
  });

  return request;
}

const quote = {
  message_id: "m1",
  role: "assistant" as const,
  text: "The build fails on iOS only.",
};

afterEach(() => resetHostStores());

describe("reply quote", () => {
  it("holds one agent's quote, cleared by that agent or outright", () => {
    const { reply, clear } = useComposerQuoteStore.getState();
    reply("a1", quote);
    clear("a2");
    expect(useComposerQuoteStore.getState().quote?.agentId).toBe("a1");
    clear("a1");
    expect(useComposerQuoteStore.getState().quote).toBeNull();
    reply("a1", quote);
    reply("a2", quote);
    expect(useComposerQuoteStore.getState().quote?.agentId).toBe("a2");
  });

  it("sends the quote's id and text, and shows it on the optimistic bubble", async () => {
    const request = fakeTransport({
      "agents.send": () => ({ queued: false }),
      "agents.transcript": () => ({ messages: [], next_after: null }),
    });
    await useTranscriptsStore
      .getState()
      .sendMessage("a1", "Why?", undefined, undefined, quote);
    expect(request).toHaveBeenCalledWith("agents.send", {
      agent_id: "a1",
      message: "Why?",
      quote: { message_id: "m1", text: quote.text },
    });
    expect(useTranscriptsStore.getState().optimisticByAgent.a1?.[0]?.quote).toEqual(
      quote,
    );
  });

  it("sends no quote when there is none", async () => {
    const request = fakeTransport({
      "agents.send": () => ({ queued: false }),
      "agents.transcript": () => ({ messages: [], next_after: null }),
    });
    await useTranscriptsStore.getState().sendMessage("a1", "Hi");
    expect(request).toHaveBeenCalledWith("agents.send", {
      agent_id: "a1",
      message: "Hi",
    });
  });

  it("queues a reply with its quote", async () => {
    const request = fakeTransport({ "agents.queue_add": () => ({}) });
    await useAgentsStore
      .getState()
      .queueMessage("a1", "Then this", undefined, "Then this", quote);
    expect(request).toHaveBeenCalledWith("agents.queue_add", {
      agent_id: "a1",
      message: "Then this",
      quote: { message_id: "m1", text: quote.text },
    });
  });
});

describe("runner switch", () => {
  const codex = { id: "codex", display_name: "Codex" };

  it("remembers a deferred switch until the status shows the new runner", async () => {
    const request = fakeTransport({
      "agents.switch_runner": () => ({ deferred: true }),
    });
    const deferred = await useRunnerSwitchStore
      .getState()
      .switchRunner("a1", codex, "gpt-5.5");
    expect(deferred).toBe(true);
    expect(request).toHaveBeenCalledWith("agents.switch_runner", {
      agent_id: "a1",
      runner_id: "codex",
      model: "gpt-5.5",
    });
    const pending = useRunnerSwitchStore.getState().pendingByAgent.a1;
    expect(
      pendingSwitchHint(pending, {
        agent_id: "a1",
        runner_id: "claude-code",
      } as never),
    ).toBe("Switches to Codex when this reply finishes");
    expect(
      pendingSwitchHint(pending, { agent_id: "a1", runner_id: "codex" } as never),
    ).toBeNull();
  });

  it("has nothing to wait on when the switch lands at once", async () => {
    fakeTransport({ "agents.switch_runner": () => ({ deferred: false }) });
    await useRunnerSwitchStore.getState().switchRunner("a1", codex, null);
    expect(useRunnerSwitchStore.getState().pendingByAgent.a1).toBeUndefined();
  });
});
