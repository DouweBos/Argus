import { z } from "zod";
import { WidgetPreview } from "./widgets";

/** Where a setting lives: the host's app settings, a project's config, your per-project prefs, or the Mac app's own. */
export const AssistantSettingScope = z.enum([
  "app",
  "mac",
  "project",
  "user_project",
]);
export type AssistantSettingScope = z.infer<typeof AssistantSettingScope>;

/** One field the assistant changed, as the change card shows it. */
export const AssistantChangeDelta = z.object({
  key: z.string(),
  /** Absent means it was unset. */
  before: z.unknown().optional(),
  after: z.unknown().optional(),
});
export type AssistantChangeDelta = z.infer<typeof AssistantChangeDelta>;

/** What the assistant changed: a setting, an automation, a teammate, a blueprint or a widget. */
export const AssistantChangeKind = z.enum([
  "automation",
  "blueprint",
  "setting",
  "teammate",
  "widget",
]);
export type AssistantChangeKind = z.infer<typeof AssistantChangeKind>;

/** What it did to it. Settings are always `update`. */
export const AssistantChangeAction = z.enum([
  "add_job",
  "approve",
  "create",
  "delete",
  "disable",
  "enable",
  "follow",
  "move",
  "remove_job",
  "run",
  "unfollow",
  "update",
]);
export type AssistantChangeAction = z.infer<typeof AssistantChangeAction>;

/** A follow's one-off look back, offered on its line until it starts. */
export const AssistantChangeCatchUp = z.object({
  automation_id: z.string(),
  /** Every item the follow request added; what was derived comes along. */
  follow_ids: z.array(z.string()),
  /** The run, once started; null while it's only offered. */
  run_id: z.string().nullable(),
});
export type AssistantChangeCatchUp = z.infer<typeof AssistantChangeCatchUp>;

/** One change the assistant made, kept so its card can undo it. */
export const AssistantChange = z.object({
  id: z.string(),
  kind: AssistantChangeKind,
  action: AssistantChangeAction,
  /** Settings only. */
  scope: AssistantSettingScope.nullable(),
  /** The project, for `project` and `user_project` settings. */
  repo_root: z.string().nullable(),
  /** The automation's, teammate's or blueprint's name, as the card titles it. */
  subject: z.string().nullable(),
  deltas: z.array(AssistantChangeDelta),
  /** A teammate's change to itself, as one line: "Now following #checkout until 29 Dec". */
  line: z.string().nullish(),
  /** A follow's Catch up: the button on its line, then a link to the run. */
  catch_up: AssistantChangeCatchUp.nullish(),
  /** A widget's change: its preview as it stands after it. */
  widget: WidgetPreview.nullish(),
  /** False for what can't be taken back, like starting a run. */
  undoable: z.boolean(),
  undone: z.boolean(),
  at: z.number(),
});
export type AssistantChange = z.infer<typeof AssistantChange>;

/** The client the assistant was opened from; navigation goes back to it. */
export const AssistantClient = z.enum([
  "android",
  "ios",
  "linux",
  "mac",
  "web",
  "windows",
]);
export type AssistantClient = z.infer<typeof AssistantClient>;

/** How the assistant was summoned. */
export const AssistantSurface = z.enum(["home", "panel", "shortcut"]);
export type AssistantSurface = z.infer<typeof AssistantSurface>;

export const OpenedAssistant = z.object({
  agent_id: z.string(),
  session_id: z.string(),
});
export type OpenedAssistant = z.infer<typeof OpenedAssistant>;

/** `assistant:navigate`: the assistant asked the device that spoke to it to show `route`. */
export const AssistantNavigate = z.object({
  route: z.string(),
  client: AssistantClient.nullable(),
  /** The asking device; the gateway delivers to it alone. Null: every `client`. */
  device_id: z.string().nullish(),
});
export type AssistantNavigate = z.infer<typeof AssistantNavigate>;
