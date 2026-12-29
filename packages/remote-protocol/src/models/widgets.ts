import { z } from "zod";

/** The OS widget sizes a custom widget can take. */
export const WidgetSize = z.enum(["small", "medium", "large"]);
export type WidgetSize = z.infer<typeof WidgetSize>;

/** Named accents, so every client maps them to colors that hold in both themes. */
export const WidgetAccent = z.enum([
  "blue",
  "graphite",
  "green",
  "indigo",
  "orange",
  "pink",
  "purple",
  "red",
  "teal",
  "yellow",
]);
export type WidgetAccent = z.infer<typeof WidgetAccent>;

/** A status color: a badge, a list row's badge, a metric's delta. */
export const WidgetTone = z.enum(["fail", "neutral", "ok", "warn"]);
export type WidgetTone = z.infer<typeof WidgetTone>;

export const WidgetNodeType = z.enum([
  "badge",
  "countdown",
  "list",
  "metric",
  "progress",
  "sparkline",
  "spacer",
  "stack",
  "text",
]);
export type WidgetNodeType = z.infer<typeof WidgetNodeType>;

export const WidgetTextStyle = z.enum(["body", "caption", "mono", "title"]);
export type WidgetTextStyle = z.infer<typeof WidgetTextStyle>;

export const WidgetAxis = z.enum(["horizontal", "vertical"]);
export type WidgetAxis = z.infer<typeof WidgetAxis>;

export const WidgetProgressShape = z.enum(["bar", "ring"]);
export type WidgetProgressShape = z.infer<typeof WidgetProgressShape>;

/** One list row's fields, each a template over the row's `item`. */
export const WidgetRowSpec = z.object({
  title: z.string(),
  caption: z.string().optional(),
  badge: z.string().optional(),
  /** A tone, or a binding that reads as one ("SUCCESS" is ok, "FAILURE" fail). */
  tone: z.string().optional(),
  link: z.string().optional(),
});
export type WidgetRowSpec = z.infer<typeof WidgetRowSpec>;

/**
 * One primitive of a widget's layout as the agent writes it. Text fields may
 * hold `{{ path }}` bindings into the data source's JSON (`{{ prs.length }}`,
 * `{{ runs[0].conclusion }}`, `{{ spend | fixed:0 }}`); a list's rows bind to
 * `{{ item.… }}`. Only the fields of its `type` are read.
 */
export interface WidgetNode {
  type: WidgetNodeType;
  /** Shown only at these sizes; every size when absent. */
  sizes?: WidgetSize[];
  axis?: WidgetAxis;
  spacing?: number;
  children?: WidgetNode[];
  text?: string;
  style?: WidgetTextStyle;
  max_lines?: number;
  value?: string;
  /** progress: what `value` is out of; 1 when absent. */
  total?: string;
  unit?: string;
  delta?: string;
  label?: string;
  tone?: string;
  /** list: binding to an array. sparkline: binding to an array of numbers or objects. */
  items?: string;
  row?: WidgetRowSpec;
  /** list: rows at most; never more than a size fits (small 2, medium 3, large 8). */
  limit?: number;
  /** list: shown when the array is empty. */
  empty?: string;
  shape?: WidgetProgressShape;
  /** sparkline: the field to plot when `items` holds objects. */
  field?: string;
  /** countdown: an ISO date or a binding to one. */
  to?: string;
}

export const WidgetNode: z.ZodType<WidgetNode> = z.lazy(() =>
  z.object({
    type: WidgetNodeType,
    sizes: z.array(WidgetSize).optional(),
    axis: WidgetAxis.optional(),
    spacing: z.number().min(0).max(24).optional(),
    children: z.array(WidgetNode).max(12).optional(),
    text: z.string().max(400).optional(),
    style: WidgetTextStyle.optional(),
    max_lines: z.number().int().min(1).max(6).optional(),
    value: z.string().max(200).optional(),
    total: z.string().max(200).optional(),
    unit: z.string().max(40).optional(),
    delta: z.string().max(80).optional(),
    label: z.string().max(120).optional(),
    tone: z.string().max(80).optional(),
    items: z.string().max(200).optional(),
    row: WidgetRowSpec.optional(),
    limit: z.number().int().min(1).max(12).optional(),
    empty: z.string().max(120).optional(),
    shape: WidgetProgressShape.optional(),
    field: z.string().max(80).optional(),
    to: z.string().max(200).optional(),
  }),
);

/** One list row with its values filled in. */
export const WidgetRow = z.object({
  title: z.string(),
  caption: z.string().nullable(),
  badge: z.string().nullable(),
  tone: WidgetTone.nullable(),
  link: z.string().nullable(),
});
export type WidgetRow = z.infer<typeof WidgetRow>;

/**
 * A layout node with its bindings resolved: what the phones store and draw.
 * It carries no source data, only what the widget shows.
 */
export interface WidgetView {
  type: WidgetNodeType;
  sizes: WidgetSize[] | null;
  axis: WidgetAxis | null;
  spacing: number | null;
  children: WidgetView[] | null;
  text: string | null;
  style: WidgetTextStyle | null;
  max_lines: number | null;
  value: string | null;
  unit: string | null;
  delta: string | null;
  label: string | null;
  tone: WidgetTone | null;
  /** list: every row; the client cuts them to its size's `limit`. */
  rows: WidgetRow[] | null;
  limit: number | null;
  empty: string | null;
  shape: WidgetProgressShape | null;
  /** progress: 0–1. */
  fraction: number | null;
  points: number[] | null;
  /** countdown: epoch ms, so the OS can tick it without a refresh. */
  date: number | null;
}

export const WidgetView: z.ZodType<WidgetView> = z.lazy(() =>
  z.object({
    type: WidgetNodeType,
    sizes: z.array(WidgetSize).nullable(),
    axis: WidgetAxis.nullable(),
    spacing: z.number().nullable(),
    children: z.array(WidgetView).nullable(),
    text: z.string().nullable(),
    style: WidgetTextStyle.nullable(),
    max_lines: z.number().nullable(),
    value: z.string().nullable(),
    unit: z.string().nullable(),
    delta: z.string().nullable(),
    label: z.string().nullable(),
    tone: WidgetTone.nullable(),
    rows: z.array(WidgetRow).nullable(),
    limit: z.number().nullable(),
    empty: z.string().nullable(),
    shape: WidgetProgressShape.nullable(),
    fraction: z.number().nullable(),
    points: z.array(z.number()).nullable(),
    date: z.number().nullable(),
  }),
);

/** Argus's own data a widget can show. */
export const WidgetDataset = z.enum([
  "agents",
  "automations",
  "sessions",
  "usage",
]);
export type WidgetDataset = z.infer<typeof WidgetDataset>;

/** Where a widget's data comes from; the host runs it, never the phone. */
export const WidgetSource = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("command"),
    /** Run in `repo_root` by the shell; must print JSON within 30 s. */
    command: z.string().min(1).max(2000),
    repo_root: z.string(),
    /** Whether the user approved this exact command; it never runs before. */
    approved: z.boolean(),
  }),
  z.object({
    kind: z.literal("mcp"),
    /** A server the host's agents already load, by its config name. */
    server: z.string(),
    tool: z.string(),
    arguments: z.record(z.string(), z.unknown()),
    /** Where the server config is read from; null for the user-wide ones. */
    repo_root: z.string().nullable(),
  }),
  z.object({ kind: z.literal("argus"), dataset: WidgetDataset }),
  z.object({
    kind: z.literal("none"),
    /** Fixed values the layout binds to, like a release date. */
    data: z.record(z.string(), z.unknown()).nullable(),
  }),
]);
export type WidgetSource = z.infer<typeof WidgetSource>;

export const WidgetSourceKind = z.enum(["argus", "command", "mcp", "none"]);
export type WidgetSourceKind = z.infer<typeof WidgetSourceKind>;

/**
 * - `never`: not refreshed yet. `needs_approval`: its command waits for the
 *   user's yes in the chat. `failed`: the last try failed; `view` is older.
 */
export const WidgetStatus = z.enum([
  "failed",
  "needs_approval",
  "never",
  "ok",
  "refreshing",
]);
export type WidgetStatus = z.infer<typeof WidgetStatus>;

/** What the agent writes; the host keeps the rest. */
export const WidgetDefinition = z.object({
  title: z.string().min(1).max(60),
  accent: WidgetAccent,
  sizes: z.array(WidgetSize).min(1),
  layout: WidgetNode,
  /** Where a tap goes; may bind. Null opens the widget's row in Argus. */
  link: z.string().max(500).nullable(),
  source: WidgetSource,
  /** Minutes between refreshes, at least 5; null refreshes only when asked. */
  refresh_minutes: z.number().int().min(5).max(1440).nullable(),
});
export type WidgetDefinition = z.infer<typeof WidgetDefinition>;

/** A custom widget on this computer, with its last values. */
export const CustomWidget = WidgetDefinition.extend({
  id: z.string(),
  /** What the user asked for, so a later edit starts from it. */
  prompt: z.string().nullable(),
  template_id: z.string().nullable(),
  /** "GitHub", "Linear", "Script", "Argus", "Static". */
  source_label: z.string(),
  status: WidgetStatus,
  /** Why the last refresh failed. */
  error: z.string().nullable(),
  /** The last successful refresh. */
  refreshed_at: z.number().nullable(),
  /** The last values; kept through failed refreshes. */
  view: WidgetView.nullable(),
  /** `link` with its bindings filled in. */
  resolved_link: z.string().nullable(),
  created_at: z.number(),
  updated_at: z.number(),
});
export type CustomWidget = z.infer<typeof CustomWidget>;

/** A starting point on the Widgets screen; its preview runs on fixture data. */
export const WidgetTemplate = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  /** Filled into the building chat, not sent. */
  prompt: z.string(),
  source_label: z.string(),
  accent: WidgetAccent,
  sizes: z.array(WidgetSize),
  view: WidgetView,
});
export type WidgetTemplate = z.infer<typeof WidgetTemplate>;

/** Why a building chat opens: from scratch, a template, editing or fixing a widget. */
export const WidgetComposeIntent = z.enum(["edit", "fix", "new", "template"]);
export type WidgetComposeIntent = z.infer<typeof WidgetComposeIntent>;

/** A widget as a change card previews it. */
export const WidgetPreview = z.object({
  widget_id: z.string(),
  title: z.string(),
  accent: WidgetAccent,
  sizes: z.array(WidgetSize),
  view: WidgetView.nullable(),
  status: WidgetStatus,
  /** The command waiting for the user's yes, shown on the card. */
  pending_command: z.string().nullable(),
});
export type WidgetPreview = z.infer<typeof WidgetPreview>;
