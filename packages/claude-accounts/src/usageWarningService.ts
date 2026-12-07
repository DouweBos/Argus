/**
 * The usage warning: a needs-you notification, once per window, when a plan
 * limit in use reaches `usage_warning_percent`. The embedder shows it
 * (`notifyUsageWarning`); Argus rides the agent notification path, offering
 * Switch when another Claude account has room.
 */

import { capture, warn } from "@argus/host-kit";
import type {
  ClaudeAccountLimits,
  RunnerUsageLimits,
  UsageLimitWindow,
} from "@argus/remote-protocol";
import { getActiveAccountId, listClaudeAccounts } from "./accounts";
import { type AccountAgent, isGone } from "./agentHost";
import { accountsConfig } from "./config";
import { pickAutoSwitchAccount } from "./limitAutoSwitch";
import { limitsWithin, sessionAccountId, tightestWindow } from "./limitHandoff";
import { getAccountLimits, onClaudeAccountLimits } from "./limits";
import {
  getRunnerLimits,
  isPlanRunner,
  onRunnerUsageLimits,
  type PlanRunner,
} from "./runnerLimits";
import { loadFiredWarnings, saveFiredWarnings } from "./usageWarningLog";
import {
  dueWarnings,
  type FiredWarnings,
  pruneFired,
  thresholdBucket,
  usageWarningThreshold,
  warningText,
} from "./usageWarnings";

const CLAUDE = "claude-code";
/** Running agents' plans are read this often, so a warning doesn't wait for the Usage screen. */
const POLL_MS = 10 * 60_000;
const SWITCH_PROBE_MS = 4_000;

let fired: FiredWarnings | null = null;
let chain: Promise<void> = Promise.resolve();

/** One check at a time: two readings racing would both see the window unwarned. */
function enqueue(job: () => Promise<void>): void {
  chain = chain.then(job).catch((e: unknown) => {
    warn(`[usage] usage warning failed: ${String(e)}`);
  });
}

function threshold(): number | null {
  return usageWarningThreshold(accountsConfig().usageWarningPercent());
}

function accountOf(agent: AccountAgent): string | null {
  if (agent.runnerId !== CLAUDE) {
    return null;
  }

  return agent.accountId ?? sessionAccountId(agent.sessionId);
}

/** The embedder's agents, or none when it hasn't wired any. */
function liveAgents(): Iterable<AccountAgent> {
  return accountsConfig().agents?.agents() ?? [];
}

/** Only accounts work runs on: the active one, or one a live agent still uses. */
function claudeAccountInUse(accountId: string): boolean {
  if (accountId === getActiveAccountId()) {
    return true;
  }
  for (const agent of liveAgents()) {
    if (!isGone(agent) && accountOf(agent) === accountId) {
      return true;
    }
  }

  return false;
}

/** The signed-in account with the most room left, if it's under the threshold. */
async function switchTarget(
  fromId: string,
  limit: number,
): Promise<{ id: string; label: string } | null> {
  const others = listClaudeAccounts().filter(
    (a) =>
      a.id !== fromId && Boolean(a.email) && !a.needs_reauth && !a.rate_limited,
  );
  const rows = await Promise.all(
    others.map(async (a) => ({
      account_id: a.id,
      label: a.label || a.email || "Claude",
      detail: null,
      usage: tightestWindow(await limitsWithin(a.id, SWITCH_PROBE_MS)),
    })),
  );
  const best = pickAutoSwitchAccount(rows);

  return best?.usage && best.usage.used_percent < limit
    ? { id: best.account_id, label: best.label }
    : null;
}

interface Reading {
  runner: PlanRunner | typeof CLAUDE;
  accountId: string | null;
  windows: UsageLimitWindow[];
}

async function check(reading: Reading): Promise<void> {
  const limit = threshold();
  if (limit === null) {
    return;
  }
  const now = Date.now();
  const result = dueWarnings(
    reading.runner,
    reading.accountId,
    reading.windows,
    limit,
    (fired ??= loadFiredWarnings()),
    now,
  );
  if (result.changed) {
    fired = pruneFired(result.fired, now);
    saveFiredWarnings(fired);
  }
  const window = result.due[0];
  if (!window) {
    return;
  }

  const claudeAccounts = listClaudeAccounts();
  const account =
    reading.runner === CLAUDE && claudeAccounts.length > 1
      ? claudeAccounts.find((a) => a.id === reading.accountId)
      : undefined;
  // Moving the active account only helps when it's the one running low.
  const target =
    reading.runner === CLAUDE &&
    reading.accountId !== null &&
    reading.accountId === getActiveAccountId()
      ? await switchTarget(reading.accountId, limit)
      : null;
  const text = warningText({
    runnerLabel:
      accountsConfig().runners.label(reading.runner) ?? reading.runner,
    accountLabel: account ? account.label || account.email || null : null,
    window,
    switchLabel: target?.label ?? null,
    now,
  });
  accountsConfig().notifyUsageWarning({ ...text, switchTo: target });
  capture("usage_warning_sent", {
    runner: reading.runner,
    threshold_bucket: thresholdBucket(limit),
    switch_offered: target !== null,
  });
}

function onClaudeLimits(limits: ClaudeAccountLimits): void {
  if (limits.status !== "ok" || !claudeAccountInUse(limits.account_id)) {
    return;
  }
  enqueue(() =>
    check({
      runner: CLAUDE,
      accountId: limits.account_id,
      windows: limits.windows,
    }),
  );
}

function onRunnerLimits(limits: RunnerUsageLimits): void {
  if (limits.status !== "ok" || !isPlanRunner(limits.runner)) {
    return;
  }
  const runner = limits.runner;
  enqueue(() => check({ runner, accountId: null, windows: limits.windows }));
}

/** Read the plans busy agents run on; cached readings cost nothing. */
function pollBusyPlans(): void {
  if (threshold() === null) {
    return;
  }
  const accounts = new Set<string>();
  const runners = new Set<PlanRunner>();
  for (const agent of liveAgents()) {
    if (!agent.busy) {
      continue;
    }
    const account = accountOf(agent);
    if (account !== null) {
      accounts.add(account);
    } else if (isPlanRunner(agent.runnerId)) {
      runners.add(agent.runnerId);
    }
  }
  for (const id of accounts) {
    getAccountLimits(id).then(onClaudeLimits, () => undefined);
  }
  for (const runner of runners) {
    getRunnerLimits(runner).then(onRunnerLimits, () => undefined);
  }
}

let detach: (() => void)[] = [];
let timer: NodeJS.Timeout | null = null;

export function startUsageWarnings(): void {
  if (timer) {
    return;
  }
  detach = [
    onClaudeAccountLimits(onClaudeLimits),
    onRunnerUsageLimits(onRunnerLimits),
  ];
  timer = setInterval(pollBusyPlans, POLL_MS);
  timer.unref();
}

export function stopUsageWarnings(): void {
  for (const off of detach) {
    off();
  }
  detach = [];
  fired = null;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
