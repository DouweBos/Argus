/** Catch up: one followed run looking back over what new follows already saw. */

import type { SignalEvent } from "../signals/types";
import type { SignalFollow } from "@argus/remote-protocol";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@argus/host/bus", () => ({ emitHostEvent: vi.fn() }));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
const startAutomationRun = vi.fn();
vi.mock("./runner", () => ({ startAutomationRun }));
vi.mock("../signals/registry", () => ({
  collectSignalEvents: () => Promise.resolve({ events: [], failed: [] }),
  enrichSignalEvent: (e: SignalEvent) => Promise.resolve(e),
}));
const resolveFollowLink = vi.fn();
vi.mock("../signals/follows/resolve", () => ({ resolveFollowLink }));
const pollFollow = vi.fn();
vi.mock("../signals/follows/events", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  pollFollow,
}));
const pullRequestFacts = vi.fn();
vi.mock("../signals/follows/pullRequest", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  pullRequestFacts,
}));
vi.mock("../teammate/threads", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  openThread: vi.fn(() => Promise.resolve({ agent_id: "agent-1" })),
}));
vi.mock("../agent/conversation/actions", () => ({
  submitAgentMessage: vi.fn(() => Promise.resolve()),
}));

const { createAutomation, createRun, getAutomation, resetAutomationCache } =
  await import("./manager");
const { addFollow } = await import("./follows");
const { catchUpFollows, CATCH_UP_DAYS } = await import("./catchUp");
const { pollSignalTriggers, resetSignalWatch } = await import("./signalWatch");
const { loadState } = await import("./signalWatchState");
const { resetEventDispatch } = await import("./eventDispatch");
const { assistantFollow } = await import("../assistant/follows");
const { catchUpFromLine, catchUpWithLine } =
  await import("../assistant/catchUp");
const { clearChanges, findChange } = await import("../assistant/undo");
const { addDuty, createTeammate } = await import("../teammate/manager");
const { resetTeammateCache } = await import("../teammate/registry");
const { acceptPendingChange, applyFollow, resetSelfChanges, selfChange } =
  await import("../teammate/selfChange");

const DAY = 24 * 60 * 60_000;
let home: string;
let previousHome: string | undefined;

const SIGNAL = {
  kind: "signal" as const,
  on: ["thread_reply" as const],
  labels: [],
  fire: "daily" as const,
  daily_at: "09:00",
  timezone: "UTC",
  max_runs_per_hour: 4,
};

function watcher(): string {
  return createAutomation({
    name: "Feedback",
    enabled: true,
    playbook: "watch",
    trigger: SIGNAL,
  }).id;
}

function resolves(
  follow: Partial<SignalFollow> & Pick<SignalFollow, "kind">,
  derived: (Partial<SignalFollow> & Pick<SignalFollow, "kind">)[] = [],
) {
  const fill = (f: Partial<SignalFollow> & Pick<SignalFollow, "kind">) => ({
    url: "https://example.com",
    ref: {},
    title: "#feedback",
    feature_terms: [],
    unreachable: null,
    ...f,
  });
  resolveFollowLink.mockResolvedValue({
    follow: fill(follow),
    derived: derived.map(fill),
  });
}

function reply(follow: SignalFollow, at: number): SignalEvent {
  return {
    kind: "thread_reply",
    key: `thread_reply:${follow.id}:${at}`,
    item: {
      source_id: "slack",
      external_id: follow.title,
      url: follow.url,
      title: follow.title,
      body: "the tabs are slow",
      state: "open",
      assignee: null,
      labels: [],
      priority: null,
      updated_at: at,
      kind: "task",
      repo_root: null,
    },
    detail: { follow_id: follow.id },
  };
}

describe("catch up", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-catch-up-"));
    process.env.ARGUS_HOME = home;
    resetAutomationCache();
    resetTeammateCache();
    resetSignalWatch();
    resetEventDispatch();
    resetSelfChanges();
    clearChanges();
    startAutomationRun.mockReset();
    startAutomationRun.mockImplementation((id: string) =>
      createRun(id, "running", "catch up"),
    );
    pollFollow.mockReset();
    pullRequestFacts.mockReset();
    pullRequestFacts.mockResolvedValue(null);
  });

  afterEach(() => {
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
  });

  it("starts one followed run handed what already happened, and later polls skip it", async () => {
    const id = watcher();
    const now = Date.UTC(2026, 11, 15, 10, 0);
    resolves({ kind: "slack_thread", title: "Tabs feel slow" });
    const { follow } = await addFollow(
      id,
      "https://acme.slack.com/archives/C1/p1700000000000100",
      { by: "user", now },
    );
    pollFollow.mockImplementation((f: SignalFollow) =>
      Promise.resolve({
        events: [reply(f, now - 3 * DAY), reply(f, now - DAY)],
        unreachable: null,
        cursor: now - DAY,
      }),
    );

    await catchUpFollows(id, [follow.id], {
      by: "user",
      surface: "following_menu",
      now: now + 60_000,
    });

    // A thread is read from its start, whatever the window.
    expect(pollFollow).toHaveBeenCalledWith(
      expect.objectContaining({ id: follow.id }),
      0,
      { openOnly: true },
    );
    expect(startAutomationRun).toHaveBeenCalledTimes(1);
    const [, reason, opts] = startAutomationRun.mock.calls[0]!;
    expect(reason).toBe("Catch up on Tabs feel slow");
    expect(opts.catchUpSince).toBe(now + 60_000 - CATCH_UP_DAYS * DAY);
    expect(opts.events).toHaveLength(2);
    expect(opts.events[0].origin).toBe("follow");
    expect(loadState()[id]!.cursors![follow.id]).toBe(now + 60_000);

    pollFollow.mockClear();
    pollFollow.mockResolvedValue({ events: [], unreachable: null, cursor: 0 });
    await pollSignalTriggers(now + 5 * 60_000);
    expect(pollFollow).toHaveBeenCalledWith(
      expect.objectContaining({ id: follow.id }),
      now + 60_000,
    );
  });

  it("looks at a channel since the followed PR merged, its linked issue from the start", async () => {
    const id = watcher();
    const now = Date.UTC(2026, 11, 15, 10, 0);
    const merged = now - 5 * DAY;
    resolves(
      {
        kind: "pull_request",
        ref: { repo: "acme/app", number: 12 },
        title: "Apple Pay",
      },
      [{ kind: "linear_issue", ref: { identifier: "ENG-1" }, title: "ENG-1" }],
    );
    const pr = await addFollow(id, "https://github.com/acme/app/pull/12", {
      by: "user",
      now,
    });
    resolves({ kind: "slack_channel", ref: { channel: "C1" } });
    const channel = await addFollow(id, "https://acme.slack.com/archives/C1", {
      by: "user",
      now,
    });
    pullRequestFacts.mockResolvedValue({ mergedAt: merged });
    pollFollow.mockResolvedValue({ events: [], unreachable: null, cursor: 0 });

    await catchUpFollows(id, [pr.follow.id, channel.follow.id], {
      by: "user",
      surface: "following_menu",
      now,
    });

    const cursors = Object.fromEntries(
      pollFollow.mock.calls.map(([f, cursor]) => [
        (f as SignalFollow).kind,
        cursor,
      ]),
    );
    expect(cursors).toEqual({
      pull_request: 0,
      linear_issue: 0,
      slack_channel: merged,
    });
    expect(startAutomationRun.mock.calls[0]![2].catchUpSince).toBe(merged);
  });

  it("offers Catch up once per follow request, covering every item in it", async () => {
    const id = watcher();
    resolves({ kind: "pull_request", ref: { repo: "a/b", number: 1 } }, [
      { kind: "linear_issue", ref: { identifier: "ENG-1" } },
    ]);
    const { change } = await assistantFollow(id, {
      url: "https://github.com/acme/app/pull/12",
      reason: "feedback",
      endsAt: null,
    });
    const ids = getAutomation(id)!.follows!.map((f) => f.id);
    expect(change.catch_up).toEqual({
      automation_id: id,
      follow_ids: ids,
      run_id: null,
    });
    pollFollow.mockResolvedValue({ events: [], unreachable: null, cursor: 0 });

    const first = await catchUpFromLine(change.id);
    const again = await catchUpFromLine(change.id);

    expect(startAutomationRun).toHaveBeenCalledTimes(1);
    expect(first.catch_up!.run_id).toBeTruthy();
    expect(again.catch_up!.run_id).toBe(first.catch_up!.run_id);
    expect(findChange(change.id)!.catch_up!.run_id).toBe(
      first.catch_up!.run_id,
    );
  });

  it("holds a teammate's catch-up for anyone but its owner until the owner accepts", async () => {
    const teammate = createTeammate({ name: "Feedback Watcher" });
    const duty = addDuty(teammate.id, {
      name: "Watch feedback",
      playbook: "# Watch",
      trigger: SIGNAL,
    });
    resolves({ kind: "slack_thread", title: "Tabs feel slow" });
    const followed = await applyFollow(teammate.id, {
      url: "https://acme.slack.com/archives/C1/p1700000000000100",
      reason: "feedback",
      endsAt: null,
    });
    expect(followed.change.catch_up?.automation_id).toBe(duty.id);
    pollFollow.mockResolvedValue({ events: [], unreachable: null, cursor: 0 });
    const ask = () =>
      selfChange({
        teammateId: teammate.id,
        ownerTurn: false,
        action: "catch_up",
        what: "catch up",
        askedBy: "Someone in Slack",
        apply: () =>
          catchUpWithLine(
            { changeId: followed.change.id },
            "teammate",
            teammate.id,
          ),
      });

    const asked = await ask();
    expect(asked.applied).toBe(false);
    expect(startAutomationRun).not.toHaveBeenCalled();

    const done = await acceptPendingChange(
      teammate.id,
      asked.applied ? "" : asked.pendingId,
      true,
    );
    expect(startAutomationRun).toHaveBeenCalledTimes(1);
    expect(done.line).toBe("Catching up on Tabs feel slow");
    expect(done.change).toMatchObject({ action: "run", undoable: false });
    expect(done.change.catch_up!.run_id).toBeTruthy();
  });

  it("refuses another teammate's follows", async () => {
    const mine = createTeammate({ name: "Mine" });
    const other = createTeammate({ name: "Other" });
    const duty = addDuty(other.id, {
      name: "Watch",
      playbook: "# W",
      trigger: SIGNAL,
    });

    await expect(
      catchUpWithLine(
        { automationId: duty.id, followIds: ["x"] },
        "teammate",
        mine.id,
      ),
    ).rejects.toMatch("isn't yours");
  });
});
