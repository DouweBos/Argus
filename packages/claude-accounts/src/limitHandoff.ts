/**
 * Which other signed-in Claude accounts an agent stalled on a spent plan limit
 * could move to. Offered on the limit card; moved automatically only when the
 * agent's limit policy opts in (`limitAutoSwitch`), since people keep personal and work plans apart.
 */

import type { AccountAgent } from "./agentHost";
import { capture as telemetryCapture } from "@argus/host-kit";
import type {
  ClaudeAccountLimits,
  LimitHandoffAccount,
  UsageLimitWindow,
} from "@argus/remote-protocol";
import {
  type ClaudeAccount,
  listClaudeAccounts,
  resolveAccountForSession,
} from "./accounts";
import { isAuthStalled } from "./authStall";
import { agentHost } from "./config";
import { endLimitStall, isLimitStalled } from "./limitResume";
import { getAccountLimits } from "./limits";

/** How long the card waits on a usage probe before showing the account without numbers. */
const USAGE_WAIT_MS = 4_000;

function currentAccountId(agentId: string): string | null {
  const agent = agentHost().agent(agentId);
  if (!agent) {
    return null;
  }

  return agent.accountId ?? sessionAccountId(agent.sessionId);
}

/** The account a session's agents run on: its pin, its project's default, or the active account. */
export function sessionAccountId(sessionId: string): string {
  const host = agentHost();

  return resolveAccountForSession(
    { claude_account_id: host.sessionAccount(sessionId) },
    host.projectAccount?.(sessionId),
  );
}

/** Signed in, not the agent's own, and not known to be spent or logged out. */
export function handoffCandidates(agentId: string): ClaudeAccount[] {
  const current = currentAccountId(agentId);
  if (current === null) {
    return [];
  }

  return listClaudeAccounts().filter(
    (a) =>
      a.id !== current &&
      Boolean(a.email) &&
      !a.needs_reauth &&
      !a.rate_limited,
  );
}

/**
 * Agents spawned under `agentId`, and theirs, that are stalled on a limit too
 * and could move to `accountId` with it.
 */
export function stalledChildren(
  agentId: string,
  accountId: string,
): AccountAgent[] {
  const found: AccountAgent[] = [];
  const seen = new Set([agentId]);
  const parents = [agentId];
  while (parents.length > 0) {
    const parent = parents.pop();
    for (const agent of agentHost().agents()) {
      if (agent.parentAgentId !== parent || seen.has(agent.agentId)) {
        continue;
      }
      seen.add(agent.agentId);
      parents.push(agent.agentId);
      if (
        agent.status !== "stopped" &&
        agent.status !== "error" &&
        isLimitStalled(agent.agentId) &&
        handoffCandidates(agent.agentId).some((a) => a.id === accountId)
      ) {
        found.push(agent);
      }
    }
  }

  return found;
}

/** The window closest to its limit, when the probe could read the plan. */
export function tightestWindow(
  limits: ClaudeAccountLimits | null,
): UsageLimitWindow | null {
  if (limits?.status !== "ok") {
    return null;
  }

  return limits.windows.reduce<UsageLimitWindow | null>(
    (worst, w) => (!worst || w.used_percent > worst.used_percent ? w : worst),
    null,
  );
}

function isSpent(window: UsageLimitWindow | null, now: number): boolean {
  return (
    window !== null &&
    window.used_percent >= 100 &&
    (window.resets_at === null || window.resets_at > now)
  );
}

/** An account's limits, or null when the probe takes longer than `ms`. */
export async function limitsWithin(
  id: string,
  ms: number,
  refresh = false,
): Promise<ClaudeAccountLimits | null> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([
      getAccountLimits(id, refresh).catch(() => null),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The agent's own plan reads as having room again, so the stall is stale. */
async function ownPlanRecovered(agentId: string, now: number) {
  const current = currentAccountId(agentId);
  if (current === null) {
    return false;
  }
  // A cached reading may predate the refusal.
  const limits = await limitsWithin(current, USAGE_WAIT_MS, true);

  return limits?.status === "ok" && !isSpent(tightestWindow(limits), now);
}

/** The card's rows: empty unless the agent is stalled on a limit or a sign-in. */
export async function limitHandoffAccounts(
  agentId: string,
): Promise<LimitHandoffAccount[]> {
  const signedOut = isAuthStalled(agentId);
  if (!isLimitStalled(agentId) && !signedOut) {
    return [];
  }
  const candidates = handoffCandidates(agentId);
  if (candidates.length === 0) {
    return [];
  }
  const now = Date.now();
  const [recovered, rows] = await Promise.all([
    ownPlanRecovered(agentId, now),
    Promise.all(
      candidates.map(async (a) => {
        const label = a.label || a.email || "Claude";
        const usage = tightestWindow(await limitsWithin(a.id, USAGE_WAIT_MS));

        return {
          account_id: a.id,
          label,
          detail:
            (a.email && a.email !== label ? a.email : a.subscription_type) ??
            null,
          usage,
          children: stalledChildren(agentId, a.id).length,
        };
      }),
    ),
  ]);
  // A signed-out agent's own plan having room says nothing about its sign-in.
  if (recovered && !signedOut) {
    endLimitStall(agentId);

    return [];
  }

  return rows.filter((r) => !isSpent(r.usage, now));
}

function countBucket(n: number): "1" | "2" | "3+" {
  if (n >= 3) {
    return "3+";
  }

  return n === 2 ? "2" : "1";
}

/** A turn just stalled on the limit: count it as offered when there's somewhere to go. */
export function noteLimitStallStarted(agentId: string): void {
  const eligible = handoffCandidates(agentId).length;
  if (eligible > 0) {
    telemetryCapture("limit_handoff_offered", {
      eligible_count_bucket: countBucket(eligible),
    });
  }
}
