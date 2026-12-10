/**
 * The Claude account a session runs as: its pin, its project's default, or the
 * app's active account.
 */

import type { Session } from "../session/models";
import {
  type AccountSource,
  resolveSessionAccount,
} from "@argus/claude-accounts";
import { loadArgusConfig } from "../session/argusConfig";

/** The project's default Claude account, if it sets one. */
export function projectDefaultAccount(
  repoRoot: string | null | undefined,
): string | null {
  if (!repoRoot) {
    return null;
  }
  try {
    return loadArgusConfig(repoRoot).claude_account_id ?? null;
  } catch {
    return null;
  }
}

export function accountForSession(
  session: Pick<Session, "claude_account_id" | "repo_root"> | null | undefined,
): { accountId: string; source: AccountSource } {
  return resolveSessionAccount(
    session,
    projectDefaultAccount(session?.repo_root),
  );
}
