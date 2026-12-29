/**
 * This computer's custom widgets: stored in `$ARGUS_HOME/widgets.json`,
 * refreshed on the host on their own clock, and pushed to every client on
 * each change. A shell command never runs before the user approved it.
 */

import type {
  CustomWidget,
  WidgetDefinition,
  WidgetSource,
} from "@argus/remote-protocol";
import crypto from "node:crypto";
import path from "node:path";
import { emitHostEvent } from "@argus/host/bus";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";
import { readEnvelope, writeJson } from "../automation/jsonFile";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { resolveText } from "./bindings";
import { renderWidget } from "./render";
import { fetchSource, SourceError, type SourceFailure } from "./sources";

export const WIDGETS_CHANGED = "widgets:changed";
const SCHEMA_VERSION = 1;
const TICK_MS = 60_000;
export const MAX_WIDGETS = 50;

export type RefreshTrigger = "manual" | "save" | "schedule";

let cache: CustomWidget[] | null = null;
const inflight = new Map<string, Promise<CustomWidget>>();
/** When each widget last tried, so a failing one waits its interval too. */
const lastAttempt = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | null = null;

function filePath(): string {
  return path.join(argusHomeDir(), "widgets.json");
}

function widgets(): CustomWidget[] {
  cache ??= readEnvelope<CustomWidget>(
    filePath(),
    "widgets.json",
    "widgets",
    SCHEMA_VERSION,
  );

  return cache;
}

function save(): void {
  writeJson(filePath(), { version: SCHEMA_VERSION, widgets: widgets() });
  emitHostEvent(WIDGETS_CHANGED, listWidgets());
}

/** Test seam. */
export function resetWidgets(): void {
  cache = null;
  inflight.clear();
  lastAttempt.clear();
  stopWidgetScheduler();
}

export function listWidgets(): CustomWidget[] {
  return widgets().map((w) => structuredClone(w));
}

export function getWidget(id: string): CustomWidget | null {
  const found = widgets().find((w) => w.id === id);

  return found ? structuredClone(found) : null;
}

export function requireWidget(id: string): CustomWidget {
  const found = getWidget(id);
  if (!found) {
    throw `Widget not found: ${id}`;
  }

  return found;
}

const MCP_LABELS: Record<string, string> = {
  figma: "Figma",
  github: "GitHub",
  linear: "Linear",
  notion: "Notion",
  posthog: "PostHog",
  sentry: "Sentry",
  slack: "Slack",
};

/** The source as a row names it: GitHub, Linear, Script… */
export function sourceLabel(source: WidgetSource): string {
  switch (source.kind) {
    case "command":
      if (/(^|[\s;&|(])gh\s/.test(source.command)) {
        return "GitHub";
      }
      if (/(^|[\s;&|(])glab\s/.test(source.command)) {
        return "GitLab";
      }

      return "Script";
    case "mcp": {
      const key = source.server.toLowerCase().replace(/[^a-z]/g, "");

      return (
        MCP_LABELS[key] ??
        source.server.charAt(0).toUpperCase() + source.server.slice(1)
      );
    }
    case "argus":
      return "Argus";
    case "none":
      return "Static";
  }
}

function commandOf(source: WidgetSource): string | null {
  return source.kind === "command"
    ? `${source.repo_root}\n${source.command}`
    : null;
}

/** The status a definition starts in, before a refresh says more. */
function restingStatus(widget: CustomWidget): CustomWidget["status"] {
  if (widget.source.kind === "command" && !widget.source.approved) {
    return "needs_approval";
  }

  return widget.view ? "ok" : "never";
}

function assertValid(def: WidgetDefinition): void {
  if (def.source.kind === "command" && !path.isAbsolute(def.source.repo_root)) {
    throw "A command runs in a project: set `repo_root` to the project's absolute path.";
  }
}

export interface SaveInput extends WidgetDefinition {
  prompt?: string | null;
  template_id?: string | null;
}

/** A new widget. A command source always starts unapproved. */
export function createWidget(input: SaveInput): CustomWidget {
  assertValid(input);
  if (widgets().length >= MAX_WIDGETS) {
    throw `This computer already has ${MAX_WIDGETS} widgets; delete one first.`;
  }
  const now = Date.now();
  const source: WidgetSource =
    input.source.kind === "command"
      ? { ...input.source, approved: false }
      : input.source;
  const widget: CustomWidget = {
    title: input.title,
    accent: input.accent,
    sizes: input.sizes,
    layout: input.layout,
    link: input.link,
    source,
    refresh_minutes: input.refresh_minutes,
    id: crypto.randomUUID(),
    prompt: input.prompt ?? null,
    template_id: input.template_id ?? null,
    source_label: sourceLabel(source),
    status: "never",
    error: null,
    refreshed_at: null,
    view: null,
    resolved_link: null,
    created_at: now,
    updated_at: now,
  };
  widget.status = restingStatus(widget);
  widgets().push(widget);
  save();

  return structuredClone(widget);
}

/**
 * Replace a widget's definition. A changed command or folder loses its
 * approval; the same one keeps it.
 */
export function updateWidget(
  id: string,
  patch: Partial<SaveInput>,
): CustomWidget {
  const widget = widgets().find((w) => w.id === id);
  if (!widget) {
    throw `Widget not found: ${id}`;
  }
  const before = commandOf(widget.source);
  const next = { ...widget, ...patch } as CustomWidget;
  assertValid(next);
  if (next.source.kind === "command") {
    const wasApproved =
      widget.source.kind === "command" && widget.source.approved;
    next.source = {
      ...next.source,
      approved: wasApproved && commandOf(next.source) === before,
    };
  }
  next.source_label = sourceLabel(next.source);
  next.updated_at = Date.now();
  if (next.status !== "refreshing") {
    next.status = restingStatus(next);
    if (next.status === "needs_approval") {
      next.error = null;
    }
  }
  Object.assign(widget, next);
  save();

  return structuredClone(widget);
}

/** Put a widget back exactly as it was, for Undo. */
export function restoreWidget(snapshot: CustomWidget): void {
  const index = widgets().findIndex((w) => w.id === snapshot.id);
  if (index >= 0) {
    widgets()[index] = structuredClone(snapshot);
  } else {
    widgets().push(structuredClone(snapshot));
  }
  save();
}

export function deleteWidget(id: string): CustomWidget {
  const index = widgets().findIndex((w) => w.id === id);
  if (index < 0) {
    throw `Widget not found: ${id}`;
  }
  const [removed] = widgets().splice(index, 1);
  lastAttempt.delete(id);
  save();

  return removed;
}

/** Deleted from a Widgets screen rather than by the Assistant. */
export function deleteWidgetFromApp(id: string): void {
  const removed = deleteWidget(id);
  telemetryCapture("widget_deleted", { source_kind: removed.source.kind });
}

/** The user said yes to the command in the chat. */
export function approveWidgetCommand(id: string): CustomWidget {
  const widget = widgets().find((w) => w.id === id);
  if (!widget) {
    throw `Widget not found: ${id}`;
  }
  if (widget.source.kind !== "command") {
    throw "This widget doesn't run a command, so there is nothing to approve.";
  }
  widget.source = { ...widget.source, approved: true };
  widget.status = restingStatus(widget);
  widget.updated_at = Date.now();
  save();
  telemetryCapture("widget_command_approved", {
    scheduled: widget.refresh_minutes !== null,
  });

  return structuredClone(widget);
}

function failureOf(e: unknown): { message: string; reason: SourceFailure } {
  if (e instanceof SourceError) {
    return { message: e.message, reason: e.reason };
  }

  return {
    message: typeof e === "string" ? e : (e as Error).message,
    reason: "not_json",
  };
}

async function runRefresh(
  id: string,
  trigger: RefreshTrigger,
): Promise<CustomWidget> {
  const widget = widgets().find((w) => w.id === id);
  if (!widget) {
    throw `Widget not found: ${id}`;
  }
  if (widget.source.kind === "command" && !widget.source.approved) {
    throw "Its command waits for your approval in the chat that built it.";
  }
  lastAttempt.set(id, Date.now());
  widget.status = "refreshing";
  emitHostEvent(WIDGETS_CHANGED, listWidgets());
  const source = structuredClone(widget.source);
  try {
    const data = await fetchSource(source);
    const now = Date.now();
    const view = renderWidget(widget.layout, data, now);
    const current = widgets().find((w) => w.id === id);
    if (current) {
      current.view = view;
      current.resolved_link = current.link
        ? resolveText(current.link, data as Record<string, unknown>, now) ||
          null
        : null;
      current.refreshed_at = now;
      current.status = "ok";
      current.error = null;
    }
  } catch (e) {
    const { message, reason } = failureOf(e);
    const current = widgets().find((w) => w.id === id);
    if (current) {
      current.status = "failed";
      current.error = message;
    }
    telemetryCapture("widget_refresh_failed", {
      source_kind: source.kind,
      reason,
      trigger,
    });
  }
  const current = widgets().find((w) => w.id === id);
  if (!current) {
    throw "The widget was deleted while it refreshed.";
  }
  save();

  return structuredClone(current);
}

/** Run the widget's source now; one run at a time per widget. */
export function refreshWidget(
  id: string,
  trigger: RefreshTrigger = "manual",
): Promise<CustomWidget> {
  const running = inflight.get(id);
  if (running) {
    return running;
  }
  const run = runRefresh(id, trigger).finally(() => inflight.delete(id));
  inflight.set(id, run);
  if (trigger === "manual") {
    run.then(
      (w) =>
        telemetryCapture("widget_refreshed_now", {
          source_kind: w.source.kind,
          success: w.status === "ok",
        }),
      () => undefined,
    );
  }

  return run;
}

function isDue(widget: CustomWidget, now: number): boolean {
  if (widget.refresh_minutes === null || inflight.has(widget.id)) {
    return false;
  }
  if (widget.source.kind === "command" && !widget.source.approved) {
    return false;
  }
  const last = lastAttempt.get(widget.id) ?? widget.refreshed_at ?? 0;

  return now - last >= widget.refresh_minutes * 60_000;
}

export function refreshDueWidgets(now = Date.now()): void {
  for (const widget of widgets()) {
    if (isDue(widget, now)) {
      refreshWidget(widget.id, "schedule").catch((e: unknown) =>
        warn(`[widgets] refresh of ${widget.id} failed: ${String(e)}`),
      );
    }
  }
}

/** Load at boot, settle what a restart interrupted, and start the clock. */
export function initWidgets(): void {
  let changed = false;
  for (const widget of widgets()) {
    if (widget.status === "refreshing") {
      widget.status = restingStatus(widget);
      changed = true;
    }
  }
  if (changed) {
    save();
  }
  stopWidgetScheduler();
  timer = setInterval(() => refreshDueWidgets(), TICK_MS);
  timer.unref?.();
  refreshDueWidgets();
}

export function stopWidgetScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
