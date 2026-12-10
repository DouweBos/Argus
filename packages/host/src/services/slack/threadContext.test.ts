import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTION_LEAVE_THREAD } from "./blocks";
import { SlackBot } from "./bot";
import {
  BOT_USER,
  channelMessage,
  click,
  fakeSlack,
  mention,
  OWNER,
  STRANGER,
} from "./slack.testkit";

vi.mock("@argus/host/logger", () => ({ warn: vi.fn(), info: vi.fn() }));

const result = (text: string) =>
  JSON.stringify({ type: "result", subtype: "success", result: text });

describe("thread context", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("passes the discussion before a mid-thread mention along with it", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    slack.setHistory("1.0", [
      ["1.0", "USOMEONE", "The footer overlaps the cookie banner on iOS"],
      ["1.1", OWNER, "Yeah, and only below 400px"],
      ["1.2", OWNER, `<@${BOT_USER}> make it so!`],
    ]);
    const bot = new SlackBot(slack.deps);
    await bot.handleEnvelope(
      mention("make it so!", { thread_ts: "1.0", ts: "1.2" }),
    );

    const prompt = slack.started[0]!.prompt;
    expect(prompt).toContain(
      "Someone: The footer overlaps the cookie banner on iOS",
    );
    expect(prompt).toContain("Owner: Yeah, and only below 400px");
    expect(prompt).not.toContain("<@");
    expect(prompt.trim().endsWith("make it so!")).toBe(true);
    expect(slack.deps.telemetry.messageHandled).toHaveBeenCalledWith(
      expect.objectContaining({ thread_context: true }),
    );
  });

  it("treats a bare mention in a discussion as a request to help with it", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    slack.setHistory("1.0", [["1.0", "USOMEONE", "Why is CI red?"]]);
    const bot = new SlackBot(slack.deps);
    await bot.handleEnvelope(mention("", { thread_ts: "1.0", ts: "1.2" }));

    expect(slack.started[0]!.prompt).toContain("Why is CI red?");
    expect(slack.posts()).toEqual([]);
  });

  it("reads nothing for a mention that starts its own thread", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = new SlackBot(slack.deps);
    await bot.handleEnvelope(mention("fix it"));

    expect(slack.deps.api.threadReplies).not.toHaveBeenCalled();
    expect(slack.started[0]!.prompt).toBe("fix it");
  });
});

describe("leave thread", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function answered(slack: ReturnType<typeof fakeSlack>) {
    const bot = new SlackBot(slack.deps);
    await bot.handleEnvelope(mention("fix it"));
    bot.bridge.handleHostEvent("agent:started", {
      agent_id: "a1",
      session_id: "s1",
      parent_agent_id: null,
    });
    bot.bridge.handleHostEvent("agent:event:a1", result("Fixed."));
    bot.bridge.handleHostEvent("agent:status:a1", "idle");
    await vi.runAllTimersAsync();

    return bot;
  }

  it("stops answering replies once someone takes Argus out, until mentioned again", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    let now = 1_000_000;
    slack.deps.now = () => now;
    const bot = await answered(slack);
    const reply = slack.posts()[0]!;
    expect(JSON.stringify(reply.blocks)).toContain(ACTION_LEAVE_THREAD);

    await bot.handleEnvelope(
      click({
        actionId: ACTION_LEAVE_THREAD,
        value: "leave",
        messageTs: reply.ts,
        threadTs: "1.1",
        message: { text: reply.text, blocks: reply.blocks! },
      }),
    );
    const edited = slack.updates().at(-1)!;
    expect(edited.ts).toBe(reply.ts);
    expect(JSON.stringify(edited.blocks)).not.toContain(ACTION_LEAVE_THREAD);
    expect(edited.text).toBe("Fixed.");
    expect(JSON.stringify(edited.blocks)).toContain("took Argus out");

    now = 2_000_000;
    await bot.handleEnvelope(
      channelMessage("thanks, looks good", { thread_ts: "1.1", ts: "1500.1" }),
    );
    expect(slack.continued).toEqual([]);

    slack.setHistory("1.1", [
      ["1.1", OWNER, "fix it"],
      ["999.1", OWNER, "said before leaving"],
      ["1500.1", OWNER, "thanks, looks good"],
      ["1600.1", "USOMEONE", "but the header is off now"],
    ]);
    await bot.handleEnvelope(
      mention("can you check?", { thread_ts: "1.1", ts: "1700.1" }),
    );
    const sent = slack.continued[0]!.text;
    expect(sent).toContain("since you left");
    expect(sent).toContain("Someone: but the header is off now");
    expect(sent).not.toContain("said before leaving");
    expect(slack.threads.get("CWEB", "1.1")?.left).toBeNull();
    expect(slack.deps.telemetry.threadMembership).toHaveBeenCalledWith(
      "rejoined",
    );
  });

  it("offers no Leave thread in a DM", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = new SlackBot(slack.deps);
    const { dm } = await import("./slack.testkit");
    await bot.handleEnvelope(dm("fix it"));
    bot.bridge.handleHostEvent("agent:started", {
      agent_id: "a1",
      session_id: "s1",
      parent_agent_id: null,
    });
    bot.bridge.handleHostEvent("agent:event:a1", result("Fixed."));
    bot.bridge.handleHostEvent("agent:status:a1", "idle");
    await vi.runAllTimersAsync();

    expect(JSON.stringify(slack.posts().at(-1)!.blocks)).not.toContain(
      ACTION_LEAVE_THREAD,
    );
  });
});

describe("replies in a thread", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function started(slack: ReturnType<typeof fakeSlack>) {
    const bot = new SlackBot(slack.deps);
    await bot.handleEnvelope(mention("fix it"));
    bot.bridge.handleHostEvent("agent:started", {
      agent_id: "a1",
      session_id: "s1",
      parent_agent_id: null,
    });

    return bot;
  }

  it("follows the asker while it's just them and Argus", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = await started(slack);
    await bot.handleEnvelope(
      channelMessage("and the footer", { thread_ts: "1.1", ts: "1.2" }),
    );

    expect(slack.continued.map((c) => c.text)).toEqual(["and the footer"]);
  });

  it("leaves a reply to someone else alone", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = await started(slack);
    await bot.handleEnvelope(
      channelMessage("what do you think <@UJASON>?", {
        thread_ts: "1.1",
        ts: "1.2",
      }),
    );

    expect(slack.continued).toEqual([]);
  });

  it("needs a mention, the asker's too, once someone else joins in", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = await started(slack);
    await bot.handleEnvelope(
      channelMessage("stranger chiming in", {
        user: STRANGER,
        thread_ts: "1.1",
        ts: "1.2",
      }),
    );
    await bot.handleEnvelope(
      channelMessage("talking to the stranger", {
        thread_ts: "1.1",
        ts: "1.3",
      }),
    );
    expect(slack.continued).toEqual([]);
    expect(slack.posts()).toEqual([]);

    await bot.handleEnvelope(
      mention("check this too", { thread_ts: "1.1", ts: "1.4" }),
    );
    expect(slack.continued.map((c) => c.text)).toEqual(["check this too"]);

    // A stranger who addresses Argus hears why it won't help.
    await bot.handleEnvelope(
      mention("you can stay", { user: STRANGER, thread_ts: "1.1", ts: "1.5" }),
    );
    expect(slack.posts().at(-1)?.text).toContain("only take requests");
  });

  it("needs a mention in a discussion it joined partway", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = new SlackBot(slack.deps);
    await bot.handleEnvelope(
      mention("make it so", { thread_ts: "1.0", ts: "1.2" }),
    );
    await bot.handleEnvelope(
      channelMessage("thanks", { thread_ts: "1.0", ts: "1.3" }),
    );

    expect(slack.continued).toEqual([]);
  });

  it("catches a mention up on what others said since the agent's last turn", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = await started(slack);
    const shot = {
      url: "https://files.slack.com/shot.png",
      mimetype: "image/png",
      name: "image.png",
    };
    slack.setHistory("1.1", [
      ["1.1", OWNER, `<@${BOT_USER}> fix it`],
      ["1.15", BOT_USER, "Fixed."],
      ["1.2", STRANGER, `<@${BOT_USER}> don't embarrass me`],
      ["1.3", "UJASON", "Just got a DM from Argus", [shot]],
      ["1.4", STRANGER, "Not wrong"],
    ]);
    await bot.handleEnvelope(
      channelMessage("stranger chiming in", {
        user: STRANGER,
        thread_ts: "1.1",
        ts: "1.2",
      }),
    );
    await bot.handleEnvelope(
      mention("you shouldn't tell others this", {
        thread_ts: "1.1",
        ts: "1.5",
      }),
    );

    const sent = slack.continued[0]!;
    expect(sent.text).toContain("since your last turn");
    expect(sent.text).toContain("Someone: Just got a DM from Argus");
    expect(sent.text).toContain("[attached: image.png]");
    expect(sent.text).toContain("Someone: Not wrong");
    expect(sent.text).not.toContain("fix it");
    expect(sent.text).not.toContain("Fixed.");
    expect(sent.text.trim().endsWith("you shouldn't tell others this")).toBe(
      true,
    );
    expect(sent.images).toBe(1);
    expect(slack.deps.api.download).toHaveBeenCalledWith(
      shot.url,
      expect.any(Number),
    );

    // The next mention starts where this one left off.
    slack.setHistory("1.1", [
      ["1.1", OWNER, `<@${BOT_USER}> fix it`],
      ["1.4", STRANGER, "Not wrong"],
      ["1.5", OWNER, `<@${BOT_USER}> you shouldn't tell others this`],
      ["1.6", STRANGER, "let's keep the header blue"],
    ]);
    await bot.handleEnvelope(
      mention("update the spec with that", { thread_ts: "1.1", ts: "1.7" }),
    );
    const next = slack.continued[1]!.text;
    expect(next).toContain("Someone: let's keep the header blue");
    expect(next).not.toContain("Not wrong");
    expect(next).not.toContain("tell others");
  });

  it("names the people a message tags, without an @ or their ID", async () => {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const bot = new SlackBot(slack.deps);
    await bot.handleEnvelope(mention(`ask <@${OWNER}> and <@UJASON|jason>`));

    expect(slack.started[0]!.prompt).toBe("ask Owner and jason");
  });
});
