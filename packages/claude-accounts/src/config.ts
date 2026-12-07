/**
 * What the embedder provides. Every field has a default, so a host that only
 * wants the account store can skip this; agent policies need `agents`.
 */

import type { AccountAgentHost } from "./agentHost";
import { argusHomeDir, emitHostEvent } from "@argus/host-kit";

/** The other runners the plan-limit readers report on. */
export interface RunnerDirectory {
  /** Display name for a runner id (`codex` → `Codex`); null falls back to the id. */
  label: (runnerId: string) => string | null;
  /** Runner ids installed on this machine; only these get their plan read. */
  available: () => Promise<Iterable<string>>;
}

/** A usage warning to show, built from `warningText` plus the account to offer. */
export interface UsageWarningNotice {
  title: string;
  body: string;
  /** Another Claude account with room, offered as Switch. */
  switchTo: { id: string; label: string } | null;
}

export interface ClaudeAccountsConfig {
  /**
   * Holds `claude-accounts.json`, the per-account `claude-accounts/<id>/`
   * namespaces and `usage-warnings.json`. Changing it signs every account out:
   * the CLI's keychain entry hashes the namespace path.
   */
  dataDir: () => string;
  /** Every event this package raises (see the README for the channels). */
  emit: (channel: string, payload: unknown) => void;
  runners: RunnerDirectory;
  /** The `usage_warning_percent` setting: a number, 0 for off, undefined for the default. */
  usageWarningPercent: () => number | undefined;
  notifyUsageWarning: (notice: UsageWarningNotice) => void;
  /** The embedder's agents, for the session policies; null until set. */
  agents: AccountAgentHost | null;
}

function defaults(): ClaudeAccountsConfig {
  return {
    dataDir: argusHomeDir,
    emit: emitHostEvent,
    runners: { label: () => null, available: async () => [] },
    usageWarningPercent: () => undefined,
    notifyUsageWarning: () => undefined,
    agents: null,
  };
}

let config = defaults();

/** Merge into the current configuration; call before using anything else. */
export function configureClaudeAccounts(
  next: Partial<ClaudeAccountsConfig>,
): void {
  config = { ...config, ...next };
}

/** Back to the defaults. For tests. */
export function resetClaudeAccountsConfig(): void {
  config = defaults();
}

export function accountsConfig(): ClaudeAccountsConfig {
  return config;
}

export function emit(channel: string, payload: unknown): void {
  config.emit(channel, payload);
}

export function agentHost(): AccountAgentHost {
  if (!config.agents) {
    throw "Claude account policies need configureClaudeAccounts({ agents }).";
  }

  return config.agents;
}
