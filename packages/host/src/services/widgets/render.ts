/**
 * A widget's layout filled in from its data: the view the phones store and
 * draw. Only bound values leave the host, never the data itself.
 */

import type {
  WidgetNode,
  WidgetRow,
  WidgetTone,
  WidgetView,
} from "@argus/remote-protocol";
import {
  asDate,
  asNumber,
  display,
  resolveText,
  resolveValue,
  type Scope,
} from "./bindings";

/** Rows kept per list, past what the large size shows. */
const MAX_ROWS = 12;
const MAX_POINTS = 60;

const TONE_WORDS: Record<WidgetTone, string[]> = {
  ok: [
    "ok",
    "success",
    "succeeded",
    "pass",
    "passed",
    "passing",
    "approved",
    "done",
    "completed",
    "green",
    "merged",
    "healthy",
  ],
  fail: [
    "fail",
    "failure",
    "failed",
    "failing",
    "error",
    "errored",
    "red",
    "changes_requested",
    "cancelled",
    "timed_out",
    "blocked",
    "down",
  ],
  warn: [
    "warn",
    "warning",
    "pending",
    "queued",
    "in_progress",
    "running",
    "waiting",
    "review_required",
    "yellow",
    "at_risk",
    "degraded",
    "action_required",
  ],
  neutral: ["neutral", "skipped", "none", "draft"],
};

/** A tone from a tone name or a status word a tool printed. */
export function toneOf(value: unknown): WidgetTone | null {
  const word = display(value)
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!word) {
    return null;
  }
  for (const [tone, words] of Object.entries(TONE_WORDS)) {
    if (words.includes(word)) {
      return tone as WidgetTone;
    }
  }

  return "neutral";
}

function text(template: string | undefined, scope: Scope, now: number) {
  return template === undefined ? null : resolveText(template, scope, now);
}

function emptyView(node: WidgetNode): WidgetView {
  return {
    type: node.type,
    sizes: node.sizes ?? null,
    axis: null,
    spacing: null,
    children: null,
    text: null,
    style: null,
    max_lines: null,
    value: null,
    unit: null,
    delta: null,
    label: null,
    tone: null,
    rows: null,
    limit: null,
    empty: null,
    shape: null,
    fraction: null,
    points: null,
    date: null,
  };
}

function rows(node: WidgetNode, scope: Scope, now: number): WidgetRow[] {
  const items = node.items ? resolveValue(node.items, scope, now) : [];
  if (!Array.isArray(items) || !node.row) {
    return [];
  }
  const spec = node.row;

  return items.slice(0, MAX_ROWS).map((item, i) => {
    const rowScope = { ...scope, item, index: i + 1 };
    const tone = spec.tone
      ? toneOf(resolveValue(spec.tone, rowScope, now))
      : null;

    return {
      title: resolveText(spec.title, rowScope, now),
      caption: text(spec.caption, rowScope, now) || null,
      badge: text(spec.badge, rowScope, now) || null,
      tone,
      link: text(spec.link, rowScope, now) || null,
    };
  });
}

function points(node: WidgetNode, scope: Scope, now: number): number[] {
  const items = node.items ? resolveValue(node.items, scope, now) : [];
  if (!Array.isArray(items)) {
    return [];
  }

  return items
    .map((item) =>
      asNumber(
        node.field ? resolveValue(`{{ item.${node.field} }}`, { item }) : item,
      ),
    )
    .filter((n): n is number => n !== null)
    .slice(-MAX_POINTS);
}

export function renderNode(
  node: WidgetNode,
  scope: Scope,
  now = Date.now(),
): WidgetView {
  const view = emptyView(node);
  const label = text(node.label, scope, now);
  switch (node.type) {
    case "stack":
      return {
        ...view,
        axis: node.axis ?? "vertical",
        spacing: node.spacing ?? null,
        children: (node.children ?? []).map((c) => renderNode(c, scope, now)),
      };
    case "text":
      return {
        ...view,
        text: text(node.text, scope, now) ?? "",
        style: node.style ?? "body",
        max_lines: node.max_lines ?? null,
        tone: node.tone ? toneOf(resolveValue(node.tone, scope, now)) : null,
      };
    case "metric":
      return {
        ...view,
        value: text(node.value, scope, now) ?? "",
        unit: text(node.unit, scope, now),
        delta: text(node.delta, scope, now) || null,
        label,
        tone: node.tone ? toneOf(resolveValue(node.tone, scope, now)) : null,
      };
    case "list":
      return {
        ...view,
        rows: rows(node, scope, now),
        limit: node.limit ?? null,
        empty: text(node.empty, scope, now),
        label,
      };
    case "progress": {
      const value =
        asNumber(node.value ? resolveValue(node.value, scope, now) : 0) ?? 0;
      const total =
        asNumber(node.total ? resolveValue(node.total, scope, now) : 1) ?? 1;

      return {
        ...view,
        shape: node.shape ?? "bar",
        fraction: total > 0 ? Math.min(1, Math.max(0, value / total)) : 0,
        label,
      };
    }
    case "sparkline":
      return { ...view, points: points(node, scope, now), label };
    case "badge":
      return {
        ...view,
        text: text(node.text, scope, now) ?? "",
        tone: toneOf(resolveValue(node.tone ?? node.text ?? "", scope, now)),
      };
    case "countdown":
      return {
        ...view,
        date: node.to ? asDate(resolveValue(node.to, scope, now)) : null,
        label,
      };
    case "spacer":
      return view;
  }
}

/** Throws on a binding it can't read, like an unknown filter, so the last values stay. */
export function renderWidget(
  layout: WidgetNode,
  data: unknown,
  now = Date.now(),
): WidgetView {
  const scope: Scope =
    data !== null && typeof data === "object" && !Array.isArray(data)
      ? { ...(data as Scope), data, now }
      : { data, now };

  return renderNode(layout, scope, now);
}
