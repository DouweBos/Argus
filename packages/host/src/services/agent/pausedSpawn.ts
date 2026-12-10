import type { AgentSession } from "./models";
import type { Session } from "../session/models";
import type { LlmRunner } from "@argus/agent-runner";
import { DEFAULT_ACCOUNT_ID, getClaudeAccount } from "@argus/claude-accounts";
import { existsSync } from "node:fs";
import { appState } from "../../state";
import { getRunnerById } from "../llm/registry";
import { accountForSession } from "./projectAccount";

/** Exactly what was paused; anything gone is refused rather than replaced. */
export function pausedSpawn(paused: AgentSession): {
  argusSession: Session & { path: string };
  runner: LlmRunner;
  accountId: string;
} {
  const argusSession = appState.sessions.get(paused.sessionId);
  if (
    argusSession?.unavailable_reason === "paused" ||
    argusSession?.pause_transition === "pausing"
  ) {
    throw "Its session is paused. Resume the session to continue this chat";
  }
  // Not `liveSession`: an unplugged drive mustn't delete the session.
  if (!argusSession?.path || !existsSync(argusSession.path)) {
    throw "Its session's folder isn't available";
  }
  const runner = getRunnerById(paused.runner.id);
  if (!runner) {
    throw `${paused.runner.displayName} isn't set up on this computer any more`;
  }
  const accountId =
    paused.accountId ?? accountForSession(argusSession).accountId;
  if (accountId !== DEFAULT_ACCOUNT_ID && !getClaudeAccount(accountId)) {
    throw "The account it ran on was removed. Pick another account for this chat";
  }

  return {
    argusSession: argusSession as Session & { path: string },
    runner,
    accountId,
  };
}
