/**
 * Auto-switch for agents stalled on a spent plan limit: when the agent's limit
 * policy says `autoSwitchAccount`, the agent moves to the signed-in Claude
 * account with the most usage left and continues there.
 */

import { capture as telemetryCapture, warn } from "@argus/host-kit";
import type { LimitHandoffAccount } from "@argus/remote-protocol";
import { handoffAgentToAccount } from "./accountSwitch";
import { isGone } from "./agentHost";
import { agentHost } from "./config";
import { limitHandoffAccounts } from "./limitHandoff";
import { onLimitStall } from "./limitResume";

function autoSwitchEnabled(agentId: string): boolean {
  const host = agentHost();
  const agent = host.agent(agentId);
  // Only Claude Code has more than one account, so a move never changes provider.
  if (!agent || agent.runnerId !== "claude-code") {
    return false;
  }

  return host.limitPolicy(agentId).autoSwitchAccount;
}

/**
 * The account that runs longest: lowest usage on its tightest window. Accounts
 * whose usage couldn't be read are skipped, since they may be spent too.
 */
export function pickAutoSwitchAccount(
  rows: LimitHandoffAccount[],
): LimitHandoffAccount | null {
  return rows.reduce<LimitHandoffAccount | null>((best, row) => {
    if (!row.usage) {
      return best;
    }

    return !best?.usage || row.usage.used_percent < best.usage.used_percent
      ? row
      : best;
  }, null);
}

function whenIdle(agentId: string): Promise<boolean> {
  const host = agentHost();
  const agent = host.agent(agentId);
  if (!agent || isGone(agent)) {
    return Promise.resolve(false);
  }
  if (!agent.busy) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    // Deferred: turn-end callbacks may run inside a loop that clears the list after.
    host.onTurnEnd(agentId, (status) =>
      queueMicrotask(() => resolve(status === "idle")),
    );
  });
}

/** A turn just stalled on the limit: move it to another account when the project asks for that. */
export async function autoSwitchOnLimit(agentId: string): Promise<void> {
  if (!autoSwitchEnabled(agentId) || !(await whenIdle(agentId))) {
    return;
  }
  const target = pickAutoSwitchAccount(await limitHandoffAccounts(agentId));
  if (!target) {
    telemetryCapture("agent_limit_auto_switch", { outcome: "no_account" });

    return;
  }
  try {
    await handoffAgentToAccount(agentId, target.account_id, "auto_limit");
    telemetryCapture("agent_limit_auto_switch", { outcome: "switched" });
  } catch (e) {
    warn(`[agent:${agentId}] automatic account switch failed: ${String(e)}`);
    telemetryCapture("agent_limit_auto_switch", { outcome: "failed" });
  }
}

let detach: (() => void) | null = null;

export function startLimitAutoSwitch(): void {
  detach ??= onLimitStall((agentId, stalled) => {
    if (stalled) {
      autoSwitchOnLimit(agentId).catch((e: unknown) => {
        warn(
          `[agent:${agentId}] automatic account switch failed: ${String(e)}`,
        );
      });
    }
  });
}

export function stopLimitAutoSwitch(): void {
  detach?.();
  detach = null;
}
