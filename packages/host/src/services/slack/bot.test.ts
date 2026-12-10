import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACTION_ALLOW,
  ACTION_DENY,
  ACTION_PICK_PROJECT,
  ACTION_RESUME,
  projectToken,
} from "./blocks";
import { SlackBot } from "./bot";
import {
  channelMessage,
  click,
  dm,
  fakeSlack,
  mention,
  OWNER,
  STRANGER,
} from "./slack.testkit";

vi.mock("@argus/host/logger", () => ({ warn: vi.fn(), info: vi.fn() }));

describe("slackBot", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  describe("routing", () => {
    it("starts a mapped channel's mention in its project", async () => {
      const slack = fakeSlack(vi.fn, {
        mappings: [
          { channel_id: "CWEB", channel_name: "web", repo_root: "/work/web" },
        ],
      });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("fix the header"));

      expect(slack.started).toEqual([
        { repoRoot: "/work/web", prompt: "fix the header", images: 0 },
      ]);
      const thread = slack.threads.get("CWEB", "1.1");
      expect(thread).toMatchObject({ sessionId: "s1", repoRoot: "/work/web" });
      expect(slack.posts()).toEqual([]);
      expect(slack.statusOn("1.1")).toBe("is starting up");
      expect(slack.deps.telemetry.messageHandled).toHaveBeenCalledWith({
        kind: "mention",
        outcome: "started",
        has_images: false,
        thread_context: false,
      });
    });

    it("hands a message addressed to a teammate to a conversation with it", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/ios" });
      slack.deps.teammateByHandle = (handle) =>
        handle === "ci-fixer" ? { id: "t1", name: "CI Fixer" } : null;
      let starts = 0;
      slack.deps.startTeammate = async () => {
        starts++;

        return {
          sessionId: "teammate-thread-th1",
          agentId: "teammate-th1",
          threadId: "th1",
        };
      };
      const bot = new SlackBot(slack.deps);

      await bot.handleEnvelope(mention("@ci-fixer why is main red?"));
      await bot.handleEnvelope(
        mention("and the iOS job?", { thread_ts: "1.1", ts: "1.2" }),
      );

      expect(slack.started).toEqual([]);
      expect(starts).toBe(1);
      expect(slack.continued.map((c) => c.text)).toEqual([
        "why is main red?",
        "and the iOS job?",
      ]);
      expect(slack.threads.get("CWEB", "1.1")?.teammate).toEqual({
        teammateId: "t1",
        threadId: "th1",
        name: "CI Fixer",
      });
    });

    it("only hands a message to a teammate when it starts with @handle", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/ios" });
      slack.deps.teammateByHandle = (handle) =>
        handle === "reviewer" ? { id: "t1", name: "PR Reviewer" } : null;
      let starts = 0;
      slack.deps.startTeammate = async () => {
        starts++;

        return { sessionId: "s", agentId: "a", threadId: "th" };
      };
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("reviewer said the build is flaky"));
      await bot.handleEnvelope(mention("reviewer: look at #37", { ts: "1.5" }));

      expect(starts).toBe(0);
      expect(slack.started.map((s) => s.prompt)).toEqual([
        "reviewer said the build is flaky",
        "reviewer: look at #37",
      ]);
    });

    it("treats an unknown handle as an ordinary request", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/ios" });
      slack.deps.teammateByHandle = () => null;
      await new SlackBot(slack.deps).handleEnvelope(mention("@nobody fix it"));

      expect(slack.started[0]?.prompt).toBe("@nobody fix it");
    });

    it("uses the default project for an unmapped channel", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/ios" });
      await new SlackBot(slack.deps).handleEnvelope(
        mention("hi", { channel: "COTHER" }),
      );

      expect(slack.started[0]?.repoRoot).toBe("/work/ios");
    });

    it("asks which project in a DM, then starts there on a pick", async () => {
      const slack = fakeSlack(vi.fn);
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(dm("add dark mode"));

      expect(slack.started).toEqual([]);
      // Only the asker sees the question.
      expect(slack.posts()).toEqual([]);
      const picker = slack.ephemerals()[0]!;
      expect(picker.user).toBe("UOWNER");
      expect(picker.threadTs).toBe("2.1");
      expect(picker.text).toBe("Which project should I work in?");
      expect(JSON.stringify(picker.blocks)).not.toContain("/work/");

      // Slack leaves the thread out of a click on an ephemeral message.
      await bot.handleEnvelope(
        click({
          actionId: `${ACTION_PICK_PROJECT}:${projectToken("/work/ios")}`,
          value: projectToken("/work/ios"),
          channel: "DOWNER",
          messageTs: "8.1",
          threadTs: "2.1",
          ephemeral: true,
        }),
      );
      expect(slack.started).toEqual([
        { repoRoot: "/work/ios", prompt: "add dark mode", images: 0 },
      ]);
      expect(slack.responses[0]).toMatchObject({ text: "Working in *ios*." });
      expect(slack.threads.get("DOWNER", "2.1")?.pending).toBeNull();
    });

    it("sends thread replies to the thread's agent", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("start"));
      slack.threads.put("CWEB", "1.1", { agentId: "a1" });

      await bot.handleEnvelope(
        channelMessage("also the footer", { ts: "1.5", thread_ts: "1.1" }),
      );
      expect(slack.continued).toEqual([
        {
          text: "also the footer",
          author: "Owner (Slack)",
          images: 0,
          authorUrl: "https://acme.slack.com/archives/CWEB/p15",
        },
      ]);
      expect(slack.deps.telemetry.messageHandled).toHaveBeenLastCalledWith({
        kind: "thread_reply",
        outcome: "continued",
        has_images: false,
        thread_context: false,
      });
    });

    it("keeps following the asker's unmentioned replies in its own thread", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("start"));
      slack.threads.put("CWEB", "1.1", { agentId: "a1" });

      for (const [ts, text] of [
        ["1.2", "also the footer"],
        ["1.3", "and the sidebar"],
        ["1.4", "and the nav"],
      ]) {
        await bot.handleEnvelope(
          channelMessage(text, { ts, thread_ts: "1.1" }),
        );
      }

      expect(slack.continued.map((c) => c.text)).toEqual([
        "also the footer",
        "and the sidebar",
        "and the nav",
      ]);
      expect(slack.threads.get("CWEB", "1.1")?.crowded).toBeFalsy();
    });

    it("stays mention-only after being mentioned into someone else's discussion", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(
        mention("make it so", { thread_ts: "1.0", ts: "1.2" }),
      );
      slack.threads.put("CWEB", "1.0", { agentId: "a1" });
      await bot.handleEnvelope(
        channelMessage("thanks", { thread_ts: "1.0", ts: "1.3" }),
      );
      await bot.handleEnvelope(
        channelMessage("one more thing", { thread_ts: "1.0", ts: "1.4" }),
      );

      expect(slack.threads.get("CWEB", "1.0")?.crowded).toBe(true);
      expect(slack.continued).toEqual([]);
    });

    it("ignores channel chatter outside its threads but hands it to automations", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      await new SlackBot(slack.deps).handleEnvelope(channelMessage("lunch?"));

      expect(slack.calls).toEqual([]);
      expect(slack.deps.onChannelMessage).toHaveBeenCalledWith(
        expect.objectContaining({ channel: "CWEB", text: "lunch?" }),
      );
    });

    it("handles a mention once though Slack sends it twice", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("go"));
      await bot.handleEnvelope(mention("go"));

      expect(slack.started).toHaveLength(1);
    });

    it("passes image attachments to the agent and names the rest", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      await new SlackBot(slack.deps).handleEnvelope(
        mention("match this", {
          files: [
            {
              url_private_download: "https://files.slack.com/a.png",
              mimetype: "image/png",
              name: "a.png",
            },
            {
              url_private_download: "https://files.slack.com/b.pdf",
              mimetype: "application/pdf",
              name: "b.pdf",
            },
          ],
        }),
      );

      expect(slack.started[0]).toEqual({
        repoRoot: "/work/web",
        prompt: "match this\n\n(Also attached in Slack, not passed on: b.pdf)",
        images: 1,
      });
    });
  });

  describe("allowlist", () => {
    it("refuses a stranger once per thread and starts nothing", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("rm -rf", { user: STRANGER }));
      await bot.handleEnvelope(
        mention("again", { user: STRANGER, ts: "1.2", thread_ts: "1.1" }),
      );

      expect(slack.started).toEqual([]);
      expect(slack.posts()).toHaveLength(1);
      expect(slack.posts()[0]?.text).toContain("only take requests");
    });

    it("lets allowlisted members in alongside the owner", async () => {
      const slack = fakeSlack(vi.fn, {
        defaultProject: "/work/web",
        allowedUsers: [{ user_id: STRANGER, name: "Friend" }],
      });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("one", { user: STRANGER }));
      await bot.handleEnvelope(mention("two", { ts: "1.9" }));

      expect(slack.started).toHaveLength(2);
    });

    it("refuses everyone until the bot is claimed, then the claimer drives it", async () => {
      const slack = fakeSlack(vi.fn, {
        owner: null,
        claimCode: "123456",
        defaultProject: "/work/web",
      });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("hi"));
      expect(slack.posts()[0]?.text).toContain("isn't claimed yet");

      await bot.handleEnvelope(
        dm("claim 123456", { user: STRANGER, ts: "2.2" }),
      );
      expect(slack.config().owner).toEqual({
        user_id: STRANGER,
        name: "Someone",
      });
      expect(slack.config().claimCode).toBeNull();

      await bot.handleEnvelope(mention("go", { user: STRANGER, ts: "1.3" }));
      expect(slack.started).toHaveLength(1);
    });

    it("rotates the claim code after repeated wrong guesses", async () => {
      const slack = fakeSlack(vi.fn, { owner: null, claimCode: "123456" });
      const bot = new SlackBot(slack.deps);
      for (let i = 0; i < 5; i++) {
        await bot.handleEnvelope(dm("000000", { ts: `2.${i + 10}` }));
      }

      expect(slack.config().owner).toBeNull();
      expect(slack.config().claimCode).not.toBe("123456");
    });
  });

  describe("permissions", () => {
    async function withPrompt(opts: { ephemeralFails?: boolean } = {}) {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      if (opts.ephemeralFails) {
        vi.spyOn(slack.deps.api, "postEphemeral").mockImplementation(
          async () => {
            throw new Error("user_not_in_channel");
          },
        );
      }
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("deploy"));
      slack.threads.put("CWEB", "1.1", { agentId: "a1" });
      slack.pending.set("a1:tu1", {
        toolName: "Bash",
        toolInput: { command: "pnpm deploy" },
      });
      bot.bridge.handleHostEvent("agent:permission:a1", {
        tool_use_id: "tu1",
        tool_name: "Bash",
        tool_input: { command: "pnpm deploy" },
      });
      await vi.runAllTimersAsync();
      const prompt = [...slack.ephemerals(), ...slack.posts()].find((p) =>
        p.text.includes("wants to use Bash"),
      )!;
      const actions = prompt.blocks?.find(
        (b) => b.type === "actions",
      ) as unknown as { elements: { action_id: string; value: string }[] };

      return { slack, bot, prompt, actions };
    }

    it("shows Approve / Deny to the asker alone and answers in place", async () => {
      const { slack, bot, prompt, actions } = await withPrompt();
      expect(prompt).toMatchObject({
        kind: "ephemeral",
        user: OWNER,
        threadTs: "1.1",
      });
      expect(slack.posts()).toEqual([]);
      expect(actions.elements.map((e) => e.action_id)).toEqual([
        ACTION_ALLOW,
        ACTION_DENY,
      ]);

      await bot.handleEnvelope(
        click({
          actionId: ACTION_ALLOW,
          value: actions.elements[0]!.value,
          messageTs: "9.9",
          threadTs: "1.1",
          ephemeral: true,
        }),
      );
      expect(slack.deps.respondToPermission).toHaveBeenCalledWith(
        "a1",
        "tu1",
        "allow",
      );
      expect(slack.deps.telemetry.permissionAnswered).toHaveBeenCalledWith(
        "allow",
      );

      bot.bridge.handleHostEvent("agent:permission-resolved:a1", {
        tool_use_id: "tu1",
        decision: "allow",
      });
      await vi.runAllTimersAsync();
      expect(slack.responses).toEqual([
        expect.objectContaining({ text: "Approved: `Bash`" }),
      ]);
      expect(slack.updates()).toEqual([]);
    });

    it("ignores a stranger's click", async () => {
      const { slack, bot } = await withPrompt();
      const value = JSON.stringify({ a: "a1", t: "tu1" });
      await bot.handleEnvelope(
        click({
          actionId: ACTION_DENY,
          value,
          user: STRANGER,
          messageTs: "9.9",
          threadTs: "1.1",
          ephemeral: true,
        }),
      );

      expect(slack.deps.respondToPermission).not.toHaveBeenCalled();
    });

    it("won't answer for an agent from another channel", async () => {
      const { slack, bot } = await withPrompt();
      const value = JSON.stringify({ a: "a1", t: "tu1" });
      await bot.handleEnvelope(
        click({
          actionId: ACTION_ALLOW,
          value,
          messageTs: "5.5",
          threadTs: "5.5",
          channel: "COTHER",
          ephemeral: true,
        }),
      );

      expect(slack.deps.respondToPermission).not.toHaveBeenCalled();
    });

    it("says a prompt answered on the Mac or phone was answered once it's clicked", async () => {
      const { slack, bot, actions } = await withPrompt();
      slack.pending.delete("a1:tu1");
      bot.bridge.handleHostEvent("agent:permission-resolved:a1", {
        tool_use_id: "tu1",
        decision: "deny",
      });
      await vi.runAllTimersAsync();
      expect(slack.responses).toEqual([]);

      await bot.handleEnvelope(
        click({
          actionId: ACTION_ALLOW,
          value: actions.elements[0]!.value,
          messageTs: "9.9",
          threadTs: "1.1",
          ephemeral: true,
        }),
      );
      expect(slack.deps.respondToPermission).not.toHaveBeenCalled();
      expect(slack.responses).toEqual([
        expect.objectContaining({ text: "That request was already answered." }),
      ]);
      expect(slack.posts()).toEqual([]);
    });

    it("falls back to the thread, naming who answered without a mention", async () => {
      const { slack, bot, prompt, actions } = await withPrompt({
        ephemeralFails: true,
      });
      expect(prompt.kind).toBe("post");

      await bot.handleEnvelope(
        click({
          actionId: ACTION_ALLOW,
          value: actions.elements[0]!.value,
          messageTs: prompt.ts,
          threadTs: "1.1",
        }),
      );
      bot.bridge.handleHostEvent("agent:permission-resolved:a1", {
        tool_use_id: "tu1",
        decision: "allow",
      });
      await vi.runAllTimersAsync();

      expect(slack.updates().find((u) => u.ts === prompt.ts)?.text).toBe(
        "Approved by Owner: `Bash`",
      );
    });

    it("marks a thread prompt answered on the Mac or phone as answered in Argus", async () => {
      const { slack, bot, prompt } = await withPrompt({ ephemeralFails: true });
      bot.bridge.handleHostEvent("agent:permission-resolved:a1", {
        tool_use_id: "tu1",
        decision: "deny",
      });
      await vi.runAllTimersAsync();

      expect(slack.updates().find((u) => u.ts === prompt.ts)?.text).toBe(
        "Denied in Argus: `Bash`",
      );
    });
  });

  describe("thread output", () => {
    it("shows the work as thread status and posts the reply as mrkdwn with its links", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("fix it"));
      bot.bridge.handleHostEvent("agent:started", {
        agent_id: "a1",
        session_id: "s1",
        parent_agent_id: null,
      });
      const tool = (name: string, input: object) =>
        JSON.stringify({
          type: "assistant",
          message: { content: [{ type: "tool_use", name, input }] },
        });
      bot.bridge.handleHostEvent(
        "agent:event:a1",
        tool("Edit", { file_path: "/x/a.ts" }),
      );
      bot.bridge.handleHostEvent(
        "agent:event:a1",
        tool("Bash", { command: "pnpm vitest run" }),
      );
      await vi.runAllTimersAsync();
      bot.bridge.handleHostEvent(
        "agent:event:a1",
        JSON.stringify({
          type: "result",
          subtype: "success",
          result: "**Fixed** the [header](https://x.dev).",
        }),
      );
      bot.bridge.handleHostEvent("agent:status:a1", "idle");
      await vi.runAllTimersAsync();

      // Refreshed while unchanged, so count each status once.
      expect([...new Set(slack.statuses.map((x) => x.status))]).toEqual([
        "is starting up",
        "is running tests",
        "",
      ]);
      expect(slack.statusOn("1.1")).toBe("");
      expect(slack.reactions).toEqual([]);
      expect(slack.updates()).toEqual([]);
      expect(slack.posts()).toHaveLength(1);
      const reply = slack.posts()[0]!;
      expect(reply.text).toBe("*Fixed* the <https://x.dev|header>.");
      expect(JSON.stringify(reply.blocks)).toContain(
        "argus://sessions/s1/agents/a1|Open in Argus",
      );
      expect(slack.threads.get("CWEB", "1.1")?.resumeRef).toBe("conv-1");
    });

    it("says why a teammate's turn stopped and resumes it from the button", async () => {
      const slack = fakeSlack(vi.fn);
      slack.deps.teammateByHandle = () => ({ id: "t1", name: "CI Fixer" });
      slack.deps.startTeammate = async () => ({
        sessionId: "teammate-thread-th1",
        agentId: "teammate-th1",
        threadId: "th1",
      });
      const resumed: (string | null)[] = [];
      slack.deps.resumeTeammate = async (threadId, author) => {
        resumed.push(`${threadId}:${author}`);

        return { agentId: "teammate-th1" };
      };
      slack.deps.limitResetAt = () => 1_700_000_000_000;
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("@ci-fixer why is main red?"));
      bot.bridge.handleHostEvent(
        "agent:event:teammate-th1",
        JSON.stringify({
          type: "result",
          subtype: "success",
          is_error: true,
          result: "Claude AI usage limit reached",
        }),
      );
      bot.bridge.handleHostEvent("agent:status:teammate-th1", "idle");
      await vi.runAllTimersAsync();

      const failure = slack.posts().at(-1)!;
      expect(failure.text).toContain(
        "*CI Fixer:* Stopped: Hit the usage limit.",
      );
      expect(failure.text).toContain("<!date^1700000000^");
      expect(JSON.stringify(failure.blocks)).toContain(ACTION_RESUME);
      expect(failure.text).not.toContain("Open it in Argus to see why");

      const button = (
        failure.blocks as { elements?: { value?: string }[] }[]
      ).find((b) => b.elements?.[0]?.value)!.elements![0]!.value!;
      await bot.handleEnvelope(
        click({
          actionId: ACTION_RESUME,
          value: button,
          messageTs: failure.ts,
          threadTs: "1.1",
        }),
      );

      expect(resumed).toHaveLength(1);
      expect(resumed[0]).toMatch(/^th1:/);
      const edited = slack.updates().find((u) => u.ts === failure.ts)!;
      expect(JSON.stringify(edited.blocks)).toContain("Resumed by");
      expect(JSON.stringify(edited.blocks)).not.toContain(ACTION_RESUME);
      expect(slack.posts().at(-1)?.ts).toBe(failure.ts);
      expect(slack.statusOn("1.1")).toBe("is asking CI Fixer");
    });

    it("notes each reply a teammate posts so Argus can edit or delete it", async () => {
      const slack = fakeSlack(vi.fn);
      slack.deps.teammateByHandle = () => ({ id: "t1", name: "CI Fixer" });
      slack.deps.startTeammate = async () => ({
        sessionId: "teammate-thread-th1",
        agentId: "teammate-th1",
        threadId: "th1",
      });
      const noted: { threadId?: string; ts: string; text: string }[] = [];
      slack.deps.notePosted = (thread, post) =>
        noted.push({ threadId: thread.teammate?.threadId, ...post });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("@ci-fixer why is main red?"));
      bot.bridge.handleHostEvent(
        "agent:event:teammate-th1",
        JSON.stringify({
          type: "result",
          subtype: "success",
          result: "A flaky test.",
        }),
      );
      bot.bridge.handleHostEvent("agent:status:teammate-th1", "idle");
      await vi.runAllTimersAsync();

      const reply = slack
        .posts()
        .find((p) => p.text.includes("A flaky test."))!;
      expect(reply.text).toBe("*CI Fixer:* A flaky test.");
      expect(noted).toEqual([
        {
          threadId: "th1",
          channel: reply.channel,
          ts: reply.ts,
          text: "A flaky test.",
          // The reply carries the links now, so an edit has to keep them.
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "context" }),
          ]),
        },
      ]);
    });

    it("names the reason for a project session's failed turn without a Resume", async () => {
      const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
      const bot = new SlackBot(slack.deps);
      await bot.handleEnvelope(mention("fix it"));
      bot.bridge.handleHostEvent("agent:started", {
        agent_id: "a1",
        session_id: "s1",
        parent_agent_id: null,
      });
      bot.bridge.handleHostEvent(
        "agent:event:a1",
        JSON.stringify({
          type: "result",
          subtype: "error_during_execution",
          result: "Tool crashed: ENOSPC\nmore detail",
        }),
      );
      bot.bridge.handleHostEvent("agent:status:a1", "idle");
      await vi.runAllTimersAsync();

      const failure = slack.posts().at(-1)!;
      expect(failure.text).toBe("Stopped: Tool crashed: ENOSPC");
      expect(JSON.stringify(failure.blocks)).not.toContain(ACTION_RESUME);
    });
  });
});
