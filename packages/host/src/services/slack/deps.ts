/**
 * What the Slack bot needs from the rest of the host, as one seam: the real
 * wiring is in `./wiring`, tests pass fakes and a mocked Slack.
 */

import type { SlackApi, SlackBlock } from "./api";
import type { SessionDeletion, SessionLinks } from "./blocks";
import type { ProposalView } from "./proposalBlocks";
import type { SlackConfig, SlackIdentity } from "./store";
import type { SlackThread, SlackThreadStore } from "./threads";
import type { FollowCandidate, FollowTarget } from "../teammate/followRouting";
import type { ImageAttachment } from "@argus/remote-protocol";

export type MessageKind = "dm" | "mention" | "thread_reply";

export type MessageOutcome =
  | "asked_project"
  | "claimed"
  | "continued"
  | "refused"
  | "started"
  | "teammate";

export type ProposalCardAction =
  | "dismissed"
  | "project_changed"
  | "shown"
  | "start_failed"
  | "started";

export type StatusFallbackReason = "missing_scope" | "thread_status_refused";

export interface SlackTelemetry {
  messageHandled: (props: {
    kind: MessageKind;
    outcome: MessageOutcome;
    has_images: boolean;
    /** Earlier thread messages went along with it. */
    thread_context: boolean;
  }) => void;
  permissionAnswered: (decision: "allow" | "deny") => void;
  proposalCard: (action: ProposalCardAction) => void;
  /** A teammate was told how a session from one of its cards finished. */
  sessionReported: (success: boolean) => void;
  /** A message opened with an `@handle` no teammate has. */
  unknownHandle: (props: { suggested: boolean; answered: boolean }) => void;
  sessionDeleted: (props: { success: boolean; had_work: boolean }) => void;
  /** Thread status was refused, so turns show reactions, or a message without `reactions:write`. */
  statusFallback: (reason: StatusFallbackReason) => void;
  /** Someone took Argus out of a thread, or brought it back with a mention. */
  threadMembership: (action: "left" | "rejoined") => void;
  /** The front desk routed a follow request, or its asker picked a teammate for it. */
  followRouted: (props: {
    outcome: "named" | "no_teammate" | "picked" | "picker" | "related";
    from_owner: boolean;
  }) => void;
}

/** Proposals a teammate raised in a Slack thread, as the card needs them. */
export interface SlackProposalDeps {
  get: (id: string) => ProposalView | null;
  setProject: (id: string, repoRoot: string) => void;
  /** Same path as `proposal_accept`: a session with an agent on the brief. */
  accept: (id: string) => Promise<{ sessionId: string; agentId: string }>;
  dismiss: (id: string) => void;
}

export interface PendingPrompt {
  toolName: string;
  toolInput: Record<string, unknown>;
}

export interface SlackBotDeps {
  api: Pick<
    SlackApi,
    | "addReaction"
    | "deleteMessage"
    | "download"
    | "permalink"
    | "postEphemeral"
    | "postMessage"
    | "removeReaction"
    | "respond"
    | "setThreadStatus"
    | "threadReplies"
    | "updateMessage"
    | "userName"
  >;
  threads: SlackThreadStore;
  config: () => SlackConfig;
  updateConfig: (fn: (config: SlackConfig) => SlackConfig) => SlackConfig;
  identity: () => SlackIdentity | null;
  /** Registered projects, by repo root. */
  projects: () => string[];
  /**
   * New session in `repoRoot` with an agent on `prompt`. Resolves with the
   * session at once; `agentReady` once its agent took the prompt (null if it
   * couldn't start).
   */
  startSession: (
    repoRoot: string,
    prompt: string,
    images: ImageAttachment[],
  ) => Promise<{ sessionId: string; agentReady: Promise<string | null> }>;
  /**
   * Hand a follow-up to the thread's session: its live agent, or a new one
   * resuming the conversation. Null when the session is gone.
   */
  continueSession: (
    thread: SlackThread,
    text: string,
    images: ImageAttachment[],
    author: string | null,
    /** The Slack message it came from, so the transcript can link back to it. */
    authorUrl?: string | null,
    /** The Argus owner wrote it: a teammate's turn then runs without its ceiling. */
    fromOwner?: boolean,
  ) => Promise<{ agentId: string } | null>;
  /**
   * The teammate a handle names, when teammates may answer mentions; null
   * otherwise, and the message goes to a project session as usual.
   */
  teammateByHandle?: (handle: string) => { id: string; name: string } | null;
  /**
   * The teammate that answers messages naming none: `preferredId`, else the
   * built-in front desk. Null when teammates are off.
   */
  untaggedTeammate?: (
    preferredId: string | null,
  ) => { id: string; name: string } | null;
  /**
   * Teammates with a signal duty that could take a follow request for
   * `target`, related ones first. `context`: the request and its thread.
   */
  followCandidates?: (
    target: FollowTarget,
    context: string,
  ) => Promise<FollowCandidate[]>;
  /** Every teammate, to suggest one for a mistyped handle. */
  teammateDirectory?: () => { handle: string; name: string }[];
  proposals?: SlackProposalDeps;
  /**
   * A finished project session's worktree, for Delete session: what it would
   * lose, or null when it isn't a worktree session Slack may delete.
   */
  sessionDeletion?: (sessionId: string) => Promise<SessionDeletion | null>;
  /** Deletes the worktree session through the host's delete; the branch stays. */
  deleteSession?: (sessionId: string) => Promise<void>;
  /** A fresh conversation with the teammate, its agent ready for a message. */
  startTeammate?: (
    teammateId: string,
  ) => Promise<{ sessionId: string; agentId: string; threadId: string }>;
  /** Pick a teammate's stopped conversation back up; null when it is gone. */
  resumeTeammate?: (
    threadId: string,
    author: string | null,
  ) => Promise<{ agentId: string } | null>;
  /** When the agent's spent usage limit resets, epoch ms, if it hit one. */
  limitResetAt?: (agentId: string) => number | null;
  pendingPrompt: (agentId: string, toolUseId: string) => PendingPrompt | null;
  respondToPermission: (
    agentId: string,
    toolUseId: string,
    decision: "allow" | "deny",
  ) => void;
  /** The runner's conversation id for resuming after the agent is gone. */
  resumeRef: (agentId: string) => string | null;
  links: (sessionId: string, agentId: string | null) => SessionLinks;
  /** A teammate's reply went out, so Argus can show it and edit or delete it later. */
  notePosted?: (
    thread: SlackThread,
    post: { channel: string; ts: string; text: string; blocks?: SlackBlock[] },
  ) => void;
  telemetry: SlackTelemetry;
  /** Every human channel message, for Slack-triggered automations. */
  onChannelMessage?: (message: {
    channel: string;
    user: string;
    text: string;
    ts: string;
    threadTs: string | null;
  }) => void;
  /** The app can't react (an install from before `reactions:write`); null clears it. */
  setWarning?: (warning: string | null) => void;
  now?: () => number;
}

/** A member's name for "… by X" lines; Slack notifies on `<@id>`, so never a mention. */
export async function memberName(
  api: Pick<SlackApi, "userName">,
  userId: string,
): Promise<string> {
  try {
    return (await api.userName(userId)) ?? "someone";
  } catch {
    return "someone";
  }
}
