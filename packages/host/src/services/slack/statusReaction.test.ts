import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SlackApiError } from "./api";
import { SlackBot } from "./bot";
import { fakeSlack, mention } from "./slack.testkit";
import { REACTIONS_WARNING } from "./statusReaction";

vi.mock("@argus/host/logger", () => ({ warn: vi.fn(), info: vi.fn() }));

const result = (text: string) =>
  JSON.stringify({ type: "result", subtype: "success", result: text });

async function working(slack: ReturnType<typeof fakeSlack>): Promise<SlackBot> {
  const bot = new SlackBot(slack.deps);
  await bot.handleEnvelope(mention("fix it"));
  bot.bridge.handleHostEvent("agent:started", {
    agent_id: "a1",
    session_id: "s1",
    parent_agent_id: null,
  });
  await vi.runAllTimersAsync();

  return bot;
}

/** A workspace that refuses thread status, so turns fall back to reactions. */
function reactingSlack() {
  const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
  slack.failThreadStatus(
    new SlackApiError("assistant.threads.setStatus", "method_deprecated"),
  );

  return slack;
}

describe("status reactions", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows waiting on you while a permission prompt is open", async () => {
    const slack = reactingSlack();
    const bot = await working(slack);
    bot.bridge.handleHostEvent("agent:permission:a1", {
      tool_use_id: "tu1",
      tool_name: "Bash",
      tool_input: { command: "rm -rf build" },
    });
    await vi.runAllTimersAsync();

    expect(slack.reactionsOn("1.1")).toEqual(["raised_hand"]);
  });

  it("keeps an earlier ask's ending and moves the working reaction to the new ask", async () => {
    const slack = reactingSlack();
    const bot = await working(slack);
    bot.bridge.handleHostEvent("agent:event:a1", result("First."));
    bot.bridge.handleHostEvent("agent:status:a1", "idle");
    await vi.runAllTimersAsync();

    await bot.handleEnvelope(
      mention("and the footer", { thread_ts: "1.1", ts: "1.5" }),
    );
    await vi.runAllTimersAsync();
    expect(slack.reactionsOn("1.1")).toEqual(["white_check_mark"]);
    expect(slack.reactionsOn("1.5")).toEqual(["hourglass_flowing_sand"]);

    // A follow-up while it works takes the reaction over.
    await bot.handleEnvelope(
      mention("also the nav", { thread_ts: "1.1", ts: "1.6" }),
    );
    await vi.runAllTimersAsync();
    expect(slack.reactionsOn("1.5")).toEqual([]);
    expect(slack.reactionsOn("1.6")).toEqual(["hourglass_flowing_sand"]);
  });

  it("ends a stopped turn on stop with one short reply carrying the links", async () => {
    const slack = reactingSlack();
    const bot = await working(slack);
    bot.bridge.handleHostEvent("agent:status:a1", "stopped");
    await vi.runAllTimersAsync();

    expect(slack.reactionsOn("1.1")).toEqual(["black_square_for_stop"]);
    expect(slack.posts()).toHaveLength(1);
    expect(slack.posts()[0]!.text).toBe("Stopped.");
    expect(JSON.stringify(slack.posts()[0]!.blocks)).toContain("Open in Argus");
  });

  it("marks a crash failed with the reason as the only message", async () => {
    const slack = reactingSlack();
    const bot = await working(slack);
    bot.bridge.handleHostEvent("agent:status:a1", "error");
    await vi.runAllTimersAsync();

    expect(slack.reactionsOn("1.1")).toEqual(["x"]);
    expect(slack.posts()).toHaveLength(1);
    expect(slack.posts()[0]!.text).toMatch(/^Stopped: /);
    expect(JSON.stringify(slack.posts()[0]!.blocks)).toContain("Open in Argus");
  });

  it("leaves done alone when an idle agent is stopped later", async () => {
    const slack = reactingSlack();
    const bot = await working(slack);
    bot.bridge.handleHostEvent("agent:event:a1", result("Fixed."));
    bot.bridge.handleHostEvent("agent:status:a1", "idle");
    await vi.runAllTimersAsync();
    bot.bridge.handleHostEvent("agent:status:a1", "stopped");
    await vi.runAllTimersAsync();

    expect(slack.reactionsOn("1.1")).toEqual(["white_check_mark"]);
    expect(slack.posts()).toHaveLength(1);
  });

  it("falls back to a status message once the app turns out to lack the scope", async () => {
    const slack = reactingSlack();
    slack.failReactions(new SlackApiError("reactions.add", "missing_scope"));
    const bot = await working(slack);
    bot.bridge.handleHostEvent("agent:event:a1", result("Fixed."));
    bot.bridge.handleHostEvent("agent:status:a1", "idle");
    await vi.runAllTimersAsync();

    const [status, reply] = slack.posts();
    expect(status!.text).toBe("Working on it: starting up");
    expect(slack.updates().at(-1)).toMatchObject({
      ts: status!.ts,
      text: "Done",
    });
    expect(reply!.text).toBe("Fixed.");
    expect(slack.warnings).toEqual([REACTIONS_WARNING]);

    // Later turns don't keep asking Slack.
    await bot.handleEnvelope(mention("more", { thread_ts: "1.1", ts: "1.5" }));
    expect(slack.deps.api.addReaction).toHaveBeenCalledTimes(1);
    expect(slack.posts().at(-1)!.text).toBe("Working on it: thinking");
    expect(slack.deps.telemetry.statusFallback).toHaveBeenCalledWith(
      "missing_scope",
    );
    expect(slack.deps.telemetry.statusFallback).toHaveBeenCalledTimes(2);
  });

  it("tries again an hour later and clears the warning once the app can react", async () => {
    const slack = reactingSlack();
    let now = 0;
    slack.deps.now = () => now;
    slack.failReactions(new SlackApiError("reactions.add", "missing_scope"));
    const bot = await working(slack);
    bot.bridge.handleHostEvent("agent:event:a1", result("Fixed."));
    bot.bridge.handleHostEvent("agent:status:a1", "idle");
    await vi.runAllTimersAsync();

    slack.failReactions(null);
    now = 60 * 60_000;
    const before = slack.posts().length;
    await bot.handleEnvelope(mention("more", { thread_ts: "1.1", ts: "1.5" }));

    expect(slack.reactionsOn("1.5")).toEqual(["eyes"]);
    expect(slack.posts()).toHaveLength(before);
    expect(slack.warnings).toEqual([REACTIONS_WARNING, null]);
  });

  it("never fails the reply when a reaction can't be added", async () => {
    const slack = reactingSlack();
    slack.failReactions(
      new SlackApiError("reactions.add", "message_not_found"),
    );
    const bot = await working(slack);
    bot.bridge.handleHostEvent("agent:event:a1", result("Fixed."));
    bot.bridge.handleHostEvent("agent:status:a1", "idle");
    await vi.runAllTimersAsync();

    expect(slack.posts().map((p) => p.text)).toEqual(["Fixed."]);
    expect(slack.warnings).toEqual([]);
  });
});
