/**
 * A signal trigger's Following list: add a pasted link, extend, catch up on or stop one.
 * All `control`; each answer is the automation as the computer now has it.
 * No telemetry here: the computer captures every follow change itself.
 */

import type { RemoteAutomationDetail } from "@argus/remote-protocol";
import { describeError } from "@argus/client-core";
import { request } from "../lib/request";
import { useAutomationsStore } from "./automations";
import { currentTransport } from "./connection";

// Following a pull request reads it and its linked issues first.
const ADD_TIMEOUT_MS = 60_000;

function transport() {
  const t = currentTransport();
  if (!t) {
    throw new Error("Not connected to a computer.");
  }

  return t;
}

function store(automation: RemoteAutomationDetail): void {
  useAutomationsStore.setState((s) => ({
    detailById: { ...s.detailById, [automation.id]: automation },
  }));
}

/** The automation as saved now (adding turns on Following's events); rejects with the computer's reason. */
export async function addFollow(
  automationId: string,
  url: string,
): Promise<RemoteAutomationDetail> {
  try {
    const { automation } = await request(
      transport(),
      "automations.follow_add",
      { automation_id: automationId, url },
      { timeoutMs: ADD_TIMEOUT_MS },
    );
    store(automation);

    return automation;
  } catch (err) {
    throw new Error(describeError(err));
  }
}

/** Rejects with the computer's reason. */
export async function extendFollow(
  automationId: string,
  followId: string,
  endsAt: number | null,
): Promise<void> {
  try {
    const { automation } = await request(
      transport(),
      "automations.follow_extend",
      { automation_id: automationId, follow_id: followId, ends_at: endsAt },
    );
    store(automation);
  } catch (err) {
    throw new Error(`Couldn't extend it — ${describeError(err)}`);
  }
}

/** The catch-up run's id; rejects with the computer's reason, also when it was skipped. */
export async function catchUpFollow(
  automationId: string,
  followId: string,
): Promise<string> {
  let run;
  try {
    ({ run } = await request(transport(), "automations.follow_catch_up", {
      automation_id: automationId,
      follow_ids: [followId],
    }));
  } catch (err) {
    throw new Error(`Couldn't catch up — ${describeError(err)}`);
  }
  if (run.status === "skipped") {
    throw new Error(`Couldn't catch up — ${run.error ?? "it was skipped."}`);
  }

  return run.id;
}

/** Rejects with the computer's reason. */
export async function removeFollow(
  automationId: string,
  followId: string,
): Promise<void> {
  try {
    const { automation } = await request(
      transport(),
      "automations.follow_remove",
      { automation_id: automationId, follow_id: followId },
    );
    store(automation);
  } catch (err) {
    throw new Error(`Couldn't stop following it — ${describeError(err)}`);
  }
}
