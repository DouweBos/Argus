/**
 * Widgets changed on the assistant's behalf, each recorded with its preview
 * so the change card shows the widget and can undo the change.
 */

import type {
  AssistantChange,
  AssistantChangeDelta,
  CustomWidget,
  WidgetPreview,
} from "@argus/remote-protocol";
import path from "node:path";
import {
  approveWidgetCommand,
  createWidget,
  deleteWidget,
  refreshWidget,
  requireWidget,
  restoreWidget,
  type SaveInput,
  updateWidget,
} from "../widgets/manager";
import { recordChange } from "./undo";

export function widgetPreview(widget: CustomWidget): WidgetPreview {
  return {
    widget_id: widget.id,
    title: widget.title,
    accent: widget.accent,
    sizes: widget.sizes,
    view: widget.view,
    status: widget.status,
    pending_command:
      widget.source.kind === "command" && !widget.source.approved
        ? widget.source.command
        : null,
  };
}

export function refreshLabel(minutes: number | null): string {
  if (minutes === null) {
    return "When asked";
  }

  return minutes % 60 === 0
    ? `Every ${minutes / 60} h`
    : `Every ${minutes} min`;
}

function sizesLabel(widget: CustomWidget): string {
  return widget.sizes
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(", ");
}

function sourceDetail(widget: CustomWidget): string {
  const source = widget.source;
  switch (source.kind) {
    case "command":
      return `${source.command} (in ${path.basename(source.repo_root)})`;
    case "mcp":
      return `${source.server} · ${source.tool}`;
    case "argus":
      return `Argus ${source.dataset}`;
    case "none":
      return "Fixed values";
  }
}

function summaryDeltas(widget: CustomWidget): AssistantChangeDelta[] {
  return [
    { key: "source", after: sourceDetail(widget) },
    { key: "refresh", after: refreshLabel(widget.refresh_minutes) },
    { key: "sizes", after: sizesLabel(widget) },
  ];
}

const DIFF_KEYS = [
  "title",
  "accent",
  "sizes",
  "layout",
  "link",
  "source",
  "refresh_minutes",
] as const;

function diffDeltas(
  before: CustomWidget,
  after: CustomWidget,
): AssistantChangeDelta[] {
  return DIFF_KEYS.filter(
    (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
  ).map((key) => {
    switch (key) {
      case "layout":
        return { key: "layout", after: "Rewritten" };
      case "source":
        return {
          key: "source",
          before: sourceDetail(before),
          after: sourceDetail(after),
        };
      case "refresh_minutes":
        return {
          key: "refresh",
          before: refreshLabel(before.refresh_minutes),
          after: refreshLabel(after.refresh_minutes),
        };
      case "sizes":
        return {
          key: "sizes",
          before: sizesLabel(before),
          after: sizesLabel(after),
        };
      default:
        return { key, before: before[key], after: after[key] };
    }
  });
}

/** Refresh right away when it may run, so the card shows real values. */
async function settle(widget: CustomWidget): Promise<CustomWidget> {
  if (widget.source.kind === "command" && !widget.source.approved) {
    return widget;
  }
  try {
    return await refreshWidget(widget.id, "save");
  } catch {
    return requireWidget(widget.id);
  }
}

function record(
  action: AssistantChange["action"],
  widget: CustomWidget,
  deltas: AssistantChangeDelta[],
  revert?: () => void,
): AssistantChange {
  return recordChange(
    {
      kind: "widget",
      action,
      scope: null,
      repo_root: null,
      subject: widget.title,
      deltas,
      widget: widgetPreview(widget),
    },
    revert,
  );
}

export async function assistantCreateWidget(
  input: SaveInput,
): Promise<{ widget: CustomWidget; change: AssistantChange }> {
  const widget = await settle(createWidget(input));
  const change = record("create", widget, summaryDeltas(widget), () => {
    deleteWidget(widget.id);
  });

  return { widget, change };
}

export async function assistantUpdateWidget(
  id: string,
  patch: Partial<SaveInput>,
): Promise<{ widget: CustomWidget; change: AssistantChange }> {
  const before = requireWidget(id);
  const widget = await settle(updateWidget(id, patch));
  const change = record("update", widget, diffDeltas(before, widget), () =>
    restoreWidget(before),
  );

  return { widget, change };
}

export async function assistantApproveWidgetCommand(
  id: string,
): Promise<{ widget: CustomWidget; change: AssistantChange }> {
  const before = requireWidget(id);
  const widget = await settle(approveWidgetCommand(id));
  const change = record(
    "approve",
    widget,
    [{ key: "command", after: sourceDetail(widget) }],
    () =>
      restoreWidget({
        ...requireWidget(id),
        source: before.source,
        status: "needs_approval",
        error: null,
      }),
  );

  return { widget, change };
}

export function assistantDeleteWidget(id: string): AssistantChange {
  const removed = deleteWidget(id);

  return record("delete", removed, [], () => restoreWidget(removed));
}
