import { z } from "zod";

/** The repository the star prompt asks for a star on. */
export const STAR_PROMPT_REPO_URL = "https://github.com/DouweBos/Argus";

/** Which app the prompt was answered on, for telemetry. */
export const StarPromptClient = z.enum(["android", "ios", "mac"]);
export type StarPromptClient = z.infer<typeof StarPromptClient>;

/**
 * `shown`: the card went on screen. `star`: star the repo, or open its page
 * when the host can't. `dismiss`: not now; the second one is for good.
 */
export const StarPromptAction = z.enum(["dismiss", "shown", "star"]);
export type StarPromptAction = z.infer<typeof StarPromptAction>;

/** Whether the "Star Argus on GitHub" card is due on this host's clients. */
export const StarPromptState = z.object({ due: z.boolean() });
export type StarPromptState = z.infer<typeof StarPromptState>;

/**
 * `starred`: the host starred it with its `gh` login. `opened_repo`: it
 * couldn't; the client opens `url` unless the host already opened it on this Mac.
 */
export const StarPromptOutcome = z.enum([
  "dismissed",
  "opened_repo",
  "shown",
  "starred",
]);
export type StarPromptOutcome = z.infer<typeof StarPromptOutcome>;

export const StarPromptResponse = z.object({
  outcome: StarPromptOutcome,
  /** The repository page, for a client that has to open it itself. */
  url: z.string(),
  /** True when the host already opened `url` on this computer. */
  opened: z.boolean(),
  state: StarPromptState,
});
export type StarPromptResponse = z.infer<typeof StarPromptResponse>;

/** The host's bookkeeping for the prompt, kept in app settings. */
export const StarPromptProgress = z.object({
  /** Successful agent turns counted on this machine. */
  turns: z.number().int().min(0),
  /** The turn count at which the card is due. */
  ask_at: z.number().int().min(0),
  dismissals: z.number().int().min(0),
  /** Starred, the repo opened, or dismissed twice: never ask again. */
  done: z.boolean(),
  /** The card was reported shown for the current `ask_at`. */
  shown: z.boolean(),
});
export type StarPromptProgress = z.infer<typeof StarPromptProgress>;
