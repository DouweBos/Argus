import type { Teammate } from "./models";
import type { Automation } from "../automation/models";
import { findTeammate } from "./registry";

/** The id a conversation's synthetic automation goes by, in gate logs and claims. */
export function chatAutomationId(teammateId: string): string {
  return `teammate-chat:${teammateId}`;
}

/** The `run_id` a proposal raised in a conversation carries. */
export function threadRunId(threadId: string): string {
  return `thread:${threadId}`;
}

/** The teammate behind a chat automation id, or null for any other id. */
export function teammateIdOfChat(automationId: string): string | null {
  const prefix = chatAutomationId("");

  return automationId.startsWith(prefix)
    ? automationId.slice(prefix.length)
    : null;
}

/**
 * What a conversation is held to, in the shape every guard already reads:
 * the teammate's own guardrails and scope. Never persisted. Its autonomy is
 * left to `resolvePolicy`, so a per-project level can raise it in that repo.
 */
export function teammateChatAutomation(teammate: Teammate): Automation {
  return {
    id: chatAutomationId(teammate.id),
    name: teammate.name,
    description: teammate.tagline,
    enabled: true,
    trigger: { kind: "manual" },
    scope: { repo_roots: [...teammate.scope.repo_roots] },
    source_ids: [...teammate.source_ids],
    playbook: "",
    extra_instructions: "",
    autonomy: null,
    guardrails: { ...teammate.guardrails },
    model: teammate.model,
    runner: teammate.runner,
    claude_account_id: teammate.claude_account_id,
    template_id: null,
    teammate_id: teammate.id,
    report_slack_channel: null,
    seeded_playbook_hash: null,
    precheck_command: "",
    precheck_timeout_seconds: 60,
    continue_conversation: false,
    created_at: teammate.created_at,
    updated_at: teammate.updated_at,
    last_run_at: null,
    next_run_at: null,
  };
}

export function chatAutomationFor(teammateId: string): Automation | null {
  const teammate = findTeammate(teammateId);

  return teammate ? teammateChatAutomation(teammate) : null;
}
