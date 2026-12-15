/**
 * Mentions a feature: a message in a channel Argus's Slack bot is in that
 * names a followed pull request's feature terms. Pushed as messages arrive
 * rather than polled; searching the rest of Slack is the run's job, through a
 * Slack MCP server.
 */

import type { Automation, AutomationEvent } from "../../automation/models";
import { activeFollows } from "../../automation/followList";
import { FOLLOW_EVENT_ORIGIN } from "../types";
import { mentionsTerms } from "./pullRequest";

export interface MentionedMessage {
  teamId: string;
  channel: string;
  user: string;
  text: string;
  ts: string;
}

/** One event per automation whose followed PRs the message mentions. */
export function featureMentionEvents(
  message: MentionedMessage,
  automations: Automation[],
  now: number,
): { automationId: string; event: AutomationEvent }[] {
  const out: { automationId: string; event: AutomationEvent }[] = [];
  for (const automation of automations) {
    const { trigger } = automation;
    if (
      !automation.enabled ||
      trigger.kind !== "signal" ||
      !trigger.on.includes("feature_mentioned")
    ) {
      continue;
    }
    for (const follow of activeFollows(automation)) {
      const term = mentionsTerms(message.text, follow.feature_terms);
      if (!term) {
        continue;
      }
      out.push({
        automationId: automation.id,
        event: {
          origin: FOLLOW_EVENT_ORIGIN,
          kind: "feature_mentioned",
          summary: `feature_mentioned "${term}" (${follow.title})`,
          items: [
            {
              source_id: "slack",
              external_id: `${message.channel}/${message.ts}`,
              url: follow.url,
              title: follow.title,
              body: message.text,
              state: "open",
              assignee: null,
              labels: [],
              priority: null,
              updated_at: Math.floor(Number(message.ts) * 1000),
              kind: "task",
              repo_root: null,
            },
          ],
          payload: {
            kind: "feature_mentioned",
            follow_id: follow.id,
            term,
            comment: {
              author: `<@${message.user}>`,
              body: message.text,
              channel: message.channel,
            },
          },
          received_at: now,
        },
      });
      break;
    }
  }

  return out;
}
