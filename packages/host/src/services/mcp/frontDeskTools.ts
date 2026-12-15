/**
 * The front desk's one tool for follow requests. It only routes: which
 * teammate gets the request, and on whose authority, is decided in host code
 * (`slack/followHandoff.ts`). The front desk never gets the tools that follow,
 * unfollow or change a teammate.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { isFrontDeskId } from "../teammate/frontDeskId";
import { teammateThreadForAgent } from "./automationCaller";

function text(body: string, isError = false) {
  return { content: [{ type: "text" as const, text: body }], isError };
}

export function registerFrontDeskTools(
  server: McpServer,
  callerAgentId: string | null,
): void {
  server.tool(
    "route_follow_request",
    'Pass a follow request from Slack ("keep an eye on this", "watch this PR") to the teammate that should follow it. You never follow anything yourself. Argus picks the teammate already following related items, or the one named; when it can\'t tell, the person who asked picks one. "This thread" is the Slack thread you were tagged in; a link in their message is followed instead.',
    {
      handle: z
        .string()
        .optional()
        .describe(
          "The teammate's handle, without the @, only when the message names one.",
        ),
    },
    async ({ handle }) => {
      const thread = teammateThreadForAgent(callerAgentId);
      if (!thread || !isFrontDeskId(thread.teammateId)) {
        return text("route_follow_request is only for the front desk.", true);
      }
      try {
        const { routeFollowRequest } = await import("../slack/service");
        const outcome = await routeFollowRequest(thread.threadId, {
          handle: handle?.trim() || null,
          deskAgentId: callerAgentId,
        });
        const done = {
          handed_off: `Sent to @${outcome.kind === "handed_off" ? outcome.handle : ""}, which follows it and answers in the thread.`,
          picker:
            "The person who asked is picking a teammate in a message only they see.",
          no_teammate:
            "No teammate has a signal duty; the person who asked was told, with a link to New Teammate.",
        }[outcome.kind];

        return text(
          `${done} Nothing you write now is posted to Slack; end your turn.`,
        );
      } catch (e) {
        return text(typeof e === "string" ? e : String(e), true);
      }
    },
  );
}
