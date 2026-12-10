/** The divider a chat gets where its runner, model or effort changed between turns. */

import type {
  ConversationMessage,
  ConversationSettingsChange,
} from "@argus/conversation/types";

export interface TurnSettings {
  model: string | null;
  effort: string | null;
}

/** What changed from one turn's settings to the next; null when nothing did. */
export function settingsChange(
  before: TurnSettings,
  after: TurnSettings,
): ConversationSettingsChange | null {
  const change: ConversationSettingsChange = {};
  if (before.model !== after.model) {
    change.model = { from: before.model, to: after.model };
  }
  if (before.effort !== after.effort) {
    change.effort = { from: before.effort, to: after.effort };
  }

  return change.model || change.effort ? change : null;
}

/** For a client that doesn't know `change`, and for the history file. */
export function changeSummary(change: ConversationSettingsChange): string {
  const named = (v: string | null) => v ?? "default";
  const parts: string[] = [];
  if (change.runner) {
    parts.push(`Switched to ${change.runner.to} from ${change.runner.from}`);
  }
  if (change.model && !change.runner) {
    parts.push(`Model ${named(change.model.to)}`);
  }
  if (change.effort && !change.runner) {
    parts.push(`Effort ${named(change.effort.to)}`);
  }

  return parts.join(" · ");
}

export function changeMessage(
  change: ConversationSettingsChange,
  now = Date.now(),
): ConversationMessage {
  return {
    id: crypto.randomUUID(),
    role: "system",
    textBlocks: [changeSummary(change)],
    toolCalls: [],
    timestamp: now,
    change,
  };
}
