/** What `@argus/claude-accounts` needs from the host beyond its agents: runner names, the warning setting, notifications. */

import { configureClaudeAccounts } from "@argus/claude-accounts";
import { loadAppSettings } from "../appSettings/store";
import { getRunnerById, runnerAvailability } from "../llm/registry";
import { switchAccountActions } from "../notifications/actions";
import { presentNotification } from "../notifications/osNotification";

export function configureHostClaudeAccounts(): void {
  configureClaudeAccounts({
    runners: {
      label: (id) => getRunnerById(id)?.displayName ?? null,
      available: async () =>
        [...(await runnerAvailability())]
          .filter(([, entry]) => entry.available)
          .map(([id]) => id),
    },
    usageWarningPercent: () => loadAppSettings().usage_warning_percent,
    // Rides the agent notification path, so this Mac, phones and browsers each
    // get it under their own Needs you choice.
    notifyUsageWarning: ({ title, body, switchTo }) => {
      presentNotification(
        {
          agent_id: null,
          session_id: null,
          tool_use_id: null,
          kind: "usage",
          title,
          body,
          account_id: switchTo?.id ?? null,
          actions: switchAccountActions(switchTo?.label ?? null),
        },
        { showLocal: true },
      );
    },
  });
}
