/**
 * Linear and Figma for agents, through Argus's own sign-in — so an agent never
 * depends on a separately configured MCP server staying signed in. Each set is
 * only advertised while its service is connected.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { argusLink } from "../../lib/argusLink";
import { appState } from "../../state";
import {
  compareToDesign,
  describeMatch,
  outlineMatch,
} from "../design/compare";
import { exportDesignAssets, saveComparison } from "../design/files";
import { issueFramesText } from "../integrations/figma/issueFrames";
import { withNodeId } from "../integrations/figma/refs";
import { containerText, figmaFailure } from "../integrations/figma/resolve";
import { figmaApi, figmaFrameOrListing } from "../integrations/figma/service";
import {
  commentOnLinearIssue,
  linearApi,
  linearIssueContext,
  listLinearIssues,
} from "../integrations/service";
import { simulatorPool } from "../simulator/pool";
import { devicePng } from "../simulator/screenshot";
import { capture } from "../telemetry/telemetry";

function text(value: string, isError = false) {
  return { content: [{ type: "text" as const, text: value }], isError };
}

function failure(err: unknown) {
  return text(err instanceof Error ? err.message : String(err), true);
}

export function registerIntegrationTools(
  server: McpServer,
  callerAgentId: string | null,
): void {
  if (linearApi()) {
    registerLinearTools(server);
  }
  if (figmaApi()) {
    registerFigmaTools(server);
    if (!deviceControlOffFor(callerAgentId)) {
      registerDesignLoopTools(server, callerAgentId);
    }
  }
}

/** Its spawner ran it without devices, so there's nothing to compare against. */
function deviceControlOffFor(callerAgentId: string | null): boolean {
  const agent = callerAgentId ? appState.agents.get(callerAgentId) : undefined;

  return Boolean(agent?.profile?.disabledTools?.includes("device-control"));
}

/** The calling agent's worktree and the simulator it holds, if any. */
function agentContext(callerAgentId: string | null): {
  udid: string | null;
  worktree: string | null;
} {
  const agent = callerAgentId ? appState.agents.get(callerAgentId) : undefined;
  const session = agent ? appState.sessions.get(agent.sessionId) : undefined;

  return {
    udid: callerAgentId ? simulatorPool.getReservedUdid(callerAgentId) : null,
    worktree: session?.path ?? null,
  };
}

function registerDesignLoopTools(
  server: McpServer,
  callerAgentId: string | null,
): void {
  server.tool(
    "design_compare",
    "Compare the running app to a Figma frame: screenshots the device, renders the frame at the device's pixel size, and returns the share of differing pixels plus the design, the screenshot and a heatmap (differences in red). The frame can be a whole screen or a single component (a card, a row, a button): a component is rendered at the device's pixel ratio, found on the screen first, and only that rectangle is compared; the reply says where it matched and how confidently. Use it after each visible UI change and fix what isn't real data or the status bar. Uses your reserved iOS simulator unless you name a device.",
    {
      url: z.string().describe("The Figma frame link (with ?node-id=)."),
      platform: z
        .enum(["ios", "android"])
        .optional()
        .describe("Only needed with `device`."),
      device: z
        .string()
        .optional()
        .describe(
          "Simulator UDID or emulator serial; defaults to your reserved simulator.",
        ),
    },
    async ({ url, platform, device }) => {
      try {
        const { udid, worktree } = agentContext(callerAgentId);
        const key = device ?? udid;
        if (!key) {
          return text(
            "No device to compare: you have no reserved simulator. Boot one first, or pass `device`.",
            true,
          );
        }
        const png = await devicePng(device ? (platform ?? "ios") : "ios", key);
        if (!png) {
          return text(
            `Couldn't take a screenshot of ${key}. Is it booted?`,
            true,
          );
        }
        const result = await compareToDesign(url, png, "agent");
        const saved = worktree
          ? await saveComparison(worktree, url, result).catch(() => null)
          : null;
        const percent = (result.differingFraction * 100).toFixed(1);
        const match = result.match;
        const image = (data: string) => ({
          type: "image" as const,
          data,
          mimeType: "image/png",
        });
        if (match && !match.found) {
          return {
            content: [
              {
                type: "text" as const,
                text: `The component isn't on screen (the closest spot is ${describeMatch(match)}), so there's no meaningful diff. Scroll it into view or navigate to it, then compare again. Images: the design, then your whole screen.`,
              },
              image(result.design),
              image(outlineMatch(png, match)),
            ],
          };
        }

        return {
          content: [
            {
              type: "text" as const,
              text: [
                `${percent}% of pixels differ (${result.width}×${result.height}px compared${match?.component ? `, matched ${describeMatch(match)}` : ""}).`,
                match?.component
                  ? "Images: the design, your screen at the match, the heatmap, then your whole screen with the match outlined."
                  : "Images: the design, your screen, then the heatmap.",
                saved ? `Saved to ${saved}.` : "",
              ]
                .filter(Boolean)
                .join(" "),
            },
            image(result.design),
            image(result.screenshot),
            image(result.diff),
            ...(match?.component ? [image(outlineMatch(png, match))] : []),
          ],
        };
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.tool(
    "figma_export_assets",
    "Export a Figma frame's icons and small images (vectors and component instances up to 64pt) into your worktree under .argus/design/assets, so you can use the real artwork instead of redrawing it.",
    {
      url: z.string().describe("The Figma frame link."),
      format: z.enum(["svg", "png"]).optional().describe("Default svg."),
    },
    async ({ url, format }) => {
      try {
        const { worktree } = agentContext(callerAgentId);
        if (!worktree) {
          return text("Only agents in a session can export assets.", true);
        }
        const paths = await exportDesignAssets(worktree, url, format ?? "svg");

        return text(
          paths.length > 0
            ? `Exported ${paths.length} assets:\n${paths.join("\n")}`
            : "No icons or small images found in that frame.",
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}

function registerFigmaTools(server: McpServer): void {
  server.tool(
    "figma_get_frame",
    "Get a Figma frame to build or check UI against: the rendered image, its layer tree trimmed to layout, sizes, colors and text, and open designer comments on it. A link to a page or section returns the frames in it (id, name, size, section) instead; call again with one as `node_id`. Compare a simulator screenshot to the image before calling UI work done.",
    {
      url: z
        .string()
        .describe(
          "A figma.com design link, ideally with ?node-id= for one frame.",
        ),
      node_id: z
        .string()
        .optional()
        .describe(
          "A node in the same file (12:34 or 12-34), overriding the link's node-id. Use it to pick a frame from a page listing.",
        ),
    },
    async ({ url, node_id }) => {
      try {
        const design = await figmaFrameOrListing(
          node_id ? withNodeId(url, node_id) : url,
        );
        if ("kind" in design) {
          capture("figma_frame_fetched", {
            outcome: design.type === "CANVAS" ? "page" : "section",
          });

          return text(containerText(design));
        }
        capture("figma_frame_fetched", { outcome: "frame" });
        const notes = design.comments.map((c) => `- ${c.author}: ${c.body}`);

        return {
          content: [
            {
              type: "text" as const,
              text: [
                `# ${design.frame.name} (${design.frame.width}×${design.frame.height} pt)`,
                ...(notes.length > 0
                  ? ["", "## Designer comments", ...notes]
                  : []),
                "",
                "## Layers",
                JSON.stringify(design.node, null, 1),
              ].join("\n"),
            },
            {
              type: "image" as const,
              data: design.frame.image,
              mimeType: "image/png",
            },
          ],
        };
      } catch (err) {
        capture("figma_frame_fetched", {
          outcome: figmaFailure(
            err instanceof Error ? err.message : String(err),
          ),
        });

        return failure(err);
      }
    },
  );
}

function registerLinearTools(server: McpServer): void {
  server.tool(
    "linear_get_issue",
    "Read a Linear issue in full: description, state, labels, comments, and the screenshots attached to it. Lists the Figma frames the issue links to (name, file key, node id, link); fetch each with `figma_get_frame`. Accepts an identifier (ENG-123) or an issue URL.",
    {
      ref: z
        .string()
        .describe("Issue identifier like ENG-123, or its linear.app URL."),
    },
    async ({ ref }) => {
      try {
        const result = await linearIssueContext(ref);
        if (!result) {
          return text(`No Linear issue found for "${ref}".`, true);
        }
        const frames = issueFramesText(result.designUrls);

        return {
          content: [
            {
              type: "text" as const,
              text: `${result.context}\n\nLink it in chat as [${result.issue.identifier}](${argusLink.issue(result.issue.identifier)}).`,
            },
            ...(frames ? [{ type: "text" as const, text: frames }] : []),
            ...result.images.map((image) => ({
              type: "image" as const,
              data: image.data,
              mimeType: image.media_type,
            })),
          ],
        };
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.tool(
    "linear_search_issues",
    "Search Linear issues. Without a query, lists the open issues assigned to the connected user, most recently updated first.",
    {
      query: z
        .string()
        .optional()
        .describe("Free-text search. Omit for your assigned issues."),
      limit: z.number().int().min(1).max(50).optional().describe("Default 20."),
    },
    async ({ query, limit }) => {
      try {
        const issues = await listLinearIssues(query ?? null, limit ?? 20);
        const rows = issues.map((i) => ({
          identifier: i.identifier,
          title: i.title,
          state: i.state.name,
          priority: i.priority,
          assignee: i.assignee,
          labels: i.labels,
          url: i.url,
          link: argusLink.issue(i.identifier),
        }));

        return text(
          rows.length > 0 ? JSON.stringify(rows, null, 2) : "No issues found.",
        );
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.tool(
    "linear_comment",
    "Post a comment on a Linear issue as the connected user. Markdown is supported. Use it for progress or questions the issue's people need to see — not for routine chatter.",
    {
      ref: z
        .string()
        .describe("Issue identifier like ENG-123, or its linear.app URL."),
      body: z.string().min(1).describe("Comment body in Markdown."),
    },
    async ({ ref, body }) => {
      try {
        const issue = await commentOnLinearIssue(ref, body);

        return text(`Commented on ${issue.identifier}.`);
      } catch (err) {
        return failure(err);
      }
    },
  );
}
