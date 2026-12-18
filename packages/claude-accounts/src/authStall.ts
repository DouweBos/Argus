/**
 * Agents whose last turn failed because their Claude account is signed out.
 * The CLI stays alive after the refusal, so no stop notice ever shows: this
 * stall is what puts the Signed out card in the chat until a turn gets through,
 * the agent moves to another account, or the account signs in again.
 */

import { capture as telemetryCapture } from "@argus/host-kit";
import { agentHost, emit } from "./config";

interface AuthState {
  /** This turn was refused for the account's sign-in. */
  hit: boolean;
  /** The last turn was refused and none has got through since. */
  stalled: boolean;
}

const states = new Map<string, AuthState>();

function stateFor(agentId: string): AuthState {
  let state = states.get(agentId);
  if (!state) {
    state = { hit: false, stalled: false };
    states.set(agentId, state);
  }

  return state;
}

function setStalled(agentId: string, stalled: boolean): void {
  const state = stateFor(agentId);
  if (state.stalled === stalled) {
    return;
  }
  state.stalled = stalled;
  emit(`agent:auth-stall:${agentId}`, stalled);
}

/** The current turn was refused because the account's sign-in is gone. */
export function noteAuthFailure(agentId: string): void {
  stateFor(agentId).hit = true;
}

/**
 * Called on every `result`: a refused turn starts the stall, any other ends it.
 * True when this result started one.
 */
export function onAuthTurnResult(agentId: string): boolean {
  const state = states.get(agentId);
  if (!state) {
    return false;
  }
  const hit = state.hit;
  state.hit = false;
  const started = hit && !state.stalled;
  setStalled(agentId, hit);

  return started;
}

export function isAuthStalled(agentId: string): boolean {
  return states.get(agentId)?.stalled === true;
}

/** The agent moved on (another account, a fresh sign-in): drop the card. */
export function endAuthStall(agentId: string): void {
  if (states.has(agentId)) {
    stateFor(agentId).hit = false;
    setStalled(agentId, false);
  }
}

/** The agent is gone; forget it without announcing anything. */
export function forgetAuthStall(agentId: string): void {
  states.delete(agentId);
}

/** Agents stalled on `accountId`'s sign-in, for picking up once it signs in again. */
export function authStalledOn(accountId: string): string[] {
  const host = agentHost();
  const found: string[] = [];
  for (const [agentId, state] of states) {
    if (state.stalled && host.agent(agentId)?.accountId === accountId) {
      found.push(agentId);
    }
  }

  return found;
}

/** A turn just stalled on a sign-in: count the card as offered. */
export function noteAuthStallStarted(otherAccounts: number): void {
  telemetryCapture("agent_signed_out_offered", {
    has_other_accounts: otherAccounts > 0,
  });
}
