import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SlackApiError } from "./api";
import { SlackBot } from "./bot";
import { fakeSlack, mention } from "./slack.testkit";

vi.mock("@argus/host/logger", () => ({ warn: vi.fn(), info: vi.fn() }));

const tool = (name: string, input: object) =>
  JSON.stringify({
    type: "assistant",
    message: { content: [{ type: "tool_use", name, input }] },
  });

async function working(slack: ReturnType<typeof fakeSlack>): Promise<SlackBot> {
  const bot = new SlackBot(slack.deps);
  await bot.handleEnvelope(mention("fix it"));
  bot.bridge.handleHostEvent("agent:started", {
    agent_id: "a1",
    session_id: "s1",
    parent_agent_id: null,
  });
  await vi.advanceTimersByTimeAsync(5000);

  return bot;
}

describe("thread status", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("follows the work and leaves the message that asked alone", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = await working(slack);
    expect(slack.statusOn("1.1")).toBe("is thinking");

    bot.bridge.handleHostEvent("agent:event:a1", tool("Read", {}));
    await vi.advanceTimersByTimeAsync(5000);
    expect(slack.statusOn("1.1")).toBe("is reading files");
    expect(slack.reactions).toEqual([]);
  });

  it("refreshes before Slack's two-minute timeout", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    await working(slack);
    const before = slack.statuses.length;

    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(slack.statuses.length - before).toBe(3);
    expect(slack.statuses.at(-1)?.status).toBe("is thinking");
  });

  it("clears while a permission prompt waits on you", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = await working(slack);
    bot.bridge.handleHostEvent("agent:permission:a1", {
      tool_use_id: "tu1",
      tool_name: "Bash",
      tool_input: { command: "rm -rf build" },
    });
    await vi.advanceTimersByTimeAsync(5000);

    expect(slack.statuses.at(-1)?.status).toBe("");
    const before = slack.statuses.length;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(slack.statuses).toHaveLength(before);
  });

  it("falls back to reactions when Slack refuses it", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    slack.failThreadStatus(
      new SlackApiError("assistant.threads.setStatus", "method_deprecated"),
    );
    await working(slack);

    expect(slack.reactionsOn("1.1")).toEqual(["hourglass_flowing_sand"]);
    expect(slack.deps.telemetry.statusFallback).toHaveBeenCalledWith(
      "thread_status_refused",
    );
    expect(slack.warnings).toEqual([]);
  });

  it("keeps the status when Slack is only rate limiting", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    slack.failThreadStatus(
      new SlackApiError("assistant.threads.setStatus", "ratelimited"),
    );
    await working(slack);

    expect(slack.reactions).toEqual([]);
    expect(slack.posts()).toEqual([]);
  });
});
