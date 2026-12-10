import type { SlackProposalDeps } from "./deps";
import type { ProposalView } from "./proposalBlocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTION_DELETE_SESSION, projectToken } from "./blocks";
import { SlackBot } from "./bot";
import {
  ACTION_PROPOSAL_DISMISS,
  ACTION_PROPOSAL_PROJECT,
  ACTION_PROPOSAL_START,
} from "./proposalBlocks";
import { click, fakeSlack, mention, STRANGER } from "./slack.testkit";

vi.mock("@argus/host/logger", () => ({ warn: vi.fn(), info: vi.fn() }));

const DESK = { id: "desk", name: "Argus" };

/** A Slack fake whose untagged messages go to the front desk. */
function deskSlack(overrides: Parameters<typeof fakeSlack>[1] = {}) {
  const slack = fakeSlack(vi.fn, { untagged: "teammate", ...overrides });
  const opened: string[] = [];
  slack.deps.untaggedTeammate = () => DESK;
  slack.deps.teammateByHandle = (handle) =>
    handle === "reviewer" ? { id: "t-rev", name: "PR Reviewer" } : null;
  slack.deps.teammateDirectory = () => [
    { handle: "reviewer", name: "PR Reviewer" },
    { handle: "ci-fixer", name: "CI Fixer" },
  ];
  slack.deps.startTeammate = async (teammateId) => {
    opened.push(teammateId);

    return {
      sessionId: `tm-session-${teammateId}`,
      agentId: `tm-agent-${teammateId}`,
      threadId: `th-${teammateId}`,
    };
  };

  return { ...slack, opened };
}

function proposals(initial: ProposalView) {
  const store = new Map([[initial.id, { ...initial }]]);
  const accepted: string[] = [];
  const deps: SlackProposalDeps = {
    get: (id) => (store.has(id) ? { ...store.get(id)! } : null),
    setProject: (id, repoRoot) => {
      store.get(id)!.repoRoot = repoRoot;
    },
    accept: async (id) => {
      accepted.push(id);
      store.get(id)!.startable = false;

      return { sessionId: "work-1", agentId: "work-agent-1" };
    },
    dismiss: (id) => {
      store.get(id)!.startable = false;
    },
  };

  return { deps, store, accepted };
}

const PROPOSAL: ProposalView = {
  id: "p1",
  runId: "thread:th-desk",
  title: "Fix the login crash",
  summary: "The session token is read before it exists.",
  repoRoot: "/work/web",
  startable: true,
};

describe("front desk", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("answers an untagged message with the channel's project as a hint", async () => {
    const slack = deskSlack({
      mappings: [
        { channel_id: "CWEB", channel_name: "web", repo_root: "/work/web" },
      ],
      defaultProject: "/work/ios",
    });
    await new SlackBot(slack.deps).handleEnvelope(
      mention("are we already working on the login ticket?"),
    );

    expect(slack.started).toEqual([]);
    expect(slack.opened).toEqual(["desk"]);
    const sent = slack.continued[0]!.text;
    expect(sent).toContain("are we already working on the login ticket?");
    expect(sent).toContain("#web) usually means the project at `/work/web`");
    expect(sent).toContain("The default project is `/work/ios`");
    expect(sent).toContain("confirm before starting anything");
    expect(slack.deps.telemetry.messageHandled).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "teammate" }),
    );
  });

  it("keeps the old routing when untagged messages go to a project session", async () => {
    const slack = deskSlack({
      untagged: "session",
      defaultProject: "/work/ios",
    });
    await new SlackBot(slack.deps).handleEnvelope(mention("fix the header"));

    expect(slack.opened).toEqual([]);
    expect(slack.started[0]?.repoRoot).toBe("/work/ios");
  });

  it("still sends an explicit @handle to that teammate", async () => {
    const slack = deskSlack();
    await new SlackBot(slack.deps).handleEnvelope(
      mention("@reviewer any new PRs?"),
    );

    expect(slack.opened).toEqual(["t-rev"]);
    expect(slack.continued[0]?.text).toBe("any new PRs?");
    // The transcript's Slack chip links back to the message.
    expect(slack.continued[0]?.authorUrl).toBe(
      "https://acme.slack.com/archives/CWEB/p11",
    );
  });

  it("hands an unknown @handle to the front desk and suggests the closest one", async () => {
    const slack = deskSlack({ untagged: "session" });
    await new SlackBot(slack.deps).handleEnvelope(
      mention("@pi-reviewer are there any new prs?"),
    );

    expect(slack.opened).toEqual(["desk"]);
    expect(slack.started).toEqual([]);
    expect(slack.posts()[0]?.text).toBe(
      "No teammate is called @pi-reviewer, so Argus is answering. Did you mean @reviewer?",
    );
    expect(slack.continued[0]?.text).toContain(
      "@pi-reviewer are there any new prs?",
    );
    expect(slack.deps.telemetry.unknownHandle).toHaveBeenCalledWith({
      suggested: true,
      answered: true,
    });
  });

  it("says so and falls back to a session when no teammate can answer", async () => {
    const slack = deskSlack({ defaultProject: "/work/ios" });
    slack.deps.untaggedTeammate = () => null;
    await new SlackBot(slack.deps).handleEnvelope(mention("@zzzz fix it"));

    expect(slack.posts()[0]?.text).toBe("No teammate is called @zzzz.");
    expect(slack.started[0]?.repoRoot).toBe("/work/ios");
    expect(slack.deps.telemetry.unknownHandle).toHaveBeenCalledWith({
      suggested: false,
      answered: false,
    });
  });

  it("doesn't treat a leading word as a handle", async () => {
    const slack = deskSlack();
    await new SlackBot(slack.deps).handleEnvelope(
      mention("reviewer said the build is flaky"),
    );

    expect(slack.opened).toEqual(["desk"]);
    expect(slack.posts().some((p) => p.text.startsWith("No teammate"))).toBe(
      false,
    );
  });
});

/** Ephemeral messages have no ts of their own; a click carries one. */
const CARD_TS = "8.8";

describe("proposal cards", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function withCard() {
    const slack = deskSlack();
    const store = proposals(PROPOSAL);
    slack.deps.proposals = store.deps;
    const bot = new SlackBot(slack.deps);
    await bot.handleEnvelope(mention("the login crashes, can someone fix it"));
    bot.handleHostEvent("proposal:created", {
      id: "p1",
      run_id: "thread:th-desk",
    });
    await vi.runAllTimersAsync();
    const card = slack
      .ephemerals()
      .find((p) => p.text.startsWith("Proposal:"))!;

    return { slack, store, bot, card };
  }

  it("shows the asker a card with Start, a project picker and Dismiss in the teammate's thread", async () => {
    const { slack, card } = await withCard();

    expect(card.threadTs).toBe("1.1");
    expect(card.user).toBe("UOWNER");
    expect(slack.posts().some((p) => p.text.startsWith("Proposal:"))).toBe(
      false,
    );
    const actions = card.blocks!.find(
      (b) => b.type === "actions",
    ) as unknown as {
      elements: { action_id: string }[];
    };
    expect(actions.elements.map((e) => e.action_id)).toEqual([
      ACTION_PROPOSAL_START,
      `${ACTION_PROPOSAL_PROJECT}:p1`,
      ACTION_PROPOSAL_DISMISS,
    ]);
    expect(JSON.stringify(card.blocks)).toContain("Project: *web*");
    expect(slack.deps.telemetry.proposalCard).toHaveBeenCalledWith("shown");
  });

  it("ignores proposals from conversations not bound to Slack", async () => {
    const { slack, bot } = await withCard();
    const before = slack.posts().length;
    bot.handleHostEvent("proposal:created", { id: "p1", run_id: "run-123" });
    bot.handleHostEvent("proposal:created", {
      id: "p1",
      run_id: "thread:elsewhere",
    });
    await vi.runAllTimersAsync();

    expect(slack.posts()).toHaveLength(before);
  });

  it("changes the project in place", async () => {
    const { slack, store, bot } = await withCard();
    await bot.handleEnvelope(
      click({
        actionId: `${ACTION_PROPOSAL_PROJECT}:p1`,
        value: projectToken("/work/ios"),
        messageTs: CARD_TS,
        threadTs: "1.1",
        ephemeral: true,
      }),
    );

    expect(store.store.get("p1")?.repoRoot).toBe("/work/ios");
    const updated = slack.responses.at(-1)!;
    expect(JSON.stringify(updated)).toContain("Project: *ios*");
    expect(slack.deps.telemetry.proposalCard).toHaveBeenCalledWith(
      "project_changed",
    );
  });

  it("starts it, marks the card, tells the teammate and reports when it finishes", async () => {
    const { slack, store, bot } = await withCard();
    await bot.handleEnvelope(
      click({
        actionId: ACTION_PROPOSAL_START,
        value: "p1",
        messageTs: CARD_TS,
        threadTs: "1.1",
        ephemeral: true,
      }),
    );

    expect(store.accepted).toEqual(["p1"]);
    expect(JSON.stringify(slack.responses.at(-1))).toContain(
      "Started by Owner in *web*",
    );
    expect(slack.threads.get("CWEB", "1.1")?.watching).toEqual([
      {
        sessionId: "work-1",
        agentId: "work-agent-1",
        title: "Fix the login crash",
        repoRoot: "/work/web",
      },
    ]);
    const told = slack.continued.at(-1)!;
    expect(told.author).toBe("Argus");
    expect(told.text).toContain(
      'pressed Start on your proposal "Fix the login crash"',
    );
    expect(told.text).toContain("argus://sessions/work-1/agents/work-agent-1");

    bot.handleHostEvent(
      "agent:event:work-agent-1",
      JSON.stringify({
        type: "result",
        subtype: "success",
        result: "Fixed it.",
      }),
    );
    bot.handleHostEvent("agent:status:work-agent-1", "idle");
    await vi.runAllTimersAsync();

    const report = slack.continued.at(-1)!;
    expect(report.text).toContain(
      '"Fix the login crash" in web finished its turn',
    );
    expect(report.text).toContain("Fixed it.");
    expect(slack.deps.telemetry.sessionReported).toHaveBeenCalledWith(true);
    // Replies in the thread keep going to the teammate.
    expect(slack.threads.get("CWEB", "1.1")?.teammate?.teammateId).toBe("desk");
  });

  it("follows a resumed agent and stops watching once the session stops", async () => {
    const { slack, bot } = await withCard();
    await bot.handleEnvelope(
      click({
        actionId: ACTION_PROPOSAL_START,
        value: "p1",
        messageTs: CARD_TS,
        threadTs: "1.1",
        ephemeral: true,
      }),
    );
    bot.handleHostEvent("agent:started", {
      agent_id: "work-agent-2",
      session_id: "work-1",
      parent_agent_id: null,
    });
    bot.handleHostEvent("agent:status:work-agent-2", "stopped");
    await vi.runAllTimersAsync();

    expect(slack.continued.at(-1)?.text).toContain("was stopped");
    expect(slack.deps.telemetry.sessionReported).toHaveBeenCalledWith(false);
    expect(slack.threads.get("CWEB", "1.1")?.watching).toEqual([]);
  });

  it("dismisses it in place", async () => {
    const { slack, store, bot } = await withCard();
    await bot.handleEnvelope(
      click({
        actionId: ACTION_PROPOSAL_DISMISS,
        value: "p1",
        messageTs: CARD_TS,
        threadTs: "1.1",
        ephemeral: true,
      }),
    );

    expect(store.store.get("p1")?.startable).toBe(false);
    expect(slack.responses.at(-1)).toMatchObject({
      text: "Dismissed: Fix the login crash",
    });
    expect(slack.deps.telemetry.proposalCard).toHaveBeenCalledWith("dismissed");
  });

  it("won't start for a member outside the allowlist", async () => {
    const { store, bot } = await withCard();
    await bot.handleEnvelope(
      click({
        actionId: ACTION_PROPOSAL_START,
        value: "p1",
        user: STRANGER,
        messageTs: CARD_TS,
        threadTs: "1.1",
        ephemeral: true,
      }),
    );

    expect(store.accepted).toEqual([]);
  });

  it("asks for a project before starting one without", async () => {
    const { slack, store, bot } = await withCard();
    store.store.get("p1")!.repoRoot = null;
    await bot.handleEnvelope(
      click({
        actionId: ACTION_PROPOSAL_START,
        value: "p1",
        messageTs: CARD_TS,
        threadTs: "1.1",
        ephemeral: true,
      }),
    );

    expect(store.accepted).toEqual([]);
    expect(slack.ephemerals().at(-1)).toMatchObject({
      user: "UOWNER",
      text: "Pick a project on the card first.",
    });
  });
});

describe("delete session", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function finished(
    deletion: { uncommitted: number; unmerged: number } | null,
  ) {
    const slack = fakeSlack(vi.fn, { defaultProject: "/work/web" });
    const deleted: string[] = [];
    slack.deps.sessionDeletion = async (sessionId) =>
      deletion && !deleted.includes(sessionId)
        ? { sessionId, ...deletion }
        : null;
    slack.deps.deleteSession = async (sessionId) => {
      deleted.push(sessionId);
    };
    const bot = new SlackBot(slack.deps);
    await bot.handleEnvelope(mention("fix it"));
    bot.handleHostEvent("agent:started", {
      agent_id: "a1",
      session_id: "s1",
      parent_agent_id: null,
    });
    bot.handleHostEvent(
      "agent:event:a1",
      JSON.stringify({ type: "result", subtype: "success", result: "Done." }),
    );
    bot.handleHostEvent("agent:status:a1", "idle");
    await vi.runAllTimersAsync();
    // The reply is the turn's only message, and carries the button.
    const reply = slack.posts().at(-1)!;

    return { slack, bot, reply, last: reply, deleted };
  }

  it("offers Delete session with a confirm naming unsaved work", async () => {
    const { last } = await finished({ uncommitted: 2, unmerged: 1 });
    const button = (
      last.blocks!.find((b) => b.type === "actions") as unknown as {
        elements: { action_id: string; confirm: { text: { text: string } } }[];
      }
    ).elements.find((e) => e.action_id === ACTION_DELETE_SESSION)!;

    expect(button.confirm.text.text).toBe(
      "Its worktree is removed and its agents stop. The branch is kept. 2 uncommitted changes are lost. 1 commit isn't merged yet; the branch keeps it.",
    );
  });

  it("offers no Delete session for the project's own checkout", async () => {
    const { slack, last } = await finished(null);

    expect(slack.posts()).toHaveLength(1);
    expect(JSON.stringify(last.blocks)).not.toContain(ACTION_DELETE_SESSION);
  });

  it("deletes the session, marks the card and starts over on the next reply", async () => {
    const { slack, bot, reply, deleted } = await finished({
      uncommitted: 0,
      unmerged: 0,
    });
    await bot.handleEnvelope(
      click({
        actionId: ACTION_DELETE_SESSION,
        value: JSON.stringify({ s: "s1" }),
        messageTs: reply.ts,
        threadTs: "1.1",
        message: { text: reply.text, blocks: reply.blocks },
      }),
    );

    expect(deleted).toEqual(["s1"]);
    const edited = slack.updates().at(-1)!;
    // The answer stays; the links and the button give way to who deleted it.
    expect(edited.ts).toBe(reply.ts);
    expect(edited.text).toBe("Done.");
    expect(JSON.stringify(edited.blocks)).toContain("Session deleted by Owner");
    expect(JSON.stringify(edited.blocks)).not.toContain(ACTION_DELETE_SESSION);
    expect(JSON.stringify(edited.blocks)).not.toContain("Open in Argus");
    expect(slack.deps.telemetry.sessionDeleted).toHaveBeenCalledWith({
      success: true,
      had_work: false,
    });

    slack.deps.continueSession = async () => null;
    await bot.handleEnvelope(
      mention("one more thing", { thread_ts: "1.1", ts: "1.9" }),
    );
    expect(
      slack.posts().some((p) => p.text.startsWith("That session is gone")),
    ).toBe(true);
  });

  it("refuses a button from another thread or a stranger", async () => {
    const {
      bot,
      reply: status,
      deleted,
    } = await finished({
      uncommitted: 0,
      unmerged: 0,
    });
    await bot.handleEnvelope(
      click({
        actionId: ACTION_DELETE_SESSION,
        value: JSON.stringify({ s: "s-other" }),
        messageTs: status.ts,
        threadTs: "1.1",
      }),
    );
    await bot.handleEnvelope(
      click({
        actionId: ACTION_DELETE_SESSION,
        value: JSON.stringify({ s: "s1" }),
        user: STRANGER,
        messageTs: status.ts,
        threadTs: "1.1",
      }),
    );

    expect(deleted).toEqual([]);
  });
});
