/** The front desk passing a follow request on: it routes, and never follows anything itself. */

import type { FollowCandidate } from "../teammate/followRouting";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SlackBot } from "./bot";
import { ACTION_FOLLOW_TO, NEW_TEAMMATE_URL } from "./followHandoff";
import { click, fakeSlack, mention, OWNER, STRANGER } from "./slack.testkit";

vi.mock("@argus/host/logger", () => ({ warn: vi.fn(), info: vi.fn() }));

const result = (text: string) =>
  JSON.stringify({ type: "result", subtype: "success", result: text });

const WATCHER = { id: "t-watch", name: "Feedback Watcher", handle: "watcher" };
const REVIEWER = { id: "t-rev", name: "PR Reviewer", handle: "reviewer" };
const TEAM = [WATCHER, REVIEWER];

/** A workspace whose untagged messages go to the front desk, with two teammates that have a signal duty. */
function deskSlack(related: string[] = []) {
  const slack = fakeSlack(vi.fn, {
    untagged: "teammate",
    allowedUsers: [{ user_id: STRANGER, name: "Someone" }],
  });
  const asked: { target: { kind: string; url: string }; context: string }[] =
    [];
  slack.deps.untaggedTeammate = () => ({ id: "desk", name: "Argus" });
  slack.deps.teammateByHandle = (handle) =>
    TEAM.find((t) => t.handle === handle) ?? null;
  slack.deps.followCandidates = async (target, context) => {
    asked.push({ target, context });

    return TEAM.map(
      (t): FollowCandidate => ({ ...t, related: related.includes(t.id) }),
    ).sort((a, b) => Number(b.related) - Number(a.related));
  };
  slack.deps.startTeammate = async (teammateId) => ({
    sessionId: `tm-session-${teammateId}`,
    agentId: `tm-agent-${teammateId}`,
    threadId: `th-${teammateId}`,
  });
  const bot = new SlackBot(slack.deps);
  const ask = async (text: string, user = OWNER) => {
    await bot.handleEnvelope(
      mention(text, { user, thread_ts: "1.0", ts: "1.2" }),
    );
    const thread = slack.threads.get("CWEB", "1.0")!;

    return bot.followHandoff.route(thread, {
      handle: null,
      deskAgentId: "tm-agent-desk",
    });
  };

  return { ...slack, bot, asked, ask };
}

describe("front desk follow hand-off", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("takes this thread as the thread it was tagged in, and a link in the message instead", async () => {
    const slack = deskSlack([WATCHER.id]);
    await slack.ask("keep an eye on this");
    expect(slack.asked[0]!.target).toMatchObject({
      kind: "slack_thread",
      url: "https://acme.slack.com/archives/CWEB/p10",
    });
    expect(slack.continued.at(-1)!.text).toContain(
      "this Slack thread (https://acme.slack.com/archives/CWEB/p10)",
    );

    const linked = deskSlack([WATCHER.id]);
    await linked.ask(
      "watch <https://github.com/acme/web/pull/42|the checkout PR> please",
    );
    expect(linked.asked[0]!.target).toMatchObject({
      kind: "pull_request",
      url: "https://github.com/acme/web/pull/42",
    });
    expect(linked.continued.at(-1)!.text).toContain(
      "Follow https://github.com/acme/web/pull/42 on your own signal duty",
    );
  });

  it("hands it to the one teammate following related items, which answers in the thread under its own name", async () => {
    const slack = deskSlack([WATCHER.id]);
    const outcome = await slack.ask("keep an eye on this");

    expect(outcome).toEqual({ kind: "handed_off", handle: "watcher" });
    expect(slack.sentTo.at(-1)).toEqual({
      teammate: WATCHER.id,
      fromOwner: true,
    });
    expect(slack.threads.get("CWEB", "1.0")!.teammate).toMatchObject({
      teammateId: WATCHER.id,
      threadId: "th-t-watch",
    });

    // The front desk's own turn says nothing in the thread.
    slack.bot.bridge.handleHostEvent(
      "agent:event:tm-agent-desk",
      result("Passed it on."),
    );
    slack.bot.bridge.handleHostEvent("agent:status:tm-agent-desk", "idle");
    slack.bot.bridge.handleHostEvent(
      "agent:event:tm-agent-t-watch",
      result("Now following this thread until 29 Dec"),
    );
    slack.bot.bridge.handleHostEvent("agent:status:tm-agent-t-watch", "idle");
    await vi.runAllTimersAsync();

    expect(slack.posts().map((p) => p.text)).toEqual([
      "*Feedback Watcher:* Now following this thread until 29 Dec",
    ]);
    expect(slack.deps.telemetry.followRouted).toHaveBeenCalledWith({
      outcome: "related",
      from_owner: true,
    });
  });

  it("sends a request naming a teammate there, whatever else follows related items", async () => {
    const slack = deskSlack([WATCHER.id]);
    const outcome = await slack.ask("@reviewer keep an eye on this");

    expect(outcome).toEqual({ kind: "handed_off", handle: "reviewer" });
    expect(slack.sentTo.at(-1)!.teammate).toBe(REVIEWER.id);
    expect(slack.asked).toEqual([]);
  });

  it("posts nothing in the thread when it can't tell, and shows the asker a pick with related teammates first", async () => {
    for (const related of [[], [WATCHER.id, REVIEWER.id]]) {
      const slack = deskSlack(related);
      const outcome = await slack.ask("keep an eye on this", STRANGER);
      slack.bot.bridge.handleHostEvent(
        "agent:event:tm-agent-desk",
        result("Asked them."),
      );
      slack.bot.bridge.handleHostEvent("agent:status:tm-agent-desk", "idle");
      await vi.runAllTimersAsync();

      expect(outcome).toEqual({ kind: "picker", candidates: 2 });
      expect(slack.posts()).toEqual([]);
      const picker = slack.ephemerals().at(-1)!;
      expect(picker.user).toBe(STRANGER);
      expect(picker.text).toBe("Which teammate should follow this?");
      expect(JSON.stringify(picker.blocks)).toContain("@watcher");
      expect(slack.sentTo.map((s) => s.teammate)).toEqual(["desk"]);
    }
  });

  it("tells the asker no teammate has a signal duty, with a link to New Teammate", async () => {
    const slack = deskSlack();
    slack.deps.followCandidates = async () => [];
    const outcome = await slack.ask("keep an eye on this");

    expect(outcome).toEqual({ kind: "no_teammate" });
    expect(slack.posts()).toEqual([]);
    const note = slack.ephemerals().at(-1)!;
    expect(note.text).toContain("none has a signal duty");
    expect(note.text).toContain(`<${NEW_TEAMMATE_URL}|New Teammate in Argus>`);
    expect(slack.threads.get("CWEB", "1.0")!.followAsk ?? null).toBeNull();
  });

  it("carries the owner's authority only from the owner's own Slack message", async () => {
    const owner = deskSlack([WATCHER.id]);
    await owner.ask("keep an eye on this", OWNER);
    expect(owner.sentTo.at(-1)).toEqual({
      teammate: WATCHER.id,
      fromOwner: true,
    });

    const stranger = deskSlack([WATCHER.id]);
    await stranger.ask("keep an eye on this", STRANGER);
    expect(stranger.sentTo.at(-1)).toEqual({
      teammate: WATCHER.id,
      fromOwner: false,
    });
    expect(stranger.deps.telemetry.followRouted).toHaveBeenCalledWith({
      outcome: "related",
      from_owner: false,
    });
  });

  it("routes the pick to that teammate and replaces the message with Sent to @handle", async () => {
    const slack = deskSlack();
    await slack.ask("keep an eye on this");
    await slack.bot.handleEnvelope(
      click({
        actionId: `${ACTION_FOLLOW_TO}:${REVIEWER.id}`,
        value: "reviewer",
        messageTs: "1.3",
        threadTs: "1.0",
        ephemeral: true,
      }),
    );

    expect(slack.responses.at(-1)).toMatchObject({ text: "Sent to @reviewer" });
    expect(slack.sentTo.at(-1)).toEqual({
      teammate: REVIEWER.id,
      fromOwner: true,
    });
    expect(slack.threads.get("CWEB", "1.0")!.followAsk).toBeNull();
    expect(slack.posts()).toEqual([]);
    expect(slack.deps.telemetry.followRouted).toHaveBeenLastCalledWith({
      outcome: "picked",
      from_owner: true,
    });
  });
});
