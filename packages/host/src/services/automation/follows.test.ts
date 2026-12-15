/** Following in a signal trigger: the list, its cursors, expiry and the daily run. */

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

const { createAutomation, createRun, getAutomation, resetAutomationCache } =
  await import("./manager");
const { addFollow, expireFollows, extendFollow, removeFollow } =
  await import("./follows");
const { pollSignalTriggers, resetSignalWatch, SIGNAL_POLL_MS } =
  await import("./signalWatch");
const { drainAutomationEvents, lastDailyBoundary, resetEventDispatch } =
  await import("./eventDispatch");

const DAY = 24 * 60 * 60_000;
let home: string;
let previousHome: string | undefined;
let now: number;

function watcher(fire: "daily" | "each" = "each"): string {
  return createAutomation({
    name: "Feedback",
    enabled: true,
    playbook: "watch",
    trigger: {
      kind: "signal",
      on: ["new_issue"],
      labels: ["nothing-has-this"],
      fire,
      max_runs_per_hour: 10,
      ...(fire === "daily" && { daily_at: "09:00", timezone: "UTC" }),
    },
  }).id;
}

function pr() {
  resolveFollowLink.mockResolvedValue({
    follow: {
      kind: "pull_request",
      url: "https://github.com/acme/app/pull/12",
      ref: { repo: "acme/app", number: 12 },
      title: "Apple Pay at checkout",
      feature_terms: ["Apple Pay", "checkout"],
      unreachable: null,
    },
    derived: [
      {
        kind: "linear_issue",
        url: "https://linear.app/acme/issue/ENG-1",
        ref: { identifier: "ENG-1" },
        title: "ENG-1 Apple Pay",
        feature_terms: [],
        unreachable: null,
      },
    ],
  });
}

function reply(follow: SignalFollow, id: string): SignalEvent {
  return {
    kind: "pr_comment",
    key: `pr_comment:${follow.id}:${id}`,
    item: {
      source_id: "github",
      external_id: follow.title,
      url: follow.url,
      title: follow.title,
      body: "love it",
      state: "open",
      assignee: null,
      labels: [],
      priority: null,
      updated_at: now,
      kind: "pull_request",
      repo_root: null,
    },
    detail: { follow_id: follow.id },
  };
}

describe("following", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-follow-"));
    process.env.ARGUS_HOME = home;
    resetAutomationCache();
    resetSignalWatch();
    resetEventDispatch();
    now = Date.UTC(2026, 11, 15, 10, 0);
    startAutomationRun.mockReset();
    startAutomationRun.mockImplementation((id: string) =>
      createRun(id, "succeeded", "test"),
    );
    pollFollow.mockReset();
  });

  afterEach(() => {
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
  });

  it("follows a PR with its linked issue, turns its events on and ends in 14 days", async () => {
    const id = watcher();
    pr();
    const { follow, derived, automation } = await addFollow(
      id,
      "https://github.com/acme/app/pull/12",
      { by: "user", now },
    );
    expect(follow.reason).toBe("Added by you");
    expect(follow.ends_at).toBe(now + 14 * DAY);
    expect(derived[0]).toMatchObject({ parent_id: follow.id, via: "#12" });
    const trigger = getAutomation(id)!.trigger;
    expect(trigger.kind === "signal" && trigger.on).toEqual(
      expect.arrayContaining([
        "pr_comment",
        "issue_comment",
        "feature_mentioned",
      ]),
    );
    expect(automation.follows).toHaveLength(2);
  });

  it("fires on a followed item whatever the labels, and never on what came before", async () => {
    const id = watcher();
    pr();
    const { follow } = await addFollow(
      id,
      "https://github.com/acme/app/pull/12",
      {
        by: "user",
        now,
      },
    );
    pollFollow.mockImplementation((f: SignalFollow, cursor: number) =>
      Promise.resolve({
        events: f.id === follow.id ? [reply(f, "1")] : [],
        unreachable: null,
        cursor: cursor + 1,
      }),
    );
    const addedAt = now;
    now += SIGNAL_POLL_MS;
    await pollSignalTriggers(now);
    // Polled from the moment it was added, not from before.
    expect(pollFollow).toHaveBeenCalledWith(
      expect.objectContaining({ id: follow.id }),
      addedAt,
    );
    expect(startAutomationRun).toHaveBeenCalledTimes(1);
    const [, , { events }] = startAutomationRun.mock.calls[0];
    expect(events[0]).toMatchObject({ origin: "follow", kind: "pr_comment" });
  });

  it("extends, ends with the parent, keeps ended ones 30 days, and removes children too", async () => {
    const id = watcher();
    pr();
    const { follow } = await addFollow(
      id,
      "https://github.com/acme/app/pull/12",
      {
        by: "user",
        now,
      },
    );
    extendFollow(id, follow.id, now + DAY, "user", now);
    expireFollows(now + 2 * DAY);
    const ended = getAutomation(id)!.follows!;
    expect(ended.every((f) => f.ended_at === now + 2 * DAY)).toBe(true);

    extendFollow(id, follow.id, null, "user", now + 3 * DAY);
    expect(
      getAutomation(id)!.follows!.every(
        (f) => f.ended_at === null && f.ends_at === null,
      ),
    ).toBe(true);

    extendFollow(id, follow.id, now + 4 * DAY, "user", now);
    expireFollows(now + 5 * DAY);
    expireFollows(now + 36 * DAY);
    expect(getAutomation(id)!.follows).toEqual([]);

    pr();
    const again = await addFollow(id, "https://github.com/acme/app/pull/12", {
      by: "user",
      now,
    });
    removeFollow(id, again.follow.id, "user");
    expect(getAutomation(id)!.follows).toEqual([]);
  });

  it("refuses to follow on anything but a signal trigger", async () => {
    const id = createAutomation({
      name: "Clock",
      playbook: "x",
      trigger: { kind: "manual" },
    }).id;
    await expect(
      addFollow(id, "https://github.com/a/b/pull/1", { by: "user" }),
    ).rejects.toMatch(/signal trigger/);
  });

  it("finds the latest daily time in the trigger's zone", () => {
    const at = Date.UTC(2026, 11, 15, 10, 0);
    expect(lastDailyBoundary("09:00", "UTC", at)).toBe(
      Date.UTC(2026, 11, 15, 9, 0),
    );
    expect(lastDailyBoundary("11:00", "UTC", at)).toBe(
      Date.UTC(2026, 11, 14, 11, 0),
    );
  });

  it("holds a daily trigger's events for one run at its time", async () => {
    const id = watcher("daily");
    pr();
    const { follow } = await addFollow(
      id,
      "https://github.com/acme/app/pull/12",
      {
        by: "user",
        now,
      },
    );
    let n = 0;
    pollFollow.mockImplementation((f: SignalFollow, cursor: number) =>
      Promise.resolve({
        events: f.id === follow.id ? [reply(f, String(++n))] : [],
        unreachable: null,
        cursor: cursor + 1,
      }),
    );
    for (let i = 0; i < 3; i++) {
      now += SIGNAL_POLL_MS;
      await pollSignalTriggers(now);
    }
    expect(startAutomationRun).not.toHaveBeenCalled();

    // The next day at 09:00 one run takes them all.
    now = Date.UTC(2026, 11, 16, 9, 1);
    drainAutomationEvents(now);
    expect(startAutomationRun).toHaveBeenCalledTimes(1);
    expect(startAutomationRun.mock.calls[0][2].events).toHaveLength(3);
  });
});
