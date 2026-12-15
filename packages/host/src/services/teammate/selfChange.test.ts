/** A teammate changing itself: only on its owner's turn, always with Undo. */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
const resolveFollowLink = vi.fn();
vi.mock("../signals/follows/resolve", () => ({ resolveFollowLink }));
const openThread = vi.fn();
vi.mock("./threads", () => ({ openThread }));
const submitAgentMessage = vi.fn();
vi.mock("../agent/conversation/actions", () => ({ submitAgentMessage }));

const { getAutomation, resetAutomationCache } =
  await import("../automation/manager");
const { undoChange } = await import("../assistant/undo");
const { addDuty, createTeammate, dutiesOf } = await import("./manager");
const { resetTeammateCache } = await import("./registry");
const { readSoul } = await import("./soul");
const {
  acceptPendingChange,
  applyAddDuty,
  applyFollow,
  applySoul,
  applyUpdateDuty,
  resetSelfChanges,
  selfChange,
} = await import("./selfChange");

let home: string;
let previousHome: string | undefined;

function signalTeammate(enabled = true) {
  const teammate = createTeammate({ name: "Feedback Watcher", enabled });
  const duty = addDuty(teammate.id, {
    name: "Watch feedback",
    playbook: "# Watch",
    trigger: {
      kind: "signal",
      on: ["thread_reply"],
      labels: [],
      fire: "each",
      max_runs_per_hour: 4,
    },
  });

  return { teammate, duty };
}

describe("teammate self-changes", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-self-"));
    process.env.ARGUS_HOME = home;
    resetAutomationCache();
    resetTeammateCache();
    resetSelfChanges();
    resolveFollowLink.mockResolvedValue({
      follow: {
        kind: "slack_channel",
        url: "https://acme.slack.com/archives/C1",
        ref: { channel: "C1" },
        title: "#checkout-feedback",
        feature_terms: [],
        unreachable: null,
      },
      derived: [],
    });
    openThread.mockResolvedValue({ agent_id: "agent-1" });
    submitAgentMessage.mockReset();
  });

  afterEach(() => {
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
  });

  it("follows on its only signal duty with a line, and Undo puts it back", async () => {
    const { teammate, duty } = signalTeammate();
    const { change, line } = await applyFollow(teammate.id, {
      url: "https://acme.slack.com/archives/C1",
      reason: "checkout feedback",
      endsAt: Date.UTC(2026, 11, 29),
    });
    expect(line).toBe("Now following #checkout-feedback until 29 Dec");
    expect(change.line).toBe(line);
    const trigger = getAutomation(duty.id)!.trigger;
    expect(trigger.kind === "signal" && trigger.on).toContain(
      "channel_message",
    );
    expect(getAutomation(duty.id)!.follows).toHaveLength(1);

    await undoChange(change.id);
    expect(getAutomation(duty.id)!.follows).toEqual([]);
    const restored = getAutomation(duty.id)!.trigger;
    expect(restored.kind === "signal" && restored.on).toEqual(["thread_reply"]);
  });

  it("changes nothing for someone else and applies once the owner accepts", async () => {
    const { teammate, duty } = signalTeammate();
    const asked = await selfChange({
      teammateId: teammate.id,
      ownerTurn: false,
      action: "follow",
      what: "follow #checkout-feedback",
      askedBy: "Someone in Slack",
      apply: () =>
        applyFollow(teammate.id, {
          url: "https://acme.slack.com/archives/C1",
          reason: "x",
          endsAt: null,
        }),
    });
    expect(asked.applied).toBe(false);
    expect(getAutomation(duty.id)!.follows ?? []).toEqual([]);
    await vi.waitFor(() => expect(submitAgentMessage).toHaveBeenCalled());
    expect(submitAgentMessage.mock.calls[0][1].text).toContain(
      "apply_pending_change",
    );

    const pendingId = asked.applied ? "" : asked.pendingId;
    await expect(
      acceptPendingChange(teammate.id, pendingId, false),
    ).rejects.toMatch(/only your owner/);
    await acceptPendingChange(teammate.id, pendingId, true);
    expect(getAutomation(duty.id)!.follows).toHaveLength(1);
    await expect(
      acceptPendingChange(teammate.id, pendingId, true),
    ).rejects.toMatch(/isn't waiting/);
  });

  it("adds a duty paused with its teammate, and rewrites its soul with Undo", async () => {
    const { teammate } = signalTeammate(false);
    applyAddDuty(teammate.id, {
      name: "Second",
      playbook: "# Two",
      trigger: { kind: "manual" },
    });
    const added = dutiesOf(teammate.id).find((d) => d.name === "Second")!;
    expect(added.enabled).toBe(false);
    expect(added.autonomy).toBeNull();

    const before = readSoul(teammate.id);
    const { change } = applySoul(teammate.id, "Be brief.");
    expect(readSoul(teammate.id)).toBe("Be brief.");
    await undoChange(change.id);
    expect(readSoul(teammate.id)).toBe(before);
  });

  it("changes only a duty's name, playbook, trigger and instructions, never its autonomy or switch", async () => {
    const { teammate, duty } = signalTeammate();
    const patch = { playbook: "# New", autonomy: "merge", enabled: false };
    const { change } = applyUpdateDuty(teammate.id, duty.id, patch);
    const after = getAutomation(duty.id)!;
    expect(after.playbook).toBe("# New");
    expect(after.autonomy).toBe(duty.autonomy);
    expect(after.enabled).toBe(duty.enabled);
    await undoChange(change.id);
    expect(getAutomation(duty.id)!.playbook).toBe("# Watch");
  });

  it("refuses a duty that isn't one of its signal duties", async () => {
    const teammate = createTeammate({ name: "Nobody" });
    await expect(
      applyFollow(teammate.id, {
        url: "https://acme.slack.com/archives/C1",
        reason: "x",
        endsAt: null,
      }),
    ).rejects.toMatch(/signal trigger/);
  });
});
