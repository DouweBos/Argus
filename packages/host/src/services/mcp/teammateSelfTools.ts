/**
 * A teammate's tools for changing itself, in its own conversations only:
 * follow and unfollow, add or edit its own duties, rewrite its soul. Whether
 * a change applies or waits for the owner is decided in code from who wrote
 * the turn (`teammate/selfChange.ts`), never by the prompt.
 */

import { AutomationTrigger } from "@argus/remote-protocol";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { appState } from "../../state";
import { CATCH_UP_OFFER, catchUpWithLine } from "../assistant/catchUp";
import { changeResult } from "../assistant/undo";
import { followsOf } from "../automation/followList";
import { dutiesOf } from "../teammate/manager";
import {
  acceptPendingChange,
  applyAddDuty,
  applyFollow,
  applySoul,
  applyUnfollow,
  applyUpdateDuty,
  type SelfChangeOutcome,
  selfChange,
} from "../teammate/selfChange";
import { isOwnerTurn } from "../teammate/threadSessions";
import { threadRecord } from "../teammate/threads";
import { teammateThreadForAgent } from "./automationCaller";

const DAY_MS = 24 * 60 * 60_000;

function text(body: string, isError = false) {
  return { content: [{ type: "text" as const, text: body }], isError };
}

async function attempt(body: () => Promise<string>) {
  try {
    return text(await body());
  } catch (e) {
    return text(typeof e === "string" ? e : String(e), true);
  }
}

function outcomeText(
  outcome: SelfChangeOutcome,
  extra: Record<string, unknown> = {},
): string {
  return outcome.applied
    ? changeResult(outcome.change, extra)
    : JSON.stringify({
        applied: false,
        pending_id: outcome.pendingId,
        message: outcome.message,
      });
}

const ASKED_BY: Record<string, string> = {
  slack: "Someone in Slack",
  linear: "Someone on Linear",
  handoff: "Another teammate",
  direct: "Someone other than your owner",
};

const dutyId = z
  .string()
  .optional()
  .describe("Which of your duties. Leave out when you have one signal duty.");

export function registerTeammateSelfTools(
  server: McpServer,
  callerAgentId: string | null,
): void {
  const caller = () => {
    const thread = teammateThreadForAgent(callerAgentId);
    if (!thread) {
      throw "Only a teammate's own conversation can change the teammate.";
    }
    const sessionId = callerAgentId
      ? appState.agents.get(callerAgentId)?.sessionId
      : null;
    const surface = threadRecord(thread.threadId)?.surface ?? "direct";

    return {
      teammateId: thread.teammateId,
      ownerTurn: isOwnerTurn(sessionId),
      askedBy: ASKED_BY[surface] ?? ASKED_BY.direct!,
    };
  };

  server.tool(
    "list_following",
    "What each of your signal duties follows: Slack threads and channels, pull requests, Linear issues and projects, with their reason, feature terms and end date.",
    {},
    () =>
      attempt(async () => {
        const { teammateId } = caller();

        return JSON.stringify(
          dutiesOf(teammateId)
            .filter((d) => d.trigger.kind === "signal")
            .map((d) => ({
              duty_id: d.id,
              duty: d.name,
              following: followsOf(d).map((f) => ({
                follow_id: f.id,
                kind: f.kind,
                title: f.title,
                url: f.url,
                reason: f.reason,
                feature_terms: f.feature_terms,
                via: f.via,
                ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null,
                ended: f.ended_at !== null,
                unreachable: f.unreachable,
              })),
            })),
          null,
          2,
        );
      }),
  );

  server.tool(
    "follow",
    "Follow a Slack thread or channel, a GitHub pull request, or a Linear issue or project on one of your signal duties, so it fires on what happens there. For a pull request, pass the feature terms people would use for it in Slack (user-facing names, screens, areas); its linked Linear issues and their projects are followed too. Only your owner's own message can make this change; anyone else's request goes to your owner to accept. Following something again updates its reason and end.",
    {
      url: z.string().describe("The link to follow."),
      reason: z
        .string()
        .describe('One line on why, e.g. "feedback on the new checkout flow".'),
      duty_id: dutyId,
      days: z
        .number()
        .int()
        .min(1)
        .max(365)
        .nullable()
        .optional()
        .describe("How long to follow it; 14 when left out, null for no end."),
      feature_terms: z.array(z.string()).max(8).optional(),
    },
    ({ url, reason, duty_id, days, feature_terms }) =>
      attempt(async () => {
        const who = caller();
        const endsAt =
          days === null ? null : Date.now() + (days ?? 14) * DAY_MS;

        return outcomeText(
          await selfChange({
            ...who,
            action: "follow",
            what: `follow ${url} (${reason})`,
            apply: () =>
              applyFollow(who.teammateId, {
                url,
                reason,
                dutyId: duty_id,
                endsAt,
                terms: feature_terms,
              }),
          }),
          { next: CATCH_UP_OFFER },
        );
      }),
  );

  server.tool(
    "catch_up",
    "Look back at what already happened on items you just followed: one run of that duty, handed everything up to now on them. It stays inside Argus like every followed run. Pass the change_id your follow returned; for an older follow, its follow_id from list_following. Only your owner's own message can start it; anyone else's request goes to your owner to accept.",
    {
      change_id: z.string().optional(),
      follow_id: z.string().optional(),
      duty_id: dutyId,
    },
    ({ change_id, follow_id, duty_id }) =>
      attempt(async () => {
        const who = caller();
        // An older follow, named by id: the duty given, or whichever follows it.
        const automationId =
          change_id || !follow_id
            ? null
            : (duty_id ??
              dutiesOf(who.teammateId).find((d) =>
                followsOf(d).some((f) => f.id === follow_id),
              )?.id ??
              null);

        return outcomeText(
          await selfChange({
            ...who,
            action: "catch_up",
            what: "catch up on what already happened on items you follow",
            apply: async () => {
              const done = await catchUpWithLine(
                {
                  changeId: change_id,
                  automationId,
                  followIds: follow_id ? [follow_id] : null,
                },
                "teammate",
                who.teammateId,
              );

              return { change: done.change, line: done.line };
            },
          }),
        );
      }),
  );

  server.tool(
    "unfollow",
    "Stop following something on one of your duties, by its follow_id from list_following; what was derived from it goes too. Only your owner's own message can make this change.",
    { follow_id: z.string(), duty_id: dutyId },
    ({ follow_id, duty_id }) =>
      attempt(async () => {
        const who = caller();

        return outcomeText(
          await selfChange({
            ...who,
            action: "unfollow",
            what: "stop following an item",
            apply: () =>
              applyUnfollow(who.teammateId, {
                followId: follow_id,
                dutyId: duty_id,
              }),
          }),
        );
      }),
  );

  server.tool(
    "add_own_duty",
    "Give yourself a new duty: a name, a trigger, a playbook and optional extra instructions. It runs in your projects at your autonomy, and is paused while you are. Only your owner's own message can make this change.",
    {
      name: z.string(),
      description: z.string().optional(),
      trigger: AutomationTrigger,
      playbook: z.string(),
      extra_instructions: z.string().optional(),
    },
    (input) =>
      attempt(async () => {
        const who = caller();

        return outcomeText(
          await selfChange({
            ...who,
            action: "add_duty",
            what: `add the duty "${input.name}"`,
            apply: () => applyAddDuty(who.teammateId, input),
          }),
        );
      }),
  );

  server.tool(
    "update_own_duty",
    "Change one of your own duties: its name, playbook, trigger or extra instructions. Only the fields you pass change. Its autonomy, projects, guardrails, account, model and switch aren't yours to change. Only your owner's own message can make this change.",
    {
      duty_id: z.string(),
      name: z.string().optional(),
      playbook: z.string().optional(),
      trigger: AutomationTrigger.optional(),
      extra_instructions: z.string().optional(),
    },
    ({ duty_id, ...patch }) =>
      attempt(async () => {
        const who = caller();

        return outcomeText(
          await selfChange({
            ...who,
            action: "update_duty",
            what: `change your duty's ${Object.keys(patch).join(", ").replace("_", " ")}`,
            apply: () => applyUpdateDuty(who.teammateId, duty_id, patch),
          }),
        );
      }),
  );

  server.tool(
    "rewrite_soul",
    "Replace your soul, your standing instructions, with a new one in full. Only your owner's own message can make this change.",
    { soul: z.string() },
    ({ soul }) =>
      attempt(async () => {
        const who = caller();

        return outcomeText(
          await selfChange({
            ...who,
            action: "soul",
            what: "rewrite your soul",
            apply: () => applySoul(who.teammateId, soul),
          }),
        );
      }),
  );

  server.tool(
    "apply_pending_change",
    "Apply a change someone else asked for, once your owner said yes in their own message. Pass the pending_id Argus gave you.",
    { pending_id: z.string() },
    ({ pending_id }) =>
      attempt(async () => {
        const who = caller();
        const done = await acceptPendingChange(
          who.teammateId,
          pending_id,
          who.ownerTurn,
        );

        return changeResult(done.change);
      }),
  );
}
