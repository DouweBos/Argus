import { z } from "zod";

/** Where a setting lives: the host's app settings, a project's config, your per-project prefs, or the Mac app's own. */
export const AssistantSettingScope = z.enum([
  "app",
  "mac",
  "project",
  "user_project",
]);
export type AssistantSettingScope = z.infer<typeof AssistantSettingScope>;

/** One setting the assistant changed, as the change card shows it. */
export const AssistantSettingDelta = z.object({
  key: z.string(),
  /** Absent means it was unset. */
  before: z.unknown().optional(),
  after: z.unknown().optional(),
});
export type AssistantSettingDelta = z.infer<typeof AssistantSettingDelta>;

/** What `update_settings` did, kept so it can be undone. */
export const AssistantSettingChange = z.object({
  id: z.string(),
  scope: AssistantSettingScope,
  /** The project, for `project` and `user_project`. */
  repo_root: z.string().nullable(),
  deltas: z.array(AssistantSettingDelta),
  undone: z.boolean(),
  at: z.number(),
});
export type AssistantSettingChange = z.infer<typeof AssistantSettingChange>;

/** The client the assistant was opened from; navigation goes back to it. */
export const AssistantClient = z.enum(["android", "ios", "mac", "web"]);
export type AssistantClient = z.infer<typeof AssistantClient>;

/** How the assistant was summoned. */
export const AssistantSurface = z.enum(["home", "panel", "shortcut"]);
export type AssistantSurface = z.infer<typeof AssistantSurface>;

export const OpenedAssistant = z.object({
  agent_id: z.string(),
  session_id: z.string(),
});
export type OpenedAssistant = z.infer<typeof OpenedAssistant>;

/** `assistant:navigate`: the assistant asked `client` to show `route`. */
export const AssistantNavigate = z.object({
  route: z.string(),
  client: AssistantClient.nullable(),
});
export type AssistantNavigate = z.infer<typeof AssistantNavigate>;
