/**
 * The assistant's tools for custom widgets: build them from a sentence, each
 * version with a preview card and Undo. A shell command waits for the user's
 * yes in the chat before it ever runs, and again whenever it changes.
 */

import { WidgetDefinition } from "@argus/remote-protocol";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { argusLink } from "../../lib/argusLink";
import { confirmationNeeded } from "../assistant/confirm";
import { changeResult } from "../assistant/undo";
import {
  assistantApproveWidgetCommand,
  assistantCreateWidget,
  assistantDeleteWidget,
  assistantUpdateWidget,
  refreshLabel,
} from "../assistant/widgets";
import { listWidgets, refreshWidget, requireWidget } from "../widgets/manager";
import { runCommand } from "../widgets/sources";
import { TEMPLATE_SPECS } from "../widgets/templates";
import { attempt, json } from "./assistantToolKit";

const widgetId = z.string().describe("The widget's id, from list_widgets.");
const confirmation = z
  .string()
  .optional()
  .describe(
    "Leave out at first. The first call tells you what to ask the user and gives the code to pass once they say yes.",
  );

const APPROVAL_NEXT =
  "Its command doesn't run until the user approves it: call approve_widget_command now.";

/** How to write a layout, for the tools that take one. */
const LAYOUT_HELP =
  "Layout primitives: stack (axis, spacing, children), text (text, style title|body|caption|mono), metric (value, unit, delta, label, tone), list (items, row {title, caption, badge, tone, link}, limit, empty), progress (value, total, shape bar|ring), sparkline (items, field), badge (text, tone), countdown (to: ISO date, label), spacer. `sizes` on a node shows it only at those sizes. Strings bind to the source's JSON with {{ path }}: {{ prs | count }}, {{ runs[0].conclusion }}, {{ item.title }} inside a list row; filters: count, first, last, sum:field, where:field=value, map:field, join, round, fixed:N, percent, money, upper, lower, default:x, ago, days, date. Tones: ok, warn, fail, neutral, or a status word like SUCCESS or FAILURE.";

function overview() {
  return listWidgets().map((w) => ({
    widget_id: w.id,
    title: w.title,
    source: w.source_label,
    status: w.status,
    error: w.error,
    refresh: refreshLabel(w.refresh_minutes),
    refreshed_at: w.refreshed_at,
    link: argusLink.widget(w.id),
  }));
}

function nextStep(status: string, error: string | null) {
  if (status === "needs_approval") {
    return { next: APPROVAL_NEXT };
  }
  if (status === "failed") {
    return {
      error,
      next: "The refresh failed; fix the source or layout with update_widget.",
    };
  }

  return {};
}

export function registerAssistantWidgetTools(server: McpServer): void {
  server.tool(
    "list_widgets",
    "This computer's custom Home Screen widgets: title, data source, status, last error and refresh.",
    {},
    () => attempt(() => json(overview())),
  );

  server.tool(
    "get_widget",
    "One widget in full: its layout, data source, refresh, what the user asked for and its last values.",
    { widget_id: widgetId },
    ({ widget_id }) => attempt(() => json(requireWidget(widget_id))),
  );

  server.tool(
    "list_widget_templates",
    `The Widgets screen's templates, each with a layout and suggested source to start from. ${LAYOUT_HELP}`,
    {},
    () =>
      attempt(() =>
        json(
          TEMPLATE_SPECS.map((t) => ({
            template_id: t.id,
            title: t.title,
            description: t.description,
            accent: t.accent,
            sizes: t.sizes,
            layout: t.layout,
            source: t.source,
            sample_data: t.fixture(Date.now()),
          })),
        ),
      ),
  );

  server.tool(
    "try_widget_command",
    "Run a shell command in a project the way a widget would (30 s limit, must print JSON) and see its output, to design the layout's bindings. Needs the user's yes first: call without `confirmation`, ask, then call again.",
    {
      command: z.string(),
      repo_root: z.string().describe("The project's absolute path."),
      confirmation,
    },
    ({ command, repo_root, confirmation: token }) =>
      attempt(async () => {
        const ask = confirmationNeeded(
          "try_widget_command",
          { command, repo_root },
          token,
          `Run \`${command}\` in ${repo_root} once to see its output?`,
        );
        if (ask) {
          return ask;
        }
        const data = await runCommand(command, repo_root);

        return json(data).slice(0, 8000);
      }),
  );

  server.tool(
    "create_widget",
    `Create a custom widget. Source: { kind: "command", command, repo_root, approved: false } (runs in that project and prints JSON), { kind: "mcp", server, tool, arguments, repo_root } (a server the user's agents already load), { kind: "argus", dataset: agents|sessions|usage|automations }, or { kind: "none", data } for fixed values. refresh_minutes: 15 by default, at least 5, null for only when asked. ${LAYOUT_HELP} The user sees a preview card with Undo; a command waits for approve_widget_command.`,
    {
      input: WidgetDefinition,
      prompt: z.string().describe("What the user asked for, in their words."),
      template_id: z.string().optional(),
    },
    ({ input, prompt, template_id }) =>
      attempt(async () => {
        const { widget, change } = await assistantCreateWidget({
          ...input,
          prompt,
          template_id: template_id ?? null,
        });

        return changeResult(change, {
          widget_id: widget.id,
          status: widget.status,
          link: argusLink.widget(widget.id),
          ...nextStep(widget.status, widget.error),
        });
      }),
  );

  server.tool(
    "update_widget",
    `Change a widget: title, accent, sizes, layout, link, source or refresh_minutes. Only the keys you pass change. A changed command needs the user's approval again. ${LAYOUT_HELP} The user sees a preview card with Undo.`,
    { widget_id: widgetId, patch: WidgetDefinition.partial() },
    ({ widget_id, patch }) =>
      attempt(async () => {
        const { widget, change } = await assistantUpdateWidget(
          widget_id,
          patch,
        );

        return changeResult(change, {
          status: widget.status,
          ...nextStep(widget.status, widget.error),
        });
      }),
  );

  server.tool(
    "approve_widget_command",
    "Ask the user to approve a widget's exact shell command, so the host may run it on its own. Call without `confirmation`, ask in one line quoting the command, then call again once they say yes. The user sees it with Undo.",
    { widget_id: widgetId, confirmation },
    ({ widget_id, confirmation: token }) =>
      attempt(async () => {
        const widget = requireWidget(widget_id);
        if (widget.source.kind !== "command") {
          throw "This widget doesn't run a command.";
        }
        if (widget.source.approved) {
          return "Already approved.";
        }
        const ask = confirmationNeeded(
          "approve_widget_command",
          {
            widget_id,
            command: widget.source.command,
            repo_root: widget.source.repo_root,
          },
          token,
          `Run \`${widget.source.command}\` in ${widget.source.repo_root} ${refreshLabel(widget.refresh_minutes).toLowerCase()} for the "${widget.title}" widget?`,
        );
        if (ask) {
          return ask;
        }
        const approved = await assistantApproveWidgetCommand(widget_id);

        return changeResult(approved.change, {
          status: approved.widget.status,
          ...nextStep(approved.widget.status, approved.widget.error),
        });
      }),
  );

  server.tool(
    "refresh_widget",
    "Run a widget's source now and say how it went, with its error when it failed.",
    { widget_id: widgetId },
    ({ widget_id }) =>
      attempt(async () => {
        const widget = await refreshWidget(widget_id, "manual");

        return json({
          status: widget.status,
          error: widget.error,
          view: widget.view,
        });
      }),
  );

  server.tool(
    "delete_widget",
    "Delete a widget; it disappears from the Home Screen too. Needs the user's yes first: call without `confirmation`, ask, then call again. Undo restores it.",
    { widget_id: widgetId, confirmation },
    ({ widget_id, confirmation: token }) =>
      attempt(() => {
        const title = requireWidget(widget_id).title;
        const ask = confirmationNeeded(
          "delete_widget",
          { widget_id },
          token,
          `Delete the widget "${title}"?`,
        );

        return ask ?? changeResult(assistantDeleteWidget(widget_id));
      }),
  );
}
