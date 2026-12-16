/**
 * A teammate changing itself: following and unfollowing items, adding or
 * editing its own duties (playbook, trigger, extra instructions) and
 * rewriting its soul. Only its owner's turn may do it. Anyone else's request
 * becomes a pending change: the teammate asks its owner in its newest
 * conversation, and the owner's yes applies it. Autonomy, projects,
 * guardrails, account, model and the enabled switch are never in reach.
 *
 * Every change is recorded like the Assistant's, so its line carries Undo.
 */

import type { Automation, AutomationTrigger } from "../automation/models";
import type { AssistantChange } from "@argus/remote-protocol";
import crypto from "node:crypto";
import { warn } from "@argus/host/logger";
import { recordChange } from "../assistant/undo";
import { followLine } from "../automation/followList";
import { addFollow, removeFollow, restoreFollows } from "../automation/follows";
import {
  deleteAutomation,
  requireAutomation,
  updateAutomation,
} from "../automation/manager";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import {
  addDuty,
  dutiesOf,
  requireTeammate,
  saveTeammateSoul,
} from "./manager";
import { readSoul } from "./soul";
import { openThread } from "./threads";

export type SelfChangeAction =
  | "add_duty"
  | "catch_up"
  | "follow"
  | "soul"
  | "unfollow"
  | "update_duty";

/** What a self-change tool returns: the change with its line, or the pending ask. */
export type SelfChangeOutcome =
  | { applied: false; pendingId: string; message: string }
  | { applied: true; change: AssistantChange; line: string };

interface Pending {
  teammateId: string;
  action: SelfChangeAction;
  /** "follow #checkout-feedback", as the owner is asked it. */
  what: string;
  apply: () => Promise<{ change: AssistantChange; line: string }>;
  at: number;
}

const PENDING_TTL_MS = 7 * 24 * 60 * 60_000;
const pending = new Map<string, Pending>();

/** Test seam. */
export function resetSelfChanges(): void {
  pending.clear();
}

const base = { kind: "teammate", scope: null, repo_root: null } as const;

/** The duty a follow goes on: the one named, or the teammate's only signal duty. */
export function followDuty(
  teammateId: string,
  dutyId?: string | null,
): Automation {
  const duties = dutiesOf(teammateId);
  if (dutyId) {
    const duty = duties.find((d) => d.id === dutyId);
    if (!duty) {
      throw `That duty isn't yours. Your duties: ${duties.map((d) => `${d.name} (${d.id})`).join(", ") || "none"}.`;
    }

    return duty;
  }
  const signal = duties.filter((d) => d.trigger.kind === "signal");
  if (signal.length === 1) {
    return signal[0]!;
  }
  if (signal.length === 0) {
    throw "None of your duties has a signal trigger to follow things with. Add one with add_own_duty first.";
  }
  throw `You have several signal duties; pass duty_id: ${signal.map((d) => `${d.name} (${d.id})`).join(", ")}.`;
}

function requireOwnDuty(teammateId: string, dutyId: string): Automation {
  const duty = requireAutomation(dutyId);
  if (duty.teammate_id !== teammateId) {
    throw "That duty isn't yours; you can only change your own.";
  }

  return duty;
}

export async function applyFollow(
  teammateId: string,
  input: {
    url: string;
    reason: string;
    dutyId?: string | null;
    endsAt: number | null;
    terms?: string[];
  },
): Promise<{ change: AssistantChange; line: string }> {
  const duty = followDuty(teammateId, input.dutyId);
  const added = await addFollow(duty.id, input.url, {
    reason: input.reason,
    endsAt: input.endsAt,
    terms: input.terms ?? null,
    by: "teammate",
  });
  const extra =
    added.derived.length > 0 ? ` and ${added.derived.length} linked` : "";
  const line = `Now following ${followLine(added.follow)}${extra}`;
  const change = recordChange(
    {
      ...base,
      action: "follow",
      subject: requireTeammate(teammateId).name,
      deltas: [{ key: "following", after: followLine(added.follow) }],
      line,
      catch_up: {
        automation_id: duty.id,
        follow_ids: [added.follow.id, ...added.derived.map((d) => d.id)],
        run_id: null,
      },
    },
    () => {
      restoreFollows(duty.id, added.before);
      updateAutomation(duty.id, { trigger: added.beforeOn });
    },
  );

  return { change, line };
}

export function applyUnfollow(
  teammateId: string,
  input: { followId: string; dutyId?: string | null },
): { change: AssistantChange; line: string } {
  const duty = input.dutyId
    ? requireOwnDuty(teammateId, input.dutyId)
    : dutiesOf(teammateId).find((d) =>
        d.follows?.some((f) => f.id === input.followId),
      );
  if (!duty) {
    throw "None of your duties follows that.";
  }
  const removed = removeFollow(duty.id, input.followId, "teammate");
  const line = `Stopped following ${removed.follow.title}`;
  const change = recordChange(
    {
      ...base,
      action: "unfollow",
      subject: requireTeammate(teammateId).name,
      deltas: [{ key: "following", before: removed.follow.title }],
      line,
    },
    () => {
      restoreFollows(duty.id, removed.before);
    },
  );

  return { change, line };
}

export interface OwnDutyInput {
  name: string;
  description?: string;
  trigger: AutomationTrigger;
  playbook: string;
  extra_instructions?: string;
}

export function applyAddDuty(
  teammateId: string,
  input: OwnDutyInput,
): { change: AssistantChange; line: string } {
  const teammate = requireTeammate(teammateId);
  // Paused with its teammate; autonomy, projects and the rest follow the teammate.
  const duty = addDuty(teammateId, { ...input, enabled: teammate.enabled });
  const line = `Added the duty ${duty.name}`;
  const change = recordChange(
    {
      ...base,
      action: "add_job",
      subject: teammate.name,
      deltas: [{ key: "job", after: duty.name }],
      line,
    },
    () => deleteAutomation(duty.id),
  );

  return { change, line };
}

export type OwnDutyPatch = Partial<
  Pick<Automation, "extra_instructions" | "name" | "playbook" | "trigger">
>;

const OWN_DUTY_FIELDS: (keyof OwnDutyPatch)[] = [
  "extra_instructions",
  "name",
  "playbook",
  "trigger",
];

export function applyUpdateDuty(
  teammateId: string,
  dutyId: string,
  patch: OwnDutyPatch,
): { change: AssistantChange; line: string } {
  const before = structuredClone(requireOwnDuty(teammateId, dutyId));
  // Whitelisted here too: autonomy, projects and the switch are never the teammate's.
  const keys = OWN_DUTY_FIELDS.filter((k) => patch[k] !== undefined);
  if (keys.length === 0) {
    throw "Nothing to change: pass a playbook, trigger, extra instructions or name.";
  }
  const duty = updateAutomation(
    dutyId,
    Object.fromEntries(keys.map((k) => [k, patch[k]])) as OwnDutyPatch,
  );
  const labels: Record<keyof OwnDutyPatch, string> = {
    extra_instructions: "extra instructions",
    name: "name",
    playbook: "playbook",
    trigger: "trigger",
  };
  const line = `Updated ${duty.name}: ${keys.map((k) => labels[k]).join(", ")}`;
  const back = Object.fromEntries(
    keys.map((k) => [k, before[k]]),
  ) as OwnDutyPatch;
  const change = recordChange(
    {
      kind: "automation",
      action: "update",
      scope: null,
      repo_root: null,
      subject: duty.name,
      deltas: keys.map((k) => ({
        key: k,
        after: k === "trigger" ? "Changed" : "Edited",
      })),
      line,
    },
    () => {
      updateAutomation(dutyId, back);
    },
  );

  return { change, line };
}

export function applySoul(
  teammateId: string,
  soul: string,
): { change: AssistantChange; line: string } {
  if (!soul.trim()) {
    throw "A soul can't be empty.";
  }
  const teammate = requireTeammate(teammateId);
  const previous = readSoul(teammateId);
  saveTeammateSoul(teammateId, soul);
  const line = "Rewrote its soul";
  const change = recordChange(
    {
      ...base,
      action: "update",
      subject: teammate.name,
      deltas: [{ key: "soul", after: "Rewritten" }],
      line,
    },
    () => saveTeammateSoul(teammateId, previous),
  );

  return { change, line };
}

/**
 * Apply now on the owner's turn; otherwise hold it and ask the owner in the
 * teammate's newest conversation.
 */
export async function selfChange(opts: {
  teammateId: string;
  ownerTurn: boolean;
  action: SelfChangeAction;
  what: string;
  /** Who asked, when it wasn't the owner: "someone in Slack". */
  askedBy: string;
  apply: () =>
    | Promise<{ change: AssistantChange; line: string }>
    | { change: AssistantChange; line: string };
}): Promise<SelfChangeOutcome> {
  if (opts.ownerTurn) {
    const done = await opts.apply();
    telemetryCapture("teammate_self_change", {
      action: opts.action,
      outcome: "applied",
    });

    return { applied: true, ...done };
  }
  sweep();
  const id = crypto.randomUUID();
  pending.set(id, {
    teammateId: opts.teammateId,
    action: opts.action,
    what: opts.what,
    apply: async () => opts.apply(),
    at: Date.now(),
  });
  telemetryCapture("teammate_self_change", {
    action: opts.action,
    outcome: "asked_owner",
  });
  askOwner(opts.teammateId, id, opts.what, opts.askedBy).catch(() => undefined);

  return {
    applied: false,
    pendingId: id,
    message: `Not done: only your owner can change your follows, duties or soul, or start a catch-up. You're asking them in your conversation with them, with the change ready; tell ${opts.askedBy} it's waiting on your owner.`,
  };
}

/** The owner said yes: apply what was asked. Only on the owner's turn. */
export async function acceptPendingChange(
  teammateId: string,
  pendingId: string,
  ownerTurn: boolean,
): Promise<{ change: AssistantChange; line: string }> {
  const entry = pending.get(pendingId);
  if (!entry || entry.teammateId !== teammateId) {
    throw "That change isn't waiting any more.";
  }
  if (!ownerTurn) {
    telemetryCapture("teammate_self_change", {
      action: entry.action,
      outcome: "refused",
    });
    throw "Refused: only your owner can accept it, in their own message.";
  }
  pending.delete(pendingId);
  const done = await entry.apply();
  telemetryCapture("teammate_self_change", {
    action: entry.action,
    outcome: "accepted",
  });

  return done;
}

export interface PendingChangeSummary {
  pending_id: string;
  teammate_id: string;
  action: SelfChangeAction;
  what: string;
  asked_at: string;
}

/** What waits on the owner, newest first; optionally one teammate's. */
export function listPendingChanges(
  teammateId?: string,
): PendingChangeSummary[] {
  sweep();

  return [...pending.entries()]
    .filter(([, e]) => !teammateId || e.teammateId === teammateId)
    .sort(([, a], [, b]) => b.at - a.at)
    .map(([id, e]) => ({
      pending_id: id,
      teammate_id: e.teammateId,
      action: e.action,
      what: e.what,
      asked_at: new Date(e.at).toISOString(),
    }));
}

/** The owner said no: drop it without applying anything. */
export function declinePendingChange(pendingId: string): PendingChangeSummary {
  const entry = pending.get(pendingId);
  if (!entry) {
    throw "That change isn't waiting any more.";
  }
  pending.delete(pendingId);
  telemetryCapture("teammate_self_change", {
    action: entry.action,
    outcome: "declined",
  });

  return {
    pending_id: pendingId,
    teammate_id: entry.teammateId,
    action: entry.action,
    what: entry.what,
    asked_at: new Date(entry.at).toISOString(),
  };
}

function sweep(now = Date.now()): void {
  for (const [id, entry] of pending) {
    if (now - entry.at > PENDING_TTL_MS) {
      pending.delete(id);
    }
  }
}

async function askOwner(
  teammateId: string,
  pendingId: string,
  what: string,
  askedBy: string,
): Promise<void> {
  try {
    const opened = await openThread(teammateId);
    const { submitAgentMessage } =
      await import("../agent/conversation/actions");
    await submitAgentMessage(
      opened.agent_id,
      {
        author: "Argus",
        text: `[Argus] ${askedBy} asked you to ${what}. Only your owner can approve changes to your follows, duties or soul, and catch-ups. Ask them in one short message whether to go ahead. If they say yes, call \`apply_pending_change\` with pending_id "${pendingId}"; if they say no, leave it.`,
        displayText: `Asked to ${what}`,
      },
      { whenBusy: "after_turn" },
    );
  } catch (e) {
    warn(
      `[teammate] couldn't ask ${teammateId}'s owner about a change: ${String(e)}`,
    );
  }
}
