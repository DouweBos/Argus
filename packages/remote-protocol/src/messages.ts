/**
 * Application-layer message envelopes carried inside the Noise transport.
 * Every message has a strictly-increasing `seq` (per connection, per direction)
 * as replay/reorder defense-in-depth on top of Noise's own nonce counter.
 */

import { z } from "zod";
import { LogEntry } from "./account/schema";
import {
  REMOTE_EVENTS,
  type RemoteEventType,
  type RemoteMethod,
} from "./capabilities";
import {
  HuddleChatPayload,
  type HuddleMethod,
  type HuddleMethodParams,
  type HuddleMethodResult,
  HuddleStatePayload,
} from "./huddle";
import {
  RemoteAgentCapabilities,
  SessionWorkflowStatus,
  RemoteAgentStatus,
  RemoteAutomation,
  RemoteAutomationDetail,
  RemoteAutomationMemory,
  RemoteAutomationGuardrails,
  RemoteAutomationRun,
  RemoteAutomationTriggerKind,
  RemoteSignalTrigger,
  RemoteWebhookTriggerInput,
  RemoteAgentVitals,
  RemoteMcpServerStatus,
  RemoteClaudeAccount,
  RemoteClaudeLoginState,
  RemoteDevice,
  RemoteDeviceHost,
  RemoteDeviceClaim,
  RemoteDeviceClaimState,
  RemoteDeviceOrientation,
  RemoteDeviceState,
  RemoteEndpoint,
  RemoteBranchCompare,
  RemoteCommit,
  RemoteGitBranch,
  RemoteSessionTurn,
  RemoteTimelineRestore,
  RemoteTimelineTurn,
  RemoteGitStatus,
  RemoteTerminal,
  RemoteTerminalOutput,
  RemoteImageAttachment,
  RemoteMentionPathResult,
  RemoteMessage,
  RemotePermissionRequest,
  ProjectFolder,
  RemoteProject,
  RemoteProposal,
  RemoteProposalStatus,
  RemotePullRequest,
  RemotePullRequestDetail,
  RemoteViewedFile,
  RemotePullRequestReviewComment,
  RemoteReviewGuideState,
  RemoteQueuedMessage,
  RemoteRunFeedback,
  RemoteRunner,
  RemoteCompareSlot,
  RemoteSession,
  RemoteSignalSource,
  RemoteFoldPose,
  RemoteStoppedAgent,
  RemoteTask,
  RemoteTodo,
} from "./models";
import {
  ChatImageChunk,
  LineAttribution,
  LocalImageChunk,
} from "./models/agents";
import {
  AssistantClient,
  AssistantNavigate,
  AssistantChange,
  AssistantSurface,
  OpenedAssistant,
} from "./models/assistant";
import {
  AutomationCalibration,
  DeletePathsPreview,
  UpcomingRun,
} from "./models/automations";
import {
  Blueprint,
  BlueprintDraft,
  BlueprintRun,
  CreateBlueprintInput,
  CreateProjectFromBlueprintInput,
  ReviseBlueprintInput,
  UpdateBlueprintInput,
} from "./models/blueprints";
import {
  CiAnnotation,
  CiArtifact,
  CiArtifactFile,
  CiDispatchForm,
  CiJob,
  CiJobLog,
  CiRun,
  CiRunCard,
  CiChecksCard,
  CiCardSource,
  CiRunQuery,
  CiWorkflow,
} from "./models/ci";
import {
  CloneDefaults,
  CloneJob,
  ClonePreview,
  ClonePreviewInput,
  StartCloneInput,
} from "./models/clone";
import { CodeFile, CodeFileRange, CodeSearchEvent } from "./models/code";
import {
  ComposerDraft,
  ComposerDraftChange,
  ComposerDraftClient,
  ComposerDraftElement,
  ComposerDraftImage,
  ComposerDraftImageEdits,
} from "./models/composerDrafts";
import { DeviceToolRequest, DeviceToolState } from "./models/deviceTools";
import { AndroidWirelessDiscovery } from "./models/devices";
import {
  DiskCategory,
  DiskCleanupPolicy,
  DiskReclaim,
  DiskUsage,
} from "./models/disk";
import { GitStashEntry } from "./models/git/history";
import { GitTag } from "./models/git/remotes";
import {
  DesignComparison,
  FigmaFrameDetails,
  GithubIssue,
  IntegrationId,
  IntegrationStatus,
  LinearIssue,
  LinearIssueDetail,
  LinearIssueScope,
  LinearWorkflowState,
} from "./models/integrations";
import { RemoteLiveActivitySnapshot } from "./models/liveActivity";
import { RunnerAccount } from "./models/llm";
import { McpAppResource } from "./models/mcp";
import { ProjectColor, ProjectFolderIcon } from "./models/projectLook";
import { HostFeatures, NotificationPrefs } from "./models/remote";
import {
  RunnerRegistryAgent,
  RunnerRegistryListing,
} from "./models/runnerRegistry";
import { RunnerUpdatesState } from "./models/runnerUpdates";
import {
  LandStackResult,
  PauseSessionResult,
  RestackResult,
  SessionStack,
} from "./models/sessions";
import {
  WorktreeCleanupPolicy,
  WorktreeCleanupPreview,
  WorktreeCleanupSweep,
} from "./models/sessions";
import {
  Skill,
  SkillInstallInput,
  SkillInstallResult,
  SkillShareInput,
  SkillShareResult,
  SkillUpdateResult,
} from "./models/skills";
import {
  SlackChannelRef,
  SlackStatus,
  SlackTriggerMatch,
  SlackUntaggedRoute,
} from "./models/slack";
import {
  StarPromptAction,
  StarPromptClient,
  StarPromptResponse,
  StarPromptState,
} from "./models/starPrompt";
import {
  CreateTeammateInput,
  OpenedTeammateThread,
  Teammate,
  TeammateClearableField,
  TeammateSummary,
  TeammateTemplate,
  TeammateThread,
  UpdateTeammateInput,
} from "./models/teammates";
import {
  ClaudeAccountLimits,
  ClaudeUsageLimits,
  ClaudeUsageSummary,
  LimitHandoffAccount,
  UsageModelFilter,
  UsagePriceOverride,
  UsagePrices,
  UsageRange,
} from "./models/usage";
import {
  CustomWidget,
  WidgetComposeIntent,
  WidgetTemplate,
} from "./models/widgets";
import { ReportBlock } from "./report";

/**
 * Permission modes a control device may switch an agent to. Deliberately
 * excludes "trusted" (bypassPermissions): a remote must never be able to spawn
 * or flip an agent into unattended auto-approval — that stays host-only.
 */
export const RemotePermissionMode = z.enum(["ask", "auto", "plan", "review"]);
export type RemotePermissionMode = z.infer<typeof RemotePermissionMode>;

/**
 * An `owner/repo` (or GitLab `group/sub/project`). It reaches `gh`/`glab`
 * arguments and API paths, so no `@` (a file read in `-F`) and no `.`/`..` segment.
 */
export const RepoSlug = z
  .string()
  .regex(/^(?!(?:.*\/)?\.{1,2}(?:\/|$))[\w.-]+(?:\/[\w.-]+)+$/);

/** A GitHub `owner/repo`: exactly two segments. */
export const GithubRepoSlug = z
  .string()
  .regex(/^(?!(?:.*\/)?\.{1,2}(?:\/|$))[\w.-]+\/[\w.-]+$/);

/** Device platform, shared across the device-control methods. */
export const RemotePlatform = z.enum(["ios", "android"]);
export type RemotePlatform = z.infer<typeof RemotePlatform>;

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

// Bounded so a remote can't stream an unbounded prompt into agent stdin, but loose
// enough for a pasted build log; the 16 MB gateway frame is the hard ceiling.
const MAX_PROMPT = 1_000_000;

/**
 * The editable half of an automation. Create sends it whole; update sends a
 * partial. `repo_roots` carries real paths — the host rejects any it doesn't
 * know, so a phone can't point a run at an unregistered directory.
 */
export const AutomationInput = z.object({
  name: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  trigger_kind: RemoteAutomationTriggerKind,
  /** Only for `slack`; optional so older clients still save. */
  slack_channel: SlackChannelRef.nullish(),
  slack_match: SlackTriggerMatch.nullish(),
  slack_text: z.string().nullish(),
  report_slack_channel: SlackChannelRef.nullish(),
  cron: z.string(),
  /** Local `YYYY-MM-DDTHH:mm` for `once`; optional so older clients still save. */
  run_at: z.string().optional(),
  /** Required for `signal`; optional so older clients still save. */
  signal: RemoteSignalTrigger.optional(),
  /** For `webhook`; the host defaults it when missing. */
  webhook: RemoteWebhookTriggerInput.optional(),
  timezone: z.string(),
  catch_up: z.boolean(),
  repo_roots: z.array(z.string()),
  source_ids: z.array(z.string()),
  playbook: z.string(),
  /** Optional so a client built before it existed still creates and saves. */
  extra_instructions: z.string().optional(),
  autonomy: z.enum(["auto_merge", "draft", "pr", "propose"]).nullable(),
  model: z.string().nullable(),
  /** Optional so a client built before runners could be picked still creates. */
  runner: z.string().nullable().optional(),
  /** Optional so a client built before accounts could be pinned still creates. */
  claude_account_id: z.string().nullable().optional(),
  guardrails: RemoteAutomationGuardrails,
  /** Optional so a client built before prechecks still creates and saves. */
  precheck_command: z.string().optional(),
  precheck_timeout_seconds: z.number().optional(),
  continue_conversation: z.boolean().optional(),
});
export type AutomationInput = z.infer<typeof AutomationInput>;

/** A gallery template as a phone shows it: its duties by name only. */
export const RemoteTeammateTemplate = TeammateTemplate.omit({
  duties: true,
}).extend({ duty_names: z.array(z.string()) });
export type RemoteTeammateTemplate = z.infer<typeof RemoteTeammateTemplate>;

// --- Request params per method ---------------------------------------------

/**
 * What a review guide is for: a session (`session_id`) or a pull request
 * (`repo` + `number`). `head_sha` is the PR head the client last saw, so a
 * cached guide can say it is stale without a fetch.
 */
const ReviewGuideTarget = z.object({
  session_id: z.string().optional(),
  repo: z.string().optional(),
  number: z.number().int().positive().optional(),
  head_sha: z.string().optional(),
});

export const MethodParams = {
  "host.endpoints": z.object({}),
  "host.ping": z.object({}),
  "account.status": z.object({}),
  "account.request_link": z.object({}),
  /** Entries of the caller's verified log past the host's head, in order. */
  "account.sync": z.object({
    epoch: z.number().int().nonnegative(),
    entries: z.array(LogEntry).max(500),
  }),
  "projects.list": z.object({}),
  "sessions.list": z.object({ repo_root: z.string() }),
  /**
   * The session this client is looking at, null for none, so the host keeps
   * a warm agent there. `runner_id` is the start composer's runner pick.
   */
  "sessions.viewing": z.object({
    session_id: z.string().nullish(),
    runner_id: z.string().nullish(),
  }),
  /** What a start composer offers before its agent exists; `runner_id` is its pick. */
  "sessions.start_options": z.object({
    session_id: z.string(),
    runner_id: z.string().nullish(),
  }),
  "scratch_pads.list": z.object({}),
  "agents.list": z.object({
    session_id: z.string().optional(),
    /** List all agents across a project's sessions (incl. the project root). */
    repo_root: z.string().optional(),
  }),
  "agents.status": z.object({ agent_id: z.string() }),
  "agents.vitals": z.object({ agent_id: z.string() }),
  "agents.mcp_status": z.object({ agent_id: z.string() }),
  /**
   * Act on one of the agent's MCP servers, as `/mcp` does in a terminal.
   * `finish_sign_in` hands back the address a sign-in ended on, for when the
   * browser that finished it can't reach the agent's own callback.
   */
  "agents.mcp_server": z.object({
    agent_id: z.string(),
    server: z.string(),
    action: z.enum([
      "reconnect",
      "enable",
      "disable",
      "sign_in",
      "finish_sign_in",
    ]),
    callback_url: z.string().optional(),
  }),
  "agents.transcript": z.object({
    agent_id: z.string(),
    /** Forward cursor — return messages starting at this index. */
    after: z.number().int().nonnegative().optional(),
    /** Backward cursor — return the page ending just before this index (for
     * lazy-loading older history when scrolling up). Omitting both `after` and
     * `before` returns the most-recent page (the tail). */
    before: z.number().int().nonnegative().optional(),
    limit: z.number().int().positive().max(500).optional(),
  }),
  /** Resolve a transcript image reference to its bytes. */
  "agents.image": z.object({
    agent_id: z.string(),
    image_id: z.string(),
  }),
  "agents.stopped": z.object({
    repo_root: z.string(),
    limit: z.number().int().positive().max(100).optional(),
  }),
  "agents.stopped_transcript": z.object({
    repo_root: z.string(),
    history_id: z.string(),
    after: z.number().int().nonnegative().optional(),
    before: z.number().int().nonnegative().optional(),
    limit: z.number().int().positive().max(500).optional(),
  }),
  "agents.stopped_image": z.object({
    repo_root: z.string(),
    history_id: z.string(),
    image_id: z.string(),
  }),
  /**
   * A stored chat image by sha256, from the blob store of a live agent's
   * project (`agent_id`) or of a saved chat's project (`repo_root`). Big images
   * come in pieces: ask again from `offset + decoded length` until `bytes`.
   */
  "agents.chat_image": z.object({
    agent_id: z.string().optional(),
    repo_root: z.string().optional(),
    sha256: z.string(),
    offset: z.number().int().nonnegative().optional(),
  }),
  /**
   * An image file an agent shows in its message by absolute path, from its
   * session worktree(s), project root or scratchpad (`agent_id`), a session's
   * (`session_id`), or a saved chat's project (`repo_root`). In pieces like
   * `agents.chat_image`; `version` is what the caller has (see `LocalImageChunk`).
   */
  "agents.local_image": z.object({
    agent_id: z.string().optional(),
    session_id: z.string().optional(),
    repo_root: z.string().optional(),
    path: z.string().min(1).max(4096),
    offset: z.number().int().nonnegative().optional(),
    version: z.string().max(64).optional(),
  }),
  /** Titles and message text across the project's saved chats. */
  "agents.history_search": z.object({
    repo_root: z.string(),
    query: z.string().min(1).max(500),
  }),
  "agents.history_delete": z.object({
    repo_root: z.string(),
    history_id: z.string(),
  }),
  /** A chat as a file: an open tab by `agent_id`, or a saved one by `repo_root` + `history_id`. */
  "agents.export": z.object({
    agent_id: z.string().optional(),
    repo_root: z.string().optional(),
    history_id: z.string().optional(),
    format: z.enum(["json", "markdown"]),
  }),
  "permission.respond": z.object({
    agent_id: z.string(),
    tool_use_id: z.string(),
    decision: z.enum(["allow", "deny"]),
    /** Optional message sent with a deny — carries AskUserQuestion answers or
     * plan feedback, so the client can respond inline like the desktop. */
    message: z.string().optional(),
    /** With an allow: also allow this kind of call for the rest of the session.
     * The host derives the rule from the prompt; the client can't name one. */
    always_allow: z.boolean().optional(),
  }),
  /** Answer a `request_secret` card. No `value` declines, with `feedback` for the agent when given. */
  "secret.respond": z.object({
    agent_id: z.string(),
    tool_use_id: z.string(),
    value: z.string().min(1).max(65536).optional(),
    feedback: z.string().trim().min(1).max(8000).optional(),
  }),
  "device.rename": z.object({ name: z.string().trim().min(1).max(60) }),
  "device.capabilities": z.object({}),
  "device.push_info": z.object({}),
  /** This device's alert categories; the host never sends it one turned off. */
  "device.set_notifications": NotificationPrefs,
  "device.register_push": z.object({
    /** Which push service issued the registration. */
    service: z.enum(["apns", "fcm", "webpush"]),
    /** APNs token (hex), FCM registration id, or the Web Push endpoint URL. */
    token: z.string().min(1).max(4096),
    /** APNs only: which Apple environment minted the token. */
    environment: z.enum(["production", "sandbox"]).optional(),
    /** Web Push only: the subscription's encryption keys, base64url. */
    keys: z
      .object({
        p256dh: z.string().min(1).max(256),
        auth: z.string().min(1).max(64),
      })
      .optional(),
    /**
     * APNs/FCM via the relay. `push_key` seals the notification so the relay
     * can't read it; `auth_key` is what the device registered with the relay,
     * so only desktops it paired with may push to it. Both 32 bytes, base64.
     */
    push_key: z.string().min(1).max(128).optional(),
    auth_key: z.string().min(1).max(128).optional(),
  }),
  "device.unregister_push": z.object({}),
  "live_activity.snapshot": z.object({}),
  /** Push this host's agents to a Live Activity the phone started. */
  "live_activity.register": z.object({
    /** The activity's APNs push token (hex), already registered with the relay. */
    token: z.string().min(1).max(512),
    environment: z.enum(["production", "sandbox"]).optional(),
    /** Seals each update; the same key the device's notifications use. */
    push_key: z.string().min(1).max(128),
    /** What the device registered the token with at the relay. */
    auth_key: z.string().min(1).max(128),
  }),
  "live_activity.unregister": z.object({}),
  "agents.capabilities": z.object({ agent_id: z.string() }),
  "agents.send": z.object({
    agent_id: z.string(),
    message: z.string().max(MAX_PROMPT),
    /** What the clients show, when the sent text carries a preamble. */
    display_text: z.string().max(MAX_PROMPT).optional(),
    images: z.array(RemoteImageAttachment).max(20).optional(),
    /** An earlier message this replies to; the host quotes it ahead of `message`. */
    quote: z
      .object({
        message_id: z.string(),
        text: z.string().min(1).max(MAX_PROMPT),
      })
      .optional(),
  }),
  "agents.interrupt": z.object({ agent_id: z.string() }),
  "agents.dismiss_limit_resume": z.object({ agent_id: z.string() }),
  "agents.limit_handoff": z.object({ agent_id: z.string() }),
  "agents.handoff_to_account": z.object({
    agent_id: z.string(),
    account_id: z.string(),
    /** Move the agent's stalled spawned agents along too. */
    include_children: z.boolean().optional(),
  }),
  "agents.stop": z.object({ agent_id: z.string() }),
  "agents.set_title": z.object({
    agent_id: z.string(),
    title: z.string().trim().min(1).max(80),
  }),
  "agents.set_model": z.object({ agent_id: z.string(), model: z.string() }),
  /**
   * Pin the agent's session to a Claude account (`null` follows the host's
   * active one), restarting the agent on it while it has no conversation yet.
   */
  "agents.set_claude_account": z.object({
    agent_id: z.string(),
    account_id: z.string().nullable(),
  }),
  "agents.set_permission_mode": z.object({
    agent_id: z.string(),
    mode: RemotePermissionMode,
  }),
  "agents.set_effort": z.object({
    agent_id: z.string(),
    /** null clears back to the model default. */
    level: z.string().nullable(),
  }),
  /**
   * Pin a chat so the host resumes it on its next start, or unpin it. Names a
   * live agent by `agent_id`, or a saved chat by `repo_root` + `history_id`.
   */
  "agents.set_pinned": z.object({
    agent_id: z.string().optional(),
    repo_root: z.string().optional(),
    history_id: z.string().optional(),
    pinned: z.boolean(),
  }),
  "agents.spawn": z.object({
    session_id: z.string(),
    model: z.string().optional(),
    permission_mode: RemotePermissionMode.optional(),
    /** Resume a stopped agent's conversation instead of starting empty. */
    resume_session_id: z.string().optional(),
    /** Optional so a client built before runners could be picked still spawns. */
    runner_id: z.string().optional(),
    /** Pin the session to this Claude account before spawning; `""` follows the computer's default, absent leaves the pin. */
    claude_account_id: z.string().optional(),
  }),
  "agents.queue_list": z.object({ agent_id: z.string() }),
  "agents.queue_add": z.object({
    agent_id: z.string(),
    message: z.string().max(MAX_PROMPT),
    /** What the clients show, when the sent text carries a preamble. */
    display_text: z.string().max(MAX_PROMPT).optional(),
    images: z.array(RemoteImageAttachment).max(20).optional(),
    /** An earlier message this replies to; the host quotes it ahead of `message`. */
    quote: z
      .object({
        message_id: z.string(),
        text: z.string().min(1).max(MAX_PROMPT),
      })
      .optional(),
  }),
  "agents.queue_remove": z.object({ agent_id: z.string(), id: z.string() }),
  "agents.queue_update": z.object({
    agent_id: z.string(),
    id: z.string(),
    message: z.string().max(MAX_PROMPT),
  }),
  "agents.queue_send_now": z.object({ agent_id: z.string(), id: z.string() }),
  /** The agent's unsent composer message, shared by every client. */
  "agents.draft_get": z.object({ agent_id: z.string() }),
  /** Last writer wins. `origin` comes back on `agent.composer_draft` so the writer can skip its echo. */
  "agents.draft_set_text": z.object({
    agent_id: z.string(),
    text: z.string(),
    origin: z.string().optional(),
    client: ComposerDraftClient.optional(),
  }),
  /** Images whose id the draft already holds are skipped, so a retry adds nothing twice. */
  "agents.draft_add_images": z.object({
    agent_id: z.string(),
    images: z.array(ComposerDraftImage),
    origin: z.string().optional(),
    client: ComposerDraftClient.optional(),
  }),
  "agents.draft_remove_image": z.object({
    agent_id: z.string(),
    image_id: z.string(),
    origin: z.string().optional(),
    client: ComposerDraftClient.optional(),
  }),
  /** Null clears the image's edits. */
  "agents.draft_set_image_edits": z.object({
    agent_id: z.string(),
    image_id: z.string(),
    edits: ComposerDraftImageEdits.nullable(),
    origin: z.string().optional(),
    client: ComposerDraftClient.optional(),
  }),
  "agents.draft_set_elements": z.object({
    agent_id: z.string(),
    picked_elements: z.array(ComposerDraftElement),
    origin: z.string().optional(),
    client: ComposerDraftClient.optional(),
  }),
  "agents.draft_clear": z.object({
    agent_id: z.string(),
    origin: z.string().optional(),
    client: ComposerDraftClient.optional(),
  }),
  /** Rewind to just before a user message and send `text` in its place. */
  "agents.rewind": z.object({
    agent_id: z.string(),
    message_id: z.string(),
    text: z.string().min(1).max(MAX_PROMPT),
  }),
  /**
   * Restart an agent that stopped on its own, in place: same id, tab, title
   * and pin, on its conversation. Refused while the disk is still full.
   */
  "agents.resume": z.object({
    agent_id: z.string(),
    via: z.enum(["button", "send"]),
  }),
  /**
   * Continue the chat in a new agent on another runner, in the same session
   * and worktree, seeded with the chat so far.
   */
  "agents.continue_on_runner": z.object({
    agent_id: z.string(),
    runner_id: z.string(),
    source: z.enum(["limit_card", "menu", "signed_out_card"]),
  }),
  /**
   * Move the chat to another runner (and `model` on it; null is its default)
   * and stay in it. Waits for a reply in progress to finish; on the runner
   * it's already on, only the model changes.
   */
  "agents.switch_runner": z.object({
    agent_id: z.string(),
    runner_id: z.string(),
    model: z.string().nullable().optional(),
  }),
  /**
   * Move the chat to another session, or to a new session in `repo_root`;
   * the old agent stops. Exactly one of the two.
   */
  "agents.transfer": z.object({
    agent_id: z.string(),
    session_id: z.string().optional(),
    repo_root: z.string().optional(),
  }),
  /**
   * Fork the chat at a message into a new agent: in a new session branched at
   * that point, or in this one. `description` names the new session.
   */
  "agents.fork": z.object({
    agent_id: z.string(),
    message_id: z.string(),
    into: z.enum(["session", "agent"]),
    description: z.string().max(500).optional(),
    branch: z.string().max(200).optional(),
  }),
  /**
   * Ask an agent a side question on a read-only fork of its context. The
   * answer comes back here; nothing reaches the agent's own conversation.
   */
  "agents.ask_side": z.object({
    agent_id: z.string(),
    question: z.string().min(1).max(4000),
  }),
  "scratch_pads.create": z.object({
    name: z.string().trim().max(80).optional(),
  }),
  /** A read-only scratch-pad agent that diagnoses a problem with Argus and drafts an issue. */
  "triage.start": z.object({
    /** The warning or error being triaged; absent when started from the palette. */
    message: z.string().max(8000).optional(),
    level: z.enum(["error", "warning"]).optional(),
    source: z.string().max(200).optional(),
  }),
  "sessions.create": z.object({
    repo_root: z.string(),
    branch: z.string(),
    description: z.string(),
    use_existing_branch: z.boolean().optional(),
    base_branch: z.string().optional(),
    /** Stack on this session: branch from its branch and record it as the parent. Wins over `base_branch`. */
    parent_session_id: z.string().optional(),
    /** Start an agent on this once setup finishes — the host waits, not the client. */
    prompt: z.string().max(MAX_PROMPT).optional(),
    /** What that agent starts on; each falls back to the host's default. */
    model: z.string().optional(),
    permission_mode: RemotePermissionMode.optional(),
    runner_id: z.string().optional(),
    /** The Claude account the session is pinned to from the start; `""` or absent follows the computer's default. */
    claude_account_id: z.string().optional(),
    /** Sent with `prompt`, so a client that can't wait out setup (a share sheet) still attaches them. */
    images: z.array(RemoteImageAttachment).max(20).optional(),
    /**
     * A Linear identifier (`ENG-123`) or issue URL. The host branches on
     * Linear's branch name, links the session to the issue and always starts
     * the agent, with the issue's context in front of `prompt`; `branch` and
     * `description` are ignored.
     */
    linear_issue: z.string().max(500).optional(),
    /**
     * As `linear_issue`, for an issue in the project's GitHub repository:
     * `#42`, `42` or an issue link. Branches on `42-<title>`.
     */
    github_issue: z.string().max(500).optional(),
  }),
  /**
   * The same prompt on 2–5 runners or models at once: one session per slot,
   * grouped, each agent starting once its setup finishes.
   */
  "sessions.create_compare": z.object({
    repo_root: z.string(),
    description: z.string(),
    base_branch: z.string().optional(),
    prompt: z.string().min(1).max(MAX_PROMPT),
    images: z.array(RemoteImageAttachment).max(20).optional(),
    permission_mode: RemotePermissionMode.optional(),
    /** As on `sessions.create`: branches and names every slot after the issue. */
    linear_issue: z.string().max(500).optional(),
    github_issue: z.string().max(500).optional(),
    slots: z
      .array(
        z.object({
          runner_id: z.string().optional(),
          model: z.string().optional(),
          effort: z.string().optional(),
        }),
      )
      .min(2)
      .max(5),
  }),
  /** Every slot of a compare run, scored. */
  "sessions.compare": z.object({ group_id: z.string() }),
  /** What a compare slot's simulator or browser shows right now. */
  "sessions.compare_screenshot": z.object({ session_id: z.string() }),
  /**
   * Keep one slot of a compare run: land it (merge into its base or open a
   * pull request, committing anything left uncommitted first), then delete
   * the other slots and their branches, teardown included.
   */
  "sessions.keep_compare": z.object({
    session_id: z.string(),
    land: z.enum(["merge", "none", "pull_request"]),
    /** With `merge`. */
    strategy: z.enum(["keep", "squash"]).optional(),
    delete_others: z.boolean(),
  }),
  "sessions.files": z.object({ session_id: z.string() }),
  /** One file's contents, read-only: the phone views, it never writes. */
  "files.read": z.object({ session_id: z.string(), path: z.string() }),
  /** The MCP Apps view of a tool an agent in this session called (`mcp__server__tool`). */
  "mcp.app_for_tool": z.object({
    session_id: z.string(),
    tool_name: z.string(),
  }),
  /** One file's bytes, for the PDF and image viewers; 8 MB at most. */
  "files.read_bytes": z.object({ session_id: z.string(), path: z.string() }),
  /** A page of a file too large for `files.read`, as `code_read_range`. */
  "files.read_range": z.object({
    session_id: z.string(),
    path: z.string(),
    offset: z.number().int().nonnegative(),
    length: z.number().int().positive(),
  }),
  /**
   * Search the worktree. Subscribe to `code-search:<search_id>` first: matches
   * arrive as `files.search` events, ending with one `kind: "done"`.
   */
  "files.search": z.object({
    session_id: z.string(),
    search_id: z.string().regex(/^[\w-]{1,64}$/),
    query: z.string().min(1),
    regex: z.boolean().default(false),
    case_sensitive: z.boolean().default(false),
    whole_word: z.boolean().default(false),
    include: z.array(z.string()).optional(),
    exclude: z.array(z.string()).optional(),
    max_results: z.number().int().positive().optional(),
  }),
  "files.search_cancel": z.object({
    session_id: z.string(),
    search_id: z.string(),
  }),
  "sessions.resolve_mention_path": z.object({
    session_id: z.string(),
    query: z.string(),
  }),
  /**
   * A file attached to a message on a device that doesn't share the host's
   * disk, saved into the worktree's git-ignored `.argus/attachments/`. One
   * frame carries it, so 8 MB at most.
   */
  "sessions.upload_attachment": z.object({
    session_id: z.string(),
    name: z.string().min(1),
    /** The file's bytes, base64. */
    data: z.string(),
  }),
  "sessions.delete": z.object({
    id: z.string(),
    delete_branch: z.boolean().optional(),
    /** "Delete anyway": skip the project's teardown commands after they failed. */
    skip_teardown: z.boolean().optional(),
  }),
  "sessions.rename": z.object({
    id: z.string(),
    display_name: z.string().trim().min(1).max(80),
  }),
  /** Silence the session's banners, sounds and pushes; it still turns unread. */
  "sessions.set_muted": z.object({
    session_id: z.string(),
    muted: z.boolean(),
  }),
  "sessions.rename_branch": z.object({
    id: z.string(),
    branch: z.string().trim().min(1),
  }),
  "sessions.make_cross_project": z.object({
    id: z.string(),
    repo_roots: z.array(z.string()).min(1),
  }),
  "sessions.set_base_branch": z.object({
    id: z.string(),
    base_branch: z.string().trim().min(1),
  }),
  /** Re-run setup for a session whose setup failed. */
  "sessions.retry_setup": z.object({ id: z.string() }),
  /** Clear a failed setup and mark the session ready. */
  "sessions.mark_ready": z.object({ id: z.string() }),
  /** Wake the session's agent on its PR's CI results, conflicts and comments, or stop. */
  "sessions.watch_pull_request": z.object({
    session_id: z.string(),
    watching: z.boolean(),
  }),
  /** Mark done (true), keep active (false), or follow the pull request again (null). */
  "sessions.settle": z.object({
    session_id: z.string(),
    settled: z.boolean().nullable(),
  }),
  /** Set its workflow status (null follows the pull request); `note` omitted keeps the note, null clears it. */
  "sessions.set_status": z.object({
    session_id: z.string(),
    status: SessionWorkflowStatus.nullable(),
    note: z.string().max(500).nullable().optional(),
  }),
  /** Remove its folder, keeping the session, once everything in it is on the remote. */
  "sessions.pause": z.object({ session_id: z.string() }),
  /** Check a paused session's branch out again and run setup. */
  "sessions.resume": z.object({ session_id: z.string() }),
  /** Archive it (hidden from the lists; paused too when everything is pushed) or restore it. */
  "sessions.archive": z.object({
    session_id: z.string(),
    archived: z.boolean(),
  }),
  /** Mark it unread (it waits under Needs you) or read, by hand. */
  "sessions.set_unread": z.object({
    session_id: z.string(),
    unread: z.boolean(),
  }),
  /** Hide until `until` (epoch ms), then notify; null brings it back now. */
  "sessions.snooze": z.object({
    session_id: z.string(),
    until: z.number().nullable(),
  }),
  "sessions.git_status": z.object({ session_id: z.string() }),
  "terminals.list": z.object({ session_id: z.string() }),
  "terminals.read": z.object({ terminal_id: z.string() }),
  "terminals.scrollback": z.object({ terminal_id: z.string() }),
  "sessions.branches": z.object({ session_id: z.string() }),
  /** What a new worktree may branch from, and what the project settings prefer. */
  "projects.base_branches": z.object({ repo_root: z.string() }),
  /** Drop a project from the host's list; its repo and worktrees stay on disk. */
  "projects.remove": z.object({ repo_root: z.string() }),
  /** Sidebar folders, shared by every client of this host. */
  /** At the top level, or inside `parent_id`. */
  "projects.create_folder": z.object({
    name: z.string().trim().min(1),
    parent_id: z.string().nullable().optional(),
  }),
  "projects.rename_folder": z.object({
    folder_id: z.string(),
    name: z.string().trim().min(1),
  }),
  /** Its projects and subfolders move up to its parent; none is removed. */
  "projects.delete_folder": z.object({ folder_id: z.string() }),
  /** Into a folder, or back to the top level with `folder_id: null`. */
  "projects.move_to_folder": z.object({
    repo_root: z.string(),
    folder_id: z.string().nullable(),
  }),
  /**
   * Into a folder (null: the top level), just before `before_repo_root`, or
   * last there when it is null.
   */
  "projects.reorder": z.object({
    repo_root: z.string(),
    folder_id: z.string().nullable(),
    before_repo_root: z.string().nullable(),
  }),
  /**
   * Into `parent_id` (null: the top level), just before `before_folder_id`
   * among its folders, or last there.
   */
  "projects.reorder_folder": z.object({
    folder_id: z.string(),
    parent_id: z.string().nullable(),
    before_folder_id: z.string().nullable(),
  }),
  /** A folder's colour and icon; null keeps the default look. */
  "projects.set_folder_appearance": z.object({
    folder_id: z.string(),
    color: ProjectColor.nullable(),
    icon: ProjectFolderIcon.nullable(),
  }),
  /** A project's badge colour; null goes back to the hash of its path. */
  "projects.set_color": z.object({
    repo_root: z.string(),
    color: ProjectColor.nullable(),
  }),
  /** Silence every session of the project's banners, sounds and pushes. */
  "projects.set_muted": z.object({
    repo_root: z.string(),
    muted: z.boolean(),
  }),
  "sessions.checkout": z.object({
    session_id: z.string(),
    branch: z.string().trim().min(1),
    /**
     * How to treat uncommitted changes. "fail" (the default) reports the
     * blockage back so the client can offer stash/discard itself.
     */
    dirty: z.enum(["fail", "stash", "discard"]).optional(),
  }),
  "sessions.create_branch": z.object({
    session_id: z.string(),
    name: z.string().trim().min(1),
    /** Ref to branch from; defaults to the current HEAD. */
    start_point: z.string().optional(),
    checkout: z.boolean().optional(),
  }),
  "sessions.delete_branch": z.object({
    session_id: z.string(),
    name: z.string().trim().min(1),
    /** `git branch -D` — needed for a branch that isn't fully merged. */
    force: z.boolean().optional(),
  }),
  /** `branch` is any ref: a local name, or `origin/x` for a remote-only one. */
  "sessions.branch_log": z.object({
    session_id: z.string(),
    branch: z.string().trim().min(1),
    count: z.number().int().positive().max(500).optional(),
  }),
  "sessions.commit_diff": z.object({
    session_id: z.string(),
    hash: z.string().regex(/^[0-9a-f]{4,64}$/i),
  }),
  "sessions.compare_branches": z.object({
    session_id: z.string(),
    left: z.string().trim().min(1),
    right: z.string().trim().min(1),
  }),
  "sessions.branch_pr_url": z.object({
    session_id: z.string(),
    branch: z.string().trim().min(1),
  }),
  /** Merge `from` into whatever is checked out. */
  "sessions.merge_branch": z.object({
    session_id: z.string(),
    from: z.string().trim().min(1),
    squash: z.boolean().optional(),
  }),
  /** Rebase whatever is checked out onto `onto`. */
  "sessions.rebase_current": z.object({
    session_id: z.string(),
    onto: z.string().trim().min(1),
  }),
  "sessions.push_branch": z.object({
    session_id: z.string(),
    branch: z.string().trim().min(1),
    remote: z.string().trim().min(1).optional(),
    set_upstream: z.boolean().optional(),
    force_with_lease: z.boolean().optional(),
  }),
  /** Pull into the checked-out branch. */
  "sessions.pull": z.object({
    session_id: z.string(),
    strategy: z.enum(["ff-only", "merge", "rebase"]),
  }),
  "sessions.rename_local_branch": z.object({
    session_id: z.string(),
    from: z.string().trim().min(1),
    to: z.string().trim().min(1),
  }),
  "sessions.pin_branch": z.object({
    session_id: z.string(),
    branch: z.string().trim().min(1),
    pinned: z.boolean(),
  }),
  "sessions.diff": z.object({
    session_id: z.string(),
    /**
     * `pull_request`: the session's pull request as pushed, base to its head
     * commit. `stack`: every layer of its branch stack; `layer`: one, `branch`.
     */
    mode: z
      .enum(["branch", "working", "turn", "pull_request", "stack", "layer"])
      .optional(),
    /** The turn, for mode "turn"; the latest when absent. */
    checkpoint_id: z.string().optional(),
    /** The stack layer, for mode "layer". */
    branch: z.string().optional(),
  }),
  "sessions.turns": z.object({ session_id: z.string() }),
  "sessions.timeline": z.object({ session_id: z.string() }),
  "sessions.line_attribution": z.object({ session_id: z.string() }),
  /** Files only, back to where the turn ended; the conversation stays. */
  "sessions.restore_turn": z.object({
    session_id: z.string(),
    checkpoint_id: z.string(),
  }),
  "sessions.undo_restore": z.object({
    session_id: z.string(),
    restore_id: z.string(),
  }),
  /**
   * Two commits to diff: a turn (the latest without `checkpoint_id`), the
   * whole branch, the whole stack, or one stack layer (`branch`), uncommitted
   * work included when the range ends at the checkout.
   */
  "sessions.diff_range": z.object({
    session_id: z.string(),
    scope: z.enum(["turn", "branch", "pull_request", "stack", "layer"]),
    checkpoint_id: z.string().optional(),
    /** The layer, for scope `layer`. */
    branch: z.string().optional(),
  }),
  "sessions.stack": z.object({ session_id: z.string() }),
  /** Marks kept on the computer, per diff mode; `branch` when omitted. */
  "sessions.viewed_files": z.object({
    session_id: z.string(),
    mode: z.enum(["branch", "working"]).optional(),
  }),
  "sessions.set_file_viewed": z.object({
    session_id: z.string(),
    mode: z.enum(["branch", "working"]).optional(),
    path: z.string().min(1),
    viewed: z.boolean(),
  }),
  "sessions.commit": z.object({
    session_id: z.string(),
    message: z.string().trim().min(1),
    /** Stage everything first. A phone has no per-file staging UI. */
    stage_all: z.boolean().optional(),
    /** Fold into the last commit instead of making a new one. */
    amend: z.boolean().optional(),
    /** Add a `Signed-off-by` trailer for the committer. */
    sign_off: z.boolean().optional(),
    /** Sign the commit with the computer's configured key. */
    sign: z.boolean().optional(),
  }),
  "sessions.draft_commit_message": z.object({
    session_id: z.string(),
    /** Draft from every uncommitted change, as a phone commits them all. */
    all_changes: z.boolean().optional(),
  }),
  "sessions.commit_identity": z.object({ session_id: z.string() }),
  "sessions.stashes": z.object({ session_id: z.string() }),
  /** Apply a stash; `drop` also removes it once applied (a pop). */
  "sessions.stash_apply": z.object({
    session_id: z.string(),
    index: z.number().int().min(0),
    drop: z.boolean().optional(),
  }),
  "sessions.stash_drop": z.object({
    session_id: z.string(),
    index: z.number().int().min(0),
  }),
  "sessions.tags": z.object({ session_id: z.string() }),
  "sessions.push": z.object({ session_id: z.string() }),
  "sessions.merge_blockers": z.object({ session_id: z.string() }),
  /** Files a merge into the base branch would conflict on. */
  "sessions.merge_conflicts": z.object({ session_id: z.string() }),
  /** Start an agent that rebases onto the base and resolves those conflicts. */
  "sessions.fix_conflicts": z.object({ session_id: z.string() }),
  "sessions.merge_base": z.object({
    session_id: z.string(),
    /** Squashing rewrites history, so the client always says which it wants. */
    strategy: z.enum(["keep", "squash"]),
  }),
  /** Rebase every session stacked on this one's stack onto its parent, and push their PRs. */
  "sessions.restack": z.object({ session_id: z.string() }),
  /** Merge the stack bottom-up, moving each session onto the landed base. */
  "sessions.land_stack": z.object({
    session_id: z.string(),
    strategy: z.enum(["keep", "squash"]),
  }),
  /** `include_shutdown` adds the devices that can be booted; older clients
   *  leave it out and see only running ones. */
  "devices.list": z.object({ include_shutdown: z.boolean().optional() }),
  "device_hosts.list": z.object({}),
  /** Start a billed EAS Simulator session on one of the host's free slots. */
  "device_hosts.start_eas_session": z.object({ host_id: z.string() }),
  /** Stop an EAS Simulator session, ending its device. */
  "device_hosts.stop_eas_session": z.object({ device_id: z.string() }),
  /** Begin streaming a device's screen; returns a stream id for binary frames. */
  "devices.watch": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
  }),
  "devices.unwatch": z.object({ device_id: z.string() }),
  /** How the device is being held; null on platforms that can't report it. */
  "devices.state": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
  }),
  "devices.set_orientation": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
    orientation: RemoteDeviceOrientation,
  }),
  /** Move the hinge of a foldable. Named pose or a raw angle in degrees. */
  "devices.set_fold": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
    pose: z.union([RemoteFoldPose, z.number()]),
  }),
  /** Shut an iOS simulator down and boot it again, resuming its stream. */
  "devices.restart": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
  }),
  /** Phones on the host's network advertising wireless debugging. */
  "devices.android_discover": z.object({}),
  /** `adb pair` with the address and 6-digit code from "Pair device with pairing code". */
  "devices.android_pair": z.object({
    address: z.string(),
    pairing_code: z.string(),
  }),
  /** `adb connect` to the address under Wireless debugging. */
  "devices.android_connect": z.object({ address: z.string() }),
  /** `adb disconnect` a phone connected over Wi-Fi. */
  "devices.android_disconnect": z.object({ serial: z.string() }),
  /** What the Device Tools panel shows; local simulators and adb devices only. */
  "devices.tool_state": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
  }),
  /** One Device Tools action (appearance, location, permissions, push…). */
  "devices.tool": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
    tool: DeviceToolRequest,
  }),
  /** A PNG of what a local simulator or Android device shows right now. */
  "devices.screenshot": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
  }),
  /** Start booting a simulator (UDID) or emulator (AVD, as listed). Returns
   *  once the boot is under way; the device list shows it come up. */
  "devices.boot": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
  }),
  /** Shut a device down. `force` confirms one an agent is using. */
  "devices.shutdown": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
    force: z.boolean().optional(),
  }),
  /** Begin streaming an embedded browser's screen; returns its stream id. */
  "browser.watch": z.object({ session_id: z.string() }),
  "browser.unwatch": z.object({ session_id: z.string() }),
  /** Take interaction on a device; `force` steals it from a live holder. */
  "devices.claim": z.object({
    device_id: z.string(),
    force: z.boolean().optional(),
  }),
  "devices.release": z.object({ device_id: z.string() }),
  "devices.claim_status": z.object({ device_id: z.string() }),
  /** Normalized [0..1] touch. event_type: 0=down, 1=move, 2=up. */
  "devices.touch": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
    // Clamp to the normalized range so a rogue value can't index off-screen.
    x: z.number().transform(clamp01),
    y: z.number().transform(clamp01),
    event_type: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  }),
  "devices.button": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
    button: z.string(),
  }),
  /** Platform-native key codes (macOS virtual for iOS, AKEYCODE for Android). */
  "devices.keyboard": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
    key_code: z.number(),
    modifiers: z.number(),
    is_down: z.boolean(),
  }),
  /**
   * Arbitrary Unicode text. Plain ASCII is typed as keys; anything else (é,
   * emoji, CJK, any text on a non-US layout) is pasted from the device's
   * clipboard. Trailing newlines press Return. `via: "clipboard"` marks a
   * paste of the client's own clipboard, for telemetry only.
   */
  "devices.text": z.object({
    device_id: z.string(),
    platform: RemotePlatform,
    text: z.string().max(100_000),
    via: z.enum(["typing", "clipboard"]).optional(),
  }),
  "automations.list": z.object({}),
  /** Every scheduled automation and duty's next run, soonest first. */
  /** `viewed`: a screen opened on it, rather than refreshing it. */
  "automations.upcoming": z.object({ viewed: z.boolean().optional() }),
  "automations.runs": z.object({
    /** Omit for every run across every automation, newest first. */
    automation_id: z.string().optional(),
    limit: z.number().int().positive().max(100).optional(),
  }),
  "automations.run": z.object({ run_id: z.string() }),
  /** Ad-hoc runs only, newest first — the Quick Run screen's history. */
  "automations.scratch_runs": z.object({
    limit: z.number().int().positive().max(100).optional(),
  }),
  "automations.get": z.object({ automation_id: z.string() }),
  "automations.sources": z.object({}),
  "automations.runners": z.object({}),
  "automations.create": z.object({ input: AutomationInput }),
  /** Every field optional: an editor sends only what it changed. */
  "automations.update": z.object({
    automation_id: z.string(),
    patch: AutomationInput.partial(),
  }),
  /** Rewrite a playbook to an instruction. Returns text; saving is separate. */
  "automations.revise_playbook": z.object({
    playbook: z.string(),
    instruction: z.string(),
    name: z.string().optional(),
  }),
  "automations.delete": z.object({ automation_id: z.string() }),
  "automations.memories": z.object({ automation_id: z.string() }),
  /** Creates or overwrites; `previous_name` renames. */
  "automations.save_memory": z.object({
    automation_id: z.string(),
    memory: RemoteAutomationMemory.omit({ updated_at: true }).extend({
      previous_name: z.string().nullable().optional(),
    }),
  }),
  "automations.delete_memory": z.object({
    automation_id: z.string(),
    name: z.string(),
  }),
  "teammates.list": z.object({}),
  "teammates.get": z.object({ teammate_id: z.string() }),
  "teammates.templates": z.object({}),
  "teammates.memories": z.object({ teammate_id: z.string() }),
  "teammates.create": z.object({ input: CreateTeammateInput }),
  /** Only the fields sent are touched. */
  "teammates.update": z.object({
    teammate_id: z.string(),
    patch: UpdateTeammateInput,
    /** Back to inheriting; a client that omits nulls says so here. */
    clear: z.array(TeammateClearableField).optional(),
  }),
  /** A rewritten soul for the editor. Nothing is saved. */
  "teammates.revise_soul": z.object({
    name: z.string(),
    soul: z.string(),
    instruction: z.string(),
  }),
  /** `keep_duties` leaves its automations behind, paused and standalone. */
  "teammates.delete": z.object({
    teammate_id: z.string(),
    keep_duties: z.boolean(),
  }),
  "teammates.save_soul": z.object({
    teammate_id: z.string(),
    soul: z.string(),
  }),
  "teammates.create_from_template": z.object({
    template_id: z.string(),
    repo_roots: z.array(z.string()),
  }),
  /**
   * Null `teammate_id` makes a new teammate named after the automation.
   * `described`: it was just drafted by "Describe it" in the New Teammate gallery.
   */
  "teammates.promote": z.object({
    automation_id: z.string(),
    teammate_id: z.string().nullable(),
    described: z.boolean().optional(),
  }),
  "teammates.add_duty": z.object({
    teammate_id: z.string(),
    input: AutomationInput,
  }),
  "teammates.remove_duty": z.object({ automation_id: z.string() }),
  "teammates.save_memory": z.object({
    teammate_id: z.string(),
    memory: RemoteAutomationMemory.omit({ updated_at: true }).extend({
      previous_name: z.string().nullable().optional(),
    }),
  }),
  "teammates.delete_memory": z.object({
    teammate_id: z.string(),
    name: z.string(),
  }),
  "teammates.threads": z.object({ teammate_id: z.string() }),
  /** No `thread_id`: the newest thread, or a new one with `fresh`. Starts or
   *  wakes its agent, so it is control. */
  "teammates.open_thread": z.object({
    teammate_id: z.string(),
    thread_id: z.string().nullish(),
    fresh: z.boolean().optional(),
  }),
  "teammates.archive_thread": z.object({ thread_id: z.string() }),
  /** Sends the stopped conversation a "continue", waking its agent first. */
  "teammates.resume_thread": z.object({ thread_id: z.string() }),
  /** Edit a reply the teammate posted to Slack, in Slack and here. */
  "teammates.edit_slack_post": z.object({
    thread_id: z.string(),
    ts: z.string(),
    text: z.string(),
  }),
  /** Delete a reply the teammate posted to Slack, in Slack and here. */
  "teammates.delete_slack_post": z.object({
    thread_id: z.string(),
    ts: z.string(),
  }),
  /** The Argus assistant's one chat, its agent started or woken. */
  "assistant.open": z.object({
    client: AssistantClient,
    surface: AssistantSurface,
  }),
  /** Leave the chat for a fresh one. */
  "assistant.reset": z.object({ client: AssistantClient }),
  /** Put back what one `update_settings` call changed. */
  "assistant.undo": z.object({ change_id: z.string() }),
  /** Start a follow line's Catch up; the line then links to the run. */
  "assistant.catch_up": z.object({ change_id: z.string() }),
  /** Every setting change in this chat, newest first, for the change cards. */
  "assistant.changes": z.object({}),
  "automations.set_enabled": z.object({
    automation_id: z.string(),
    enabled: z.boolean(),
  }),
  /** Follow a pasted Slack thread or channel, pull request, Linear issue or project. */
  "automations.follow_add": z.object({
    automation_id: z.string(),
    url: z.string().trim().min(1),
    /** Defaults to "Added by you". */
    reason: z.string().optional(),
  }),
  /** A new end for a follow; null means no end. Brings an ended follow back. */
  "automations.follow_extend": z.object({
    automation_id: z.string(),
    follow_id: z.string(),
    ends_at: z.number().nullable(),
  }),
  /** One run looking back over followed items and what was derived from them. */
  "automations.follow_catch_up": z.object({
    automation_id: z.string(),
    follow_ids: z.array(z.string()).min(1),
  }),
  /** Stop following an item and whatever was derived from it. */
  "automations.follow_remove": z.object({
    automation_id: z.string(),
    follow_id: z.string(),
  }),
  /** A new webhook secret, replacing the old one. */
  "automations.rotate_webhook": z.object({ automation_id: z.string() }),
  "automations.run_now": z.object({ automation_id: z.string() }),
  /** Run a playbook once, with nothing saved behind it. */
  "automations.run_scratch": z.object({
    name: z.string().optional(),
    playbook: z.string().trim().min(1),
    repo_roots: z.array(z.string()),
    source_ids: z.array(z.string()),
    model: z.string().nullable(),
    guardrails: RemoteAutomationGuardrails,
  }),
  /** Promote a quick run into a real automation, prefilled from the run. */
  "automations.save_scratch_run": z.object({
    run_id: z.string(),
    name: z.string().optional(),
    description: z.string().optional(),
    enabled: z.boolean().optional(),
  }),
  "automations.cancel_run": z.object({ run_id: z.string() }),
  /** Its record, report and the proposals it raised, for good. */
  "automations.delete_run": z.object({ run_id: z.string() }),
  "automations.calibration": z.object({ automation_id: z.string() }),
  /** A draft from a sentence, for the editor to review. Nothing is saved. */
  "automations.draft": z.object({
    description: z.string().trim().min(1),
    timezone: z.string().optional(),
  }),
  "automations.default_autonomy": z.object({}),
  "automations.set_default_autonomy": z.object({
    autonomy: z.enum(["auto_merge", "draft", "pr", "propose"]).nullable(),
  }),
  "automations.mark_run_read": z.object({ run_id: z.string() }),
  "worktrees.cleanup_preview": z.object({}),
  "worktrees.cleanup_run": z.object({}),
  "worktrees.set_cleanup_policy": WorktreeCleanupPolicy,
  "disk.usage": z.object({}),
  "disk.reclaim": z.object({ categories: z.array(DiskCategory).optional() }),
  "disk.set_policy": DiskCleanupPolicy,
  "automations.run_feedback": z.object({
    run_id: z.string(),
    note: z.string(),
    /** Let the turn withdraw or supersede proposals. Off adds only. */
    allow_clearing: z.boolean().optional(),
  }),
  "blueprints.list": z.object({}),
  "blueprints.create": z.object({ input: CreateBlueprintInput }),
  "blueprints.update": z.object({
    blueprint_id: z.string(),
    patch: UpdateBlueprintInput,
  }),
  "blueprints.delete": z.object({ blueprint_id: z.string() }),
  /** Returns once the run record exists; poll `blueprints.runs` for its steps. */
  "blueprints.create_project": z.object({
    input: CreateProjectFromBlueprintInput,
  }),
  "blueprints.runs": z.object({ blueprint_id: z.string().optional() }),
  /** A draft read from existing projects, for the editor. Nothing is saved. */
  "blueprints.draft": z.object({ paths: z.array(z.string()).min(1) }),
  /** Instructions rewritten to a note, for the editor. Nothing is saved. */
  "blueprints.revise": z.object({ input: ReviseBlueprintInput }),
  /** This computer's custom widgets with their last values. */
  "widgets.list": z.object({}),
  "widgets.templates": z.object({}),
  /** Run its data source now. */
  "widgets.refresh": z.object({ widget_id: z.string() }),
  "widgets.delete": z.object({ widget_id: z.string() }),
  /**
   * Open the Assistant with a building prompt in its composer, not sent:
   * a template's, a blank one, or one about an existing widget.
   */
  "widgets.compose": z.object({
    client: AssistantClient,
    intent: WidgetComposeIntent,
    template_id: z.string().optional(),
    widget_id: z.string().optional(),
  }),
  /** Clone a repository into a new project on the host. */
  "projects.clone_defaults": z.object({}),
  "projects.clone_preview": z.object({ input: ClonePreviewInput }),
  /** Returns once started; `projects.clone` events carry its progress. */
  "projects.clone": z.object({ input: StartCloneInput }),
  /** Stops the clone and removes the partial folder. */
  "projects.clone_cancel": z.object({ clone_id: z.string() }),
  "projects.clones": z.object({}),
  /** Every skill folder on the computer: the runners' user folders and each project's. */
  "skills.list": z.object({}),
  /** Stops at `exists` unless `overwrite`, so the client can confirm replacing it. */
  "skills.install": z.object({ input: SkillInstallInput }),
  /** Fetches the recorded source again. */
  "skills.update": z.object({ path: z.string() }),
  "skills.remove": z.object({ path: z.string() }),
  /** Publishes it as a gist or a GitHub repository through the computer's `gh`. */
  "skills.share": z.object({ input: SkillShareInput }),
  "integrations.list": z.object({}),
  /** The key goes to the computer's secret store once the service accepts
   *  it; no answer ever carries it back. */
  "integrations.connect_key": z.object({ id: IntegrationId, key: z.string() }),
  "integrations.disconnect": z.object({ id: IntegrationId }),
  "slack.status": z.object({}),
  /** The app manifest to create the Slack app from; nothing secret in it. */
  "slack.manifest": z.object({}),
  /** Checked with Slack, then encrypted on the computer. */
  "slack.connect": z.object({ bot_token: z.string(), app_token: z.string() }),
  "slack.disconnect": z.object({ team_id: z.string() }),
  /** Teammate or project session for untagged messages; a null teammate is the front desk. */
  "slack.set_untagged_route": z.object({
    team_id: z.string(),
    route: SlackUntaggedRoute,
    teammate_id: z.string().nullable(),
  }),
  /** No query: the connected user's open issues in `scope`, newest first. */
  "linear.issues": z.object({
    query: z.string().max(500).optional(),
    /** Ignored with a query; omitted is `assigned`. */
    scope: LinearIssueScope.optional(),
    limit: z.number().int().min(1).max(100).optional(),
  }),
  /** `ENG-123` or a Linear URL. */
  "linear.issue": z.object({ ref: z.string().trim().min(1).max(500) }),
  "linear.update_issue": z.object({
    issue_id: z.string(),
    state_id: z.string().optional(),
    priority: z.number().int().min(0).max(4).optional(),
  }),
  "linear.comment": z.object({
    issue_id: z.string(),
    body: z.string().trim().min(1),
    /** Replies in that comment's thread. */
    parent_id: z.string().optional(),
  }),
  /** A Figma frame link, `node-id` and all. */
  "figma.frame_details": z.object({ url: z.string().trim().min(1).max(2000) }),
  /** The frame against a screenshot of one of the computer's devices. */
  "design.compare": z.object({
    url: z.string().trim().min(1).max(2000),
    platform: z.enum(["android", "ios"]),
    device_key: z.string().min(1).max(200),
  }),
  /** Open issues in the project's GitHub repo; no query is the ones assigned to you. */
  "github.issues": z.object({
    repo_root: z.string(),
    query: z.string().max(500).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  }),
  "github.pull_requests": z.object({
    /** Omit for every registered project. */
    repo_roots: z.array(z.string()).optional(),
  }),
  "github.pull_request": z.object({
    /** `owner/repo`. */
    repo: RepoSlug,
    number: z.number().int().positive(),
  }),
  /** Addressed by session: the branch and its base are the host's to know. */
  "github.create_pull_request": z.object({
    session_id: z.string(),
    title: z.string().trim().min(1),
    body: z.string(),
    draft: z.boolean().optional(),
  }),
  /** The session's repo template, to start a new PR's description from. */
  "github.pull_request_template": z.object({ session_id: z.string() }),
  /** Claude fills the description from the session's commits and diff. */
  "github.fill_pull_request": z.object({
    session_id: z.string(),
    title: z.string().trim().min(1),
  }),
  "github.merge_pull_request": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
    strategy: z.enum(["merge", "rebase", "squash"]),
    /** Merge past branch protection (`gh pr merge --admin`). */
    bypass: z.boolean().optional(),
  }),
  "github.comment_pull_request": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
    body: z.string().trim().min(1),
  }),
  /** The unified diff, as GitHub serves it. */
  "github.pull_request_diff": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
  }),
  /** GitHub's own Viewed marks, as the computer's `gh` user. */
  "github.pull_request_viewed_files": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
  }),
  "github.set_pull_request_file_viewed": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
    path: z.string().min(1),
    viewed: z.boolean(),
  }),
  "github.close_pull_request": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
  }),
  "github.reopen_pull_request": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
  }),
  /** Out of draft. */
  "github.ready_pull_request": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
  }),
  /** Replaces the description with `body` (markdown). */
  "github.edit_pull_request_body": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
    body: z.string(),
  }),
  /** The merged head branch, off the remote. */
  "github.delete_pull_request_branch": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
  }),
  /** Adds the `gh` user's reaction, or takes it away when `reacted`. */
  "github.toggle_pull_request_reaction": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
    /** The pull request's `node_id`, or a comment's `id`. */
    subject_id: z.string().min(1),
    content: z.enum([
      "THUMBS_UP",
      "THUMBS_DOWN",
      "LAUGH",
      "HOORAY",
      "CONFUSED",
      "HEART",
      "ROCKET",
      "EYES",
    ]),
    reacted: z.boolean(),
  }),
  /** A session on the head branch, with an agent asked to merge the base in and resolve the conflicts. */
  "github.resolve_pull_request_conflicts": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
  }),
  /** Records a look, so the next one's `last_visited_at` marks what's new. */
  "github.mark_pull_request_visited": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
  }),
  /** A review with inline comments, posted as one; `COMMENT` approves nothing. */
  "github.review_pull_request": z.object({
    repo: RepoSlug,
    number: z.number().int().positive(),
    event: z.enum(["COMMENT", "APPROVE", "REQUEST_CHANGES"]),
    body: z.string(),
    comments: z.array(RemotePullRequestReviewComment),
  }),
  /** GitHub Actions of the session's repo (its `origin` on GitHub). */
  /**
   * A run's live chat card, by `owner/repo` rather than a session, so a run in any
   * repository `gh` can read shows; `session_id` is the transcript's, preferred to open it in,
   * and names the repository when `repo` is absent (a watched `gh run watch <id>`).
   */
  "actions.run_card": z.object({
    repo: GithubRepoSlug.optional(),
    run_id: z.number().int().positive(),
    session_id: z.string().optional(),
    source: CiCardSource,
  }),
  /**
   * A GitHub pull request's checks on its head commit, as the run card's rows. Without
   * `repo` the session's repository; without `number` the session branch's pull request.
   */
  "actions.checks_card": z.object({
    repo: GithubRepoSlug.optional(),
    number: z.number().int().positive().optional(),
    session_id: z.string().optional(),
    source: CiCardSource,
  }),
  "actions.workflows": z.object({ session_id: z.string() }),
  "actions.runs": z.object({ session_id: z.string(), query: CiRunQuery }),
  "actions.run": z.object({
    session_id: z.string(),
    run_id: z.number().int().positive(),
  }),
  /** The latest attempt's jobs, steps included. */
  "actions.jobs": z.object({
    session_id: z.string(),
    run_id: z.number().int().positive(),
  }),
  "actions.annotations": z.object({
    session_id: z.string(),
    job_id: z.number().int().positive(),
  }),
  /** Plain text, capped to its tail; only there once the job has finished. */
  "actions.job_log": z.object({
    session_id: z.string(),
    job_id: z.number().int().positive(),
  }),
  "actions.artifacts": z.object({
    session_id: z.string(),
    run_id: z.number().int().positive(),
  }),
  /** An artifact's zip, 8 MB at most; bigger ones are opened on GitHub. */
  "actions.artifact_download": z.object({
    session_id: z.string(),
    artifact_id: z.number().int().positive(),
  }),
  /** The `workflow_dispatch` inputs a workflow asks for at `ref`. */
  "actions.dispatch_form": z.object({
    session_id: z.string(),
    path: z.string().min(1).max(500),
    ref: z.string().min(1).max(255),
  }),
  "actions.rerun": z.object({
    session_id: z.string(),
    run_id: z.number().int().positive(),
    /** Only the failed jobs and those depending on them. */
    failed_only: z.boolean().optional(),
  }),
  "actions.cancel": z.object({
    session_id: z.string(),
    run_id: z.number().int().positive(),
  }),
  /** A workflow's definition at `ref`, to read the inputs it asks for. */
  "actions.workflow_file": z.object({
    session_id: z.string(),
    path: z.string().min(1).max(500),
    ref: z.string().min(1).max(255),
  }),
  "actions.dispatch": z.object({
    session_id: z.string(),
    workflow_id: z.number().int().positive(),
    ref: z.string().min(1).max(255),
    inputs: z.record(z.string(), z.string()).optional(),
  }),
  /** A session's guide (its branch plus uncommitted work), or a pull request's. */
  "review_guides.get": ReviewGuideTarget,
  /** Starts writing one in the background; `get` follows it. A no-op while one is being written. */
  "review_guides.generate": ReviewGuideTarget.extend({
    /** Rewrite it even when one exists for this head. */
    force: z.boolean().optional(),
  }),
  /** A read-only agent answers a question about one stop, in the guide's checkout. */
  "review_guides.ask": ReviewGuideTarget.extend({
    stop_id: z.string(),
    question: z.string().trim().min(1).max(4000),
  }),
  "proposals.list": z.object({
    /** Omit for everything; the inbox asks for `pending`. */
    status: RemoteProposalStatus.optional(),
    limit: z.number().int().positive().max(100).optional(),
  }),
  "proposals.accept": z.object({
    proposal_id: z.string(),
    /** Added to the agent's brief, as the desktop's "start with a note". */
    note: z.string().optional(),
  }),
  "proposals.get": z.object({ proposal_id: z.string() }),
  /** Ask the automation to rework it; the next run supersedes it. */
  "proposals.request_revision": z.object({
    proposal_id: z.string(),
    note: z.string().trim().min(1),
  }),
  /** Carry out a cleanup proposal's button. Destructive, so `control`-gated. */
  "proposals.perform_cleanup": z.object({ proposal_id: z.string() }),
  /** What a `delete_paths` button would delete now, measured. Deletes nothing. */
  "proposals.cleanup_preview": z.object({ proposal_id: z.string() }),
  "proposals.dismiss": z.object({
    proposal_id: z.string(),
    /** Kept verbatim — it is what teaches the automation. */
    reason: z.string().optional(),
  }),
  /** Mark it done: the user handled what it asked, outside Argus. */
  "proposals.resolve": z.object({
    proposal_id: z.string(),
    /** What they did, kept verbatim. */
    note: z.string().optional(),
  }),
  "claude_accounts.list": z.object({}),
  /** `refresh` re-asks every CLI instead of reading the host's cache. */
  "runners.accounts": z.object({ refresh: z.boolean().optional() }),
  /** The ACP Registry's agents; `refresh` waits for the network instead of the cache. */
  "runners.registry": z.object({ refresh: z.boolean().optional() }),
  /** Add a registry agent as a runner; a binary keeps installing after this answers. */
  "runners.registry_add": z.object({ id: z.string() }),
  "runners.registry_update": z.object({ id: z.string() }),
  "runners.registry_remove": z.object({ id: z.string() }),
  "runner_updates.get": z.object({ refresh: z.boolean().optional() }),
  "runner_updates.update": z.object({ runner_id: z.string() }),
  /** No `runner_id` dismisses every row the card shows. */
  "runner_updates.dismiss": z.object({ runner_id: z.string().optional() }),
  "usage.limits": z.object({ refresh: z.boolean().optional() }),
  "usage.summary": z.object({ range: UsageRange }),
  "usage.prices": z.object({}),
  "usage.set_prices": z.object({ overrides: z.array(UsagePriceOverride) }),
  "usage.model_filter": z.object({}),
  /** Null counts every model again. */
  "usage.set_model_filter": z.object({ filter: UsageModelFilter.nullable() }),
  "star_prompt.get": z.object({}),
  /** `client` is the app answering, for telemetry. */
  "star_prompt.respond": z.object({
    action: StarPromptAction,
    client: StarPromptClient,
  }),
  "claude_accounts.set_active": z.object({ id: z.string() }),
  "claude_accounts.add": z.object({
    use_console: z.boolean().optional(),
  }),
  "claude_accounts.remove": z.object({ id: z.string() }),
  "claude_accounts.rename": z.object({ id: z.string(), label: z.string() }),
  /** Re-authenticate an account already in the list, instead of adding one. */
  "claude_accounts.login_start": z.object({
    account_id: z.string().optional(),
    use_console: z.boolean().optional(),
  }),
  "claude_accounts.login_cancel": z.object({}),
  "claude_accounts.login_submit_code": z.object({ code: z.string() }),
  "claude_accounts.login_status": z.object({}),
} as const;

// --- Result payloads per method --------------------------------------------

export const MethodResult = {
  "host.endpoints": z.object({ endpoints: z.array(RemoteEndpoint) }),
  "host.ping": z.object({}),
  "account.status": z.object({
    linked: z.boolean(),
    /** sha256 hex of the account id — enough to compare, nothing to look up. */
    account_id_hash: z.string().nullable(),
    head_seq: z.number().int().nullable(),
  }),
  "account.request_link": z.object({ user_code: z.string() }),
  /** The host's head after applying; `applied` counts entries that were new. */
  "account.sync": z.object({
    head_seq: z.number().int().nullable(),
    applied: z.number().int(),
  }),
  "projects.list": z.object({
    projects: z.array(RemoteProject),
    /** Sidebar folders in order; absent from older hosts. */
    folders: z.array(ProjectFolder).optional(),
    /** Takes `projects.set_folder_appearance` and `projects.set_color`; absent from older hosts. */
    project_looks: z.boolean().optional(),
  }),
  "sessions.list": z.object({ sessions: z.array(RemoteSession) }),
  "sessions.viewing": z.object({}),
  "sessions.start_options": z.object({
    capabilities: RemoteAgentCapabilities,
  }),
  "scratch_pads.list": z.object({ sessions: z.array(RemoteSession) }),
  "agents.list": z.object({ agents: z.array(RemoteAgentStatus) }),
  "agents.status": z.object({ agent: RemoteAgentStatus }),
  "agents.vitals": z.object({ vitals: RemoteAgentVitals }),
  /** `servers` is null when the agent's CLI can't report MCP status. */
  "agents.mcp_status": z.object({
    servers: z.array(RemoteMcpServerStatus).nullable(),
    /** The Claude account the agent's process runs as. */
    account_id: z.string().nullable().optional(),
  }),
  "agents.mcp_server": z.object({
    /** The page to sign in on; null when there's nothing to open. */
    auth_url: z.string().nullable(),
    /** The agent finishes the sign-in itself; false means reconnect once done (claude.ai connectors). */
    callback_expected: z.boolean(),
  }),
  "agents.transcript": z.object({
    messages: z.array(RemoteMessage),
    next_after: z.number().int().nonnegative().nullable(),
    /** Cursor to fetch the page of older messages, or null at the start. */
    prev_before: z.number().int().nonnegative().nullable().optional(),
    /** Total message count in the transcript (for pagination math). */
    total: z.number().int().nonnegative().optional(),
    /** Conversation-level task list (ordered), null when none/dismissed. */
    tasks: z.array(RemoteTask).nullable().optional(),
    /** Latest todo list, null when none/dismissed. */
    todos: z.array(RemoteTodo).nullable().optional(),
    /** Replies suggested once the last turn ended. Absent on older hosts. */
    follow_ups: z.array(z.string()).optional(),
    /** Model driving the conversation, if known. */
    model: z.string().nullable().optional(),
    /** Name of the tool currently executing, if any. */
    pending_tool_name: z.string().nullable().optional(),
    /** Line the page up with `agent.transcript` deltas. Absent on older hosts. */
    epoch: z.string().optional(),
    revision: z.number().int().nonnegative().optional(),
  }),
  "agents.image": z.object({
    /** Base64-encoded image bytes (no data-URL prefix). */
    data: z.string(),
    media_type: z.string(),
  }),
  "agents.stopped": z.object({ agents: z.array(RemoteStoppedAgent) }),
  "agents.stopped_transcript": z.object({
    messages: z.array(RemoteMessage),
    next_after: z.number().int().nonnegative().nullable(),
    prev_before: z.number().int().nonnegative().nullable().optional(),
    total: z.number().int().nonnegative().optional(),
    model: z.string().nullable().optional(),
  }),
  "agents.stopped_image": z.object({
    data: z.string(),
    media_type: z.string(),
  }),
  "agents.chat_image": ChatImageChunk,
  "agents.local_image": LocalImageChunk,
  /** Saved chats that match, by history id; message matches are capped per chat. */
  "agents.history_search": z.object({
    results: z.array(
      z.object({
        history_id: z.string(),
        message_matches: z.array(
          z.object({
            role: z.enum(["assistant", "system", "user"]),
            snippet: z.string(),
            /** UTF-16 offsets of the hit within `snippet`. */
            match_start: z.number().int().nonnegative(),
            match_end: z.number().int().nonnegative(),
          }),
        ),
      }),
    ),
  }),
  "agents.history_delete": z.object({ accepted: z.boolean() }),
  "agents.export": z.object({ file_name: z.string(), content: z.string() }),
  "permission.respond": z.object({
    accepted: z.boolean(),
    /** The rule an `always_allow` added. Absent from hosts that predate it. */
    allow_rule: z.string().optional(),
  }),
  "secret.respond": z.object({ accepted: z.boolean() }),
  "device.rename": z.object({ accepted: z.boolean() }),
  "device.capabilities": z.object({
    capabilities: z.array(z.string()),
    /** Absent from hosts that predate it: treat as a Mac. */
    host: HostFeatures.optional(),
  }),
  "device.push_info": z.object({
    /** True when at least one push provider is usable. */
    configured: z.boolean(),
    /** Whether the user enabled background push on the desktop at all. */
    enabled: z.boolean(),
    /** VAPID application-server key for `PushManager.subscribe`, base64url. */
    vapid_public_key: z.string().nullable(),
    /**
     * Where native clients register their relay auth key, or null when this
     * desktop has its own APNs/FCM credentials and pushes Apple/Google direct.
     */
    relay_url: z.string().nullable(),
  }),
  "device.register_push": z.object({
    accepted: z.boolean(),
    /** False when the desktop has no push credentials configured yet. */
    configured: z.boolean(),
  }),
  "device.unregister_push": z.object({ accepted: z.boolean() }),
  "device.set_notifications": z.object({ accepted: z.boolean() }),
  "live_activity.snapshot": z.object({ snapshot: RemoteLiveActivitySnapshot }),
  "live_activity.register": z.object({
    accepted: z.boolean(),
    /** False when background push is off on this host, so nothing will arrive. */
    enabled: z.boolean(),
  }),
  "live_activity.unregister": z.object({ accepted: z.boolean() }),
  "agents.capabilities": z.object({ capabilities: RemoteAgentCapabilities }),
  "agents.send": z.object({
    accepted: z.boolean(),
    /** True when the agent was mid-turn, so the host parked it on the queue. */
    queued: z.boolean().optional(),
  }),
  "agents.interrupt": z.object({ accepted: z.boolean() }),
  "agents.dismiss_limit_resume": z.object({ accepted: z.boolean() }),
  "agents.limit_handoff": z.object({
    accounts: z.array(LimitHandoffAccount),
  }),
  "agents.handoff_to_account": z.object({ accepted: z.boolean() }),
  "agents.stop": z.object({ accepted: z.boolean() }),
  "agents.set_title": z.object({ accepted: z.boolean() }),
  "agents.set_model": z.object({ accepted: z.boolean() }),
  "agents.set_claude_account": z.object({ accepted: z.boolean() }),
  "agents.set_permission_mode": z.object({ accepted: z.boolean() }),
  "agents.set_effort": z.object({ accepted: z.boolean() }),
  "agents.set_pinned": z.object({ pinned: z.boolean() }),
  "agents.spawn": z.object({ agent: RemoteAgentStatus }),
  "agents.queue_list": z.object({
    messages: z.array(RemoteQueuedMessage),
  }),
  "agents.queue_add": z.object({ message: RemoteQueuedMessage }),
  "agents.queue_remove": z.object({ accepted: z.boolean() }),
  "agents.queue_update": z.object({ accepted: z.boolean() }),
  /** `mid_turn`: the agent was busy, so the message joined its running turn. */
  "agents.queue_send_now": z.object({ mid_turn: z.boolean() }),
  "agents.draft_get": z.object({ draft: ComposerDraft }),
  "agents.draft_set_text": z.object({ draft: ComposerDraft }),
  "agents.draft_add_images": z.object({ draft: ComposerDraft }),
  "agents.draft_remove_image": z.object({ draft: ComposerDraft }),
  "agents.draft_set_image_edits": z.object({ draft: ComposerDraft }),
  "agents.draft_set_elements": z.object({ draft: ComposerDraft }),
  "agents.draft_clear": z.object({ accepted: z.boolean() }),
  "agents.rewind": z.object({ accepted: z.boolean() }),
  "agents.fork": z.object({ session_id: z.string(), agent: RemoteAgentStatus }),
  "agents.resume": z.object({ agent: RemoteAgentStatus }),
  "agents.continue_on_runner": z.object({ agent: RemoteAgentStatus }),
  /** `deferred`: it happens once the reply in progress finishes. */
  "agents.switch_runner": z.object({ deferred: z.boolean() }),
  /** `agent` is null for a new session: it starts once setup has finished. */
  "agents.transfer": z.object({
    session_id: z.string(),
    agent: RemoteAgentStatus.nullable(),
  }),
  "agents.ask_side": z.object({ answer: z.string() }),
  "sessions.create": z.object({ session: RemoteSession }),
  "sessions.create_compare": z.object({
    group_id: z.string(),
    sessions: z.array(RemoteSession),
  }),
  "sessions.compare": z.object({ slots: z.array(RemoteCompareSlot) }),
  "sessions.compare_screenshot": z.object({
    /** Base64 PNG; null when nothing is on screen. */
    image: z.string().nullable(),
    source: z.enum(["browser", "simulator"]).nullable(),
  }),
  "sessions.keep_compare": z.object({
    pull_request_url: z.string().nullable(),
    /** Slots deleted; the ones that refused stay put. */
    deleted: z.number().int().nonnegative(),
  }),
  "scratch_pads.create": z.object({ session: RemoteSession }),
  "triage.start": z.object({
    session: RemoteSession,
    agent: RemoteAgentStatus,
  }),
  "sessions.files": z.object({ files: z.array(z.string()) }),
  "files.read": CodeFile,
  /** Null when the tool ships no app or MCP Apps are off. */
  "mcp.app_for_tool": McpAppResource.nullable(),
  "files.read_bytes": z.object({
    /** Base64. */
    data: z.string(),
    size: z.number().int(),
  }),
  "files.read_range": CodeFileRange,
  "files.search": z.object({ search_id: z.string() }),
  "files.search_cancel": z.object({ accepted: z.boolean() }),
  "sessions.resolve_mention_path": RemoteMentionPathResult,
  "sessions.upload_attachment": z.object({
    /** Absolute, on the host. */
    path: z.string(),
    /** From the worktree root: what the message mentions. */
    relative_path: z.string(),
    name: z.string(),
    size: z.number().int(),
  }),
  "sessions.delete": z.object({ accepted: z.boolean() }),
  "sessions.rename": z.object({ accepted: z.boolean() }),
  "sessions.set_muted": z.object({ accepted: z.boolean() }),
  "sessions.rename_branch": z.object({ accepted: z.boolean() }),
  "sessions.make_cross_project": z.object({
    session: RemoteSession,
    failed: z.array(z.object({ repo_root: z.string(), error: z.string() })),
  }),
  "sessions.set_base_branch": z.object({ accepted: z.boolean() }),
  "sessions.retry_setup": z.object({ accepted: z.boolean() }),
  "sessions.mark_ready": z.object({ accepted: z.boolean() }),
  "sessions.watch_pull_request": z.object({ watching: z.boolean() }),
  "sessions.settle": z.object({ accepted: z.boolean() }),
  "sessions.set_status": z.object({ accepted: z.boolean() }),
  "sessions.set_unread": z.object({ accepted: z.boolean() }),
  "sessions.pause": PauseSessionResult,
  "sessions.resume": z.object({ accepted: z.boolean() }),
  "sessions.archive": z.object({ accepted: z.boolean() }),
  "sessions.snooze": z.object({ accepted: z.boolean() }),
  "sessions.git_status": z.object({ status: RemoteGitStatus }),
  "terminals.list": z.object({ terminals: z.array(RemoteTerminal) }),
  "terminals.read": RemoteTerminalOutput,
  /** Base64 of the output broadcast so far; `terminal.data` events sequenced
   *  after this response carry exactly what it doesn't. */
  "terminals.scrollback": z.object({
    data: z.string(),
    truncated: z.boolean(),
    exit_code: z.number().int().nullable(),
  }),
  "sessions.branches": z.object({ branches: z.array(RemoteGitBranch) }),
  "projects.remove": z.object({ accepted: z.boolean() }),
  "projects.create_folder": z.object({ folder: ProjectFolder }),
  "projects.rename_folder": z.object({ accepted: z.boolean() }),
  "projects.delete_folder": z.object({ accepted: z.boolean() }),
  "projects.move_to_folder": z.object({ accepted: z.boolean() }),
  "projects.reorder": z.object({ accepted: z.boolean() }),
  "projects.reorder_folder": z.object({ accepted: z.boolean() }),
  "projects.set_folder_appearance": z.object({ accepted: z.boolean() }),
  "projects.set_color": z.object({ accepted: z.boolean() }),
  "projects.set_muted": z.object({ accepted: z.boolean() }),
  "projects.base_branches": z.object({
    local: z.array(z.string()),
    /** Every `origin/<name>` ref, including names that also exist locally. */
    origin_refs: z.array(z.string()),
    protected_branches: z.array(z.string()),
    default_base_branch: z.string().nullable(),
  }),
  "sessions.checkout": z.object({
    accepted: z.boolean(),
    /** Set when the checkout was refused because the tree is dirty. */
    blocked_by: z.literal("dirty").optional(),
  }),
  "sessions.create_branch": z.object({ accepted: z.boolean() }),
  "sessions.delete_branch": z.object({
    accepted: z.boolean(),
    /** Set when the branch has commits that aren't merged anywhere. */
    blocked_by: z.literal("unmerged").optional(),
  }),
  "sessions.branch_log": z.object({ commits: z.array(RemoteCommit) }),
  "sessions.commit_diff": z.object({ diff: z.string() }),
  "sessions.compare_branches": RemoteBranchCompare,
  "sessions.branch_pr_url": z.object({ url: z.string().nullable() }),
  "sessions.merge_branch": z.object({ accepted: z.boolean() }),
  "sessions.rebase_current": z.object({ accepted: z.boolean() }),
  /** Git's own output, for the phone to show. */
  "sessions.push_branch": z.object({ output: z.string() }),
  "sessions.pull": z.object({ output: z.string() }),
  "sessions.rename_local_branch": z.object({ accepted: z.boolean() }),
  "sessions.pin_branch": z.object({ pinned: z.array(z.string()) }),
  "sessions.diff": z.object({
    diff: z.string(),
    base_branch: z.string().nullable().optional(),
    /** Mode `pull_request`: the pushed head it ends at, and whether the worktree has moved past it. */
    head_sha: z.string().optional(),
    moved: z.boolean().optional(),
  }),
  /** Only the marked files; the rest are unviewed. */
  "sessions.viewed_files": z.object({ files: z.array(RemoteViewedFile) }),
  "sessions.set_file_viewed": z.object({ files: z.array(RemoteViewedFile) }),
  "sessions.turns": z.object({ turns: z.array(RemoteSessionTurn) }),
  /** Null when the session's branch stands alone. */
  "sessions.stack": z.object({ stack: SessionStack.nullable() }),
  /** Turns oldest first; `busy` while an agent in the session works. */
  "sessions.timeline": z.object({
    turns: z.array(RemoteTimelineTurn),
    restores: z.array(RemoteTimelineRestore),
    busy: z.boolean(),
  }),
  /** Agent-written and human-edited lines of the session's files, as they are now. */
  "sessions.line_attribution": LineAttribution,
  "sessions.restore_turn": z.object({ restore: RemoteTimelineRestore }),
  "sessions.undo_restore": z.object({ ok: z.literal(true) }),
  /** `moved`, for scope `pull_request`: the worktree no longer matches the pushed head `to`. */
  "sessions.diff_range": z.object({
    from: z.string(),
    to: z.string(),
    moved: z.boolean().optional(),
  }),
  /** Git's own output, so a refusal reads the same as it does in a terminal. */
  "sessions.commit": z.object({ output: z.string() }),
  "sessions.draft_commit_message": z.object({
    subject: z.string(),
    body: z.string(),
  }),
  /** Who a commit is authored as; empty strings when git has no identity. */
  "sessions.commit_identity": z.object({
    name: z.string(),
    email: z.string(),
    /** A signing key is configured, so `sign` can work. */
    can_sign: z.boolean(),
  }),
  "sessions.stashes": z.object({ stashes: z.array(GitStashEntry) }),
  /** Git's own output, so a conflicting apply reads as it does in a terminal. */
  "sessions.stash_apply": z.object({ output: z.string() }),
  "sessions.stash_drop": z.object({ output: z.string() }),
  "sessions.tags": z.object({ tags: z.array(GitTag) }),
  "sessions.push": z.object({
    branch: z.string(),
    remote: z.string(),
    /** GitHub's "create a PR" link, when the push printed one. */
    pr_url: z.string().nullable(),
  }),
  /** Empty means the merge would go through. */
  "sessions.merge_blockers": z.object({ blockers: z.array(z.string()) }),
  "sessions.merge_conflicts": z.object({ files: z.array(z.string()) }),
  "sessions.fix_conflicts": z.object({ agent_id: z.string() }),
  "sessions.merge_base": z.object({ accepted: z.boolean() }),
  "sessions.restack": RestackResult,
  "sessions.land_stack": LandStackResult,
  "devices.list": z.object({ devices: z.array(RemoteDevice) }),
  "device_hosts.list": z.object({ hosts: z.array(RemoteDeviceHost) }),
  "device_hosts.start_eas_session": z.object({ device_id: z.string() }),
  "device_hosts.stop_eas_session": z.object({ accepted: z.boolean() }),
  "devices.watch": z.object({ stream_id: z.number().int().nonnegative() }),
  "devices.unwatch": z.object({ accepted: z.boolean() }),
  "devices.state": z.object({ state: RemoteDeviceState.nullable() }),
  "devices.set_orientation": z.object({ state: RemoteDeviceState.nullable() }),
  "devices.set_fold": z.object({ state: RemoteDeviceState.nullable() }),
  /** The state after the boot; still blocked when DeviceHub is running. */
  "devices.restart": z.object({ state: RemoteDeviceState.nullable() }),
  "devices.android_discover": AndroidWirelessDiscovery,
  "devices.android_pair": z.object({ accepted: z.boolean() }),
  /** The serial the phone gets in the device list. */
  "devices.android_connect": z.object({ serial: z.string() }),
  "devices.android_disconnect": z.object({ accepted: z.boolean() }),
  "devices.tool_state": z.object({ state: DeviceToolState }),
  "devices.tool": z.object({ state: DeviceToolState }),
  /** Base64 PNG. */
  "devices.screenshot": z.object({ png: z.string() }),
  "devices.boot": z.object({ accepted: z.boolean() }),
  "devices.shutdown": z.object({ accepted: z.boolean() }),
  "browser.watch": z.object({ stream_id: z.number().int().nonnegative() }),
  "browser.unwatch": z.object({ accepted: z.boolean() }),
  /** `holder` is the incumbent when `granted` is false. */
  "devices.claim": z.object({
    granted: z.boolean(),
    holder: RemoteDeviceClaim.nullable(),
  }),
  "devices.release": z.object({ accepted: z.boolean() }),
  "devices.claim_status": z.object({
    holder: RemoteDeviceClaim.nullable(),
    /** The asking connection's own id — the only way a client learns it. */
    connection_id: z.string(),
  }),
  "devices.touch": z.object({ accepted: z.boolean() }),
  "devices.button": z.object({ accepted: z.boolean() }),
  "devices.keyboard": z.object({ accepted: z.boolean() }),
  "devices.text": z.object({ accepted: z.boolean() }),
  "automations.list": z.object({ automations: z.array(RemoteAutomation) }),
  "automations.upcoming": z.object({ runs: z.array(UpcomingRun) }),
  "automations.runs": z.object({ runs: z.array(RemoteAutomationRun) }),
  "automations.scratch_runs": z.object({ runs: z.array(RemoteAutomationRun) }),
  "automations.run": z.object({
    run: RemoteAutomationRun,
    /** Structured blocks when the run emitted them, else null. */
    report_blocks: z.array(ReportBlock).nullable(),
    /** The agent's final message. Null while the run is still going. */
    report_markdown: z.string().nullable(),
    /** What the user pushed back on after reading it, oldest first. */
    feedback: z.array(RemoteRunFeedback),
  }),
  "automations.get": z.object({ automation: RemoteAutomationDetail }),
  "automations.sources": z.object({ sources: z.array(RemoteSignalSource) }),
  "automations.runners": z.object({ runners: z.array(RemoteRunner) }),
  /** Both shapes back, so a client can refresh its list and its editor. */
  "automations.create": z.object({
    automation: RemoteAutomation,
    detail: RemoteAutomationDetail,
  }),
  "automations.update": z.object({
    automation: RemoteAutomation,
    detail: RemoteAutomationDetail,
  }),
  "automations.revise_playbook": z.object({ playbook: z.string() }),
  "automations.delete": z.object({ accepted: z.boolean() }),
  "automations.memories": z.object({
    memories: z.array(RemoteAutomationMemory),
  }),
  "automations.save_memory": z.object({ memory: RemoteAutomationMemory }),
  "automations.delete_memory": z.object({ accepted: z.boolean() }),
  "teammates.list": z.object({
    teammates: z.array(TeammateSummary),
    /** Teammates are on in Settings: duties fire and `@handle` reaches them. Absent from older hosts: on. */
    enabled: z.boolean().optional(),
  }),
  "teammates.get": z.object({
    teammate: Teammate,
    /** `SOUL.md` as it is on disk. */
    soul: z.string(),
    duties: z.array(RemoteAutomation),
    memory_count: z.number(),
  }),
  "teammates.templates": z.object({
    templates: z.array(RemoteTeammateTemplate),
  }),
  "teammates.memories": z.object({
    memories: z.array(RemoteAutomationMemory),
  }),
  "teammates.create": z.object({ teammate: Teammate }),
  "teammates.update": z.object({ teammate: Teammate }),
  "teammates.delete": z.object({ accepted: z.boolean() }),
  "teammates.save_soul": z.object({ accepted: z.boolean() }),
  "teammates.revise_soul": z.object({ soul: z.string() }),
  "teammates.create_from_template": z.object({ teammate: Teammate }),
  "teammates.promote": z.object({ teammate: Teammate }),
  "teammates.add_duty": z.object({ automation: RemoteAutomation }),
  "teammates.remove_duty": z.object({ automation: RemoteAutomation }),
  "teammates.save_memory": z.object({ memory: RemoteAutomationMemory }),
  "teammates.delete_memory": z.object({ accepted: z.boolean() }),
  "teammates.threads": z.object({ threads: z.array(TeammateThread) }),
  "teammates.open_thread": OpenedTeammateThread,
  "teammates.archive_thread": z.object({ accepted: z.boolean() }),
  "teammates.resume_thread": OpenedTeammateThread,
  "teammates.edit_slack_post": z.object({ accepted: z.boolean() }),
  "teammates.delete_slack_post": z.object({ accepted: z.boolean() }),
  "assistant.open": OpenedAssistant,
  "assistant.reset": OpenedAssistant,
  "assistant.undo": z.object({ change: AssistantChange }),
  "assistant.catch_up": z.object({ change: AssistantChange }),
  "assistant.changes": z.object({ changes: z.array(AssistantChange) }),
  "automations.set_enabled": z.object({ automation: RemoteAutomation }),
  "automations.follow_add": z.object({ automation: RemoteAutomationDetail }),
  "automations.follow_extend": z.object({
    automation: RemoteAutomationDetail,
  }),
  "automations.follow_remove": z.object({
    automation: RemoteAutomationDetail,
  }),
  /** The catch-up run as created; skipped, with why, when it couldn't start. */
  "automations.follow_catch_up": z.object({ run: RemoteAutomationRun }),
  /** The only time the secret is shown. */
  "automations.rotate_webhook": z.object({
    url: z.string().nullable(),
    secret: z.string(),
  }),
  /** The run record as created — it is still queued when this returns. */
  "automations.run_now": z.object({ run: RemoteAutomationRun }),
  "automations.run_scratch": z.object({ run: RemoteAutomationRun }),
  "automations.save_scratch_run": z.object({ automation: RemoteAutomation }),
  "automations.cancel_run": z.object({ accepted: z.boolean() }),
  "automations.delete_run": z.object({ accepted: z.boolean() }),
  "automations.calibration": AutomationCalibration,
  /** `automation.id` is empty: nothing is saved until the editor saves it. */
  "automations.draft": z.object({
    automation: RemoteAutomationDetail,
    notes: z.array(z.string()),
  }),
  /** The app-wide cap on how far any automation may go; null is no cap. */
  "automations.default_autonomy": z.object({
    autonomy: z.enum(["auto_merge", "draft", "pr", "propose"]).nullable(),
  }),
  "automations.set_default_autonomy": z.object({
    autonomy: z.enum(["auto_merge", "draft", "pr", "propose"]).nullable(),
  }),
  /** A dry run: what the cleanup would remove now, and what it keeps. */
  "worktrees.cleanup_preview": WorktreeCleanupPreview,
  "worktrees.cleanup_run": WorktreeCleanupSweep,
  "worktrees.set_cleanup_policy": WorktreeCleanupPolicy,
  /** Measured on request; reclaimable build output by category. */
  "disk.usage": DiskUsage,
  "disk.reclaim": DiskReclaim,
  "disk.set_policy": DiskCleanupPolicy,
  /** The run as it now stands — read. */
  "automations.mark_run_read": z.object({ run: RemoteAutomationRun }),
  "automations.run_feedback": z.object({ run: RemoteAutomationRun }),
  "blueprints.list": z.object({ blueprints: z.array(Blueprint) }),
  "blueprints.create": z.object({ blueprint: Blueprint }),
  "blueprints.update": z.object({ blueprint: Blueprint }),
  "blueprints.delete": z.object({ accepted: z.boolean() }),
  "blueprints.create_project": z.object({ run: BlueprintRun }),
  "blueprints.runs": z.object({ runs: z.array(BlueprintRun) }),
  "blueprints.draft": z.object({ draft: BlueprintDraft }),
  "blueprints.revise": z.object({ instructions: z.string() }),
  "widgets.list": z.object({ widgets: z.array(CustomWidget) }),
  "widgets.templates": z.object({ templates: z.array(WidgetTemplate) }),
  "widgets.refresh": z.object({ widget: CustomWidget }),
  "widgets.delete": z.object({ accepted: z.boolean() }),
  "widgets.compose": OpenedAssistant,
  "projects.clone_defaults": CloneDefaults,
  "projects.clone_preview": ClonePreview,
  "projects.clone": z.object({ clone: CloneJob }),
  "projects.clone_cancel": z.object({ accepted: z.boolean() }),
  "projects.clones": z.object({ clones: z.array(CloneJob) }),
  "skills.list": z.object({ skills: z.array(Skill) }),
  "skills.install": SkillInstallResult,
  "skills.update": SkillUpdateResult,
  "skills.remove": z.object({ removed: z.boolean() }),
  "skills.share": SkillShareResult,
  "integrations.list": z.object({ integrations: z.array(IntegrationStatus) }),
  /** `claim_code` is always null here. `status` is the first workspace, for
   *  clients from before there were several. */
  "slack.status": z.object({
    status: SlackStatus,
    workspaces: z.array(SlackStatus).optional(),
  }),
  "integrations.connect_key": z.object({ integration: IntegrationStatus }),
  "integrations.disconnect": z.object({ integration: IntegrationStatus }),
  "slack.manifest": z.object({ manifest: z.string() }),
  /** `status` is the connected workspace and carries `claim_code`, so the
   *  device that connected the bot can claim it. */
  "slack.connect": z.object({
    status: SlackStatus,
    workspaces: z.array(SlackStatus),
  }),
  "slack.disconnect": z.object({
    status: SlackStatus,
    workspaces: z.array(SlackStatus),
  }),
  "slack.set_untagged_route": z.object({
    status: SlackStatus,
    workspaces: z.array(SlackStatus),
  }),
  "linear.issues": z.object({ issues: z.array(LinearIssue) }),
  /** Null when Linear has no such issue; `states` is its team's workflow, for
   *  the status picker. */
  "linear.issue": z.object({
    issue: LinearIssueDetail.nullable(),
    states: z.array(LinearWorkflowState),
  }),
  "linear.update_issue": z.object({ issue: LinearIssue }),
  "linear.comment": z.object({ accepted: z.boolean() }),
  /** Null when the link isn't a frame Figma could render. */
  "figma.frame_details": z.object({ details: FigmaFrameDetails.nullable() }),
  "design.compare": z.object({ comparison: DesignComparison }),
  /** `available` is false when the project isn't on GitHub. */
  "github.issues": z.object({
    available: z.boolean(),
    issues: z.array(GithubIssue),
  }),
  "github.pull_requests": z.object({
    pull_requests: z.array(RemotePullRequest),
  }),
  "github.pull_request": z.object({ pull_request: RemotePullRequestDetail }),
  "github.create_pull_request": z.object({
    number: z.number(),
    url: z.string(),
  }),
  /** Null when the repo has no template. */
  "github.pull_request_template": z.object({ template: z.string().nullable() }),
  /** Null when Claude couldn't fill it. */
  "github.fill_pull_request": z.object({
    body: z.string().nullable(),
    /** Drafted in the configured message style; absent from older computers. */
    title: z.string().nullish(),
  }),
  "github.merge_pull_request": z.object({ accepted: z.boolean() }),
  "github.comment_pull_request": z.object({ accepted: z.boolean() }),
  "github.pull_request_diff": z.object({ diff: z.string() }),
  /** Only the marked files; the rest are unviewed. */
  "github.pull_request_viewed_files": z.object({
    files: z.array(RemoteViewedFile),
  }),
  "github.set_pull_request_file_viewed": z.object({
    files: z.array(RemoteViewedFile),
  }),
  "github.review_pull_request": z.object({ accepted: z.boolean() }),
  "actions.workflows": z.object({ workflows: z.array(CiWorkflow) }),
  "actions.runs": z.object({
    runs: z.array(CiRun),
    total_count: z.number(),
  }),
  "actions.run": z.object({ run: CiRun }),
  "actions.run_card": z.object({ card: CiRunCard }),
  "actions.checks_card": z.object({ card: CiChecksCard }),
  "actions.jobs": z.object({ jobs: z.array(CiJob) }),
  "actions.annotations": z.object({ annotations: z.array(CiAnnotation) }),
  "actions.job_log": z.object({ log: CiJobLog }),
  "actions.artifacts": z.object({ artifacts: z.array(CiArtifact) }),
  "actions.artifact_download": z.object({ file: CiArtifactFile }),
  "actions.dispatch_form": z.object({ form: CiDispatchForm }),
  "actions.rerun": z.object({ accepted: z.boolean() }),
  "actions.cancel": z.object({ accepted: z.boolean() }),
  "actions.workflow_file": z.object({ text: z.string() }),
  /** GitHub doesn't say which run a dispatch became. */
  "actions.dispatch": z.object({ accepted: z.boolean() }),
  "github.close_pull_request": z.object({ accepted: z.boolean() }),
  "github.reopen_pull_request": z.object({ accepted: z.boolean() }),
  "github.ready_pull_request": z.object({ accepted: z.boolean() }),
  "github.edit_pull_request_body": z.object({ accepted: z.boolean() }),
  "github.delete_pull_request_branch": z.object({ accepted: z.boolean() }),
  "github.toggle_pull_request_reaction": z.object({ accepted: z.boolean() }),
  "github.resolve_pull_request_conflicts": z.object({ session_id: z.string() }),
  "github.mark_pull_request_visited": z.object({ accepted: z.boolean() }),
  "review_guides.get": z.object({ guide: RemoteReviewGuideState }),
  "review_guides.generate": z.object({ guide: RemoteReviewGuideState }),
  "review_guides.ask": z.object({ answer: z.string() }),
  "proposals.list": z.object({ proposals: z.array(RemoteProposal) }),
  /**
   * Answers once the start is under way, not when it is done: building the
   * session can outlast a request. Follow `start_stage` / `start_error` on the
   * proposal; the ids are set only when it finished inside the window.
   */
  "proposals.accept": z.object({
    proposal: RemoteProposal,
    session_id: z.string().nullable(),
    agent_id: z.string().nullable(),
  }),
  /** Carry out a cleanup proposal's button. Destructive, so `control`-gated. */
  "proposals.perform_cleanup": z.object({ proposal_id: z.string() }),
  "proposals.cleanup_preview": DeletePathsPreview,
  "proposals.get": z.object({ proposal: RemoteProposal }),
  "proposals.request_revision": z.object({
    proposal: RemoteProposal,
    /** False when no run was started — the note waits for the next one. */
    run_started: z.boolean(),
  }),
  "proposals.dismiss": z.object({ proposal: RemoteProposal }),
  "proposals.resolve": z.object({ proposal: RemoteProposal }),
  "claude_accounts.list": z.object({
    accounts: z.array(RemoteClaudeAccount),
    active_id: z.string(),
  }),
  "runners.accounts": z.object({ runners: z.array(RunnerAccount) }),
  "runners.registry": RunnerRegistryListing,
  "runners.registry_add": z.object({ agent: RunnerRegistryAgent }),
  "runners.registry_update": z.object({ agent: RunnerRegistryAgent }),
  /** Null when the registry no longer lists it. */
  "runners.registry_remove": z.object({
    agent: RunnerRegistryAgent.nullable(),
  }),
  "runner_updates.get": RunnerUpdatesState,
  "runner_updates.update": RunnerUpdatesState,
  "runner_updates.dismiss": RunnerUpdatesState,
  "usage.limits": ClaudeUsageLimits,
  "usage.summary": ClaudeUsageSummary,
  "usage.prices": UsagePrices,
  "usage.set_prices": UsagePrices,
  "usage.model_filter": z.object({ filter: UsageModelFilter.nullable() }),
  "usage.set_model_filter": z.object({ filter: UsageModelFilter.nullable() }),
  "star_prompt.get": StarPromptState,
  "star_prompt.respond": StarPromptResponse,
  "claude_accounts.set_active": z.object({ accepted: z.boolean() }),
  /** The sign-in URL. It opens in the host owner's browser; the code still has
   *  to be pasted back here for the browser callback to be seen. */
  "claude_accounts.add": z.object({ url: z.string() }),
  "claude_accounts.remove": z.object({ accepted: z.boolean() }),
  "claude_accounts.rename": z.object({ accepted: z.boolean() }),
  "claude_accounts.login_start": z.object({ url: z.string() }),
  "claude_accounts.login_cancel": z.object({ accepted: z.boolean() }),
  "claude_accounts.login_submit_code": z.object({
    ok: z.boolean(),
    error: z.string().optional(),
  }),
  "claude_accounts.login_status": RemoteClaudeLoginState,
} as const;

// --- Envelopes -------------------------------------------------------------

export const RequestEnvelope = z.object({
  type: z.literal("req"),
  seq: z.number().int().nonnegative(),
  /** Client-chosen id echoed on the matching response. */
  id: z.string(),
  method: z.string(),
  params: z.unknown(),
});
export type RequestEnvelope = z.infer<typeof RequestEnvelope>;

export const ResponseEnvelope = z.object({
  type: z.literal("res"),
  seq: z.number().int().nonnegative(),
  id: z.string(),
  ok: z.unknown().optional(),
  error: z
    .object({
      code: z.enum([
        "capability_denied",
        "bad_request",
        "not_found",
        "internal",
      ]),
      message: z.string(),
      /** Structured payload for errors the client rehydrates (e.g. GitError). */
      data: z.unknown().optional(),
    })
    .optional(),
});
export type ResponseEnvelope = z.infer<typeof ResponseEnvelope>;

/** Client → gateway: subscribe/unsubscribe to a specific agent's event stream. */
export const SubscribeEnvelope = z.object({
  type: z.literal("sub"),
  seq: z.number().int().nonnegative(),
  action: z.enum(["subscribe", "unsubscribe"]),
  agent_id: z.string(),
});
export type SubscribeEnvelope = z.infer<typeof SubscribeEnvelope>;

export const EventEnvelope = z.object({
  type: z.literal("evt"),
  seq: z.number().int().nonnegative(),
  event: z.enum(REMOTE_EVENTS),
  agent_id: z.string().nullable().optional(),
  payload: z.unknown(),
});
export type EventEnvelope = z.infer<typeof EventEnvelope>;

export const Envelope = z.discriminatedUnion("type", [
  RequestEnvelope,
  ResponseEnvelope,
  SubscribeEnvelope,
  EventEnvelope,
]);
export type Envelope = z.infer<typeof Envelope>;

// --- Local UI socket ---------------------------------------------------------

/**
 * The local UI socket's protocol, advertised in `host.lock` next to its path.
 * A client attaches only to a version it speaks; bump on a breaking change.
 */
export const LOCAL_UI_PROTOCOL = 1;

/**
 * `error.data.reason` when the host has no such method or command: the client
 * is newer than the host. `error.data.method` names what was asked for.
 */
export const UNKNOWN_COMMAND = "unknown_command";

/**
 * What the host asks of the UI attached to its local socket: the
 * `HostPlatform` capabilities a headless Node process can't do itself. Flat
 * rather than a union so every client decodes it the same way; `kind` says
 * which fields are set.
 */
/** One of the Mac app's own preferences, for the assistant to read and change. */
export const MacPreference = z.object({
  key: z.string(),
  /** `boolean`, `string`, `number 8–32`, `one of "a", "b"`. */
  type: z.string(),
  description: z.string(),
  value: z.unknown(),
});
export type MacPreference = z.infer<typeof MacPreference>;

export const PlatformRequest = z.object({
  kind: z.enum([
    "notify",
    "open_external",
    "open_path",
    "reveal_in_finder",
    "focus_ui",
    "close_device_popout",
    "set_mac_preferences",
  ]),
  /** `notify`: answer with `ui.notification_action` carrying this id. */
  id: z.string().optional(),
  title: z.string().optional(),
  body: z.string().optional(),
  urgency: z.enum(["critical", "normal"]).optional(),
  /** `notify`: button labels, in order. */
  actions: z.array(z.string()).optional(),
  /** `open_external`. */
  url: z.string().optional(),
  /** `open_path` / `reveal_in_finder`. */
  path: z.string().optional(),
  /** `close_device_popout`: `platform:deviceKey`. */
  key: z.string().optional(),
  /** `set_mac_preferences`: keys from `ui.mac_preferences` and their new values. */
  preferences: z.record(z.string(), z.unknown()).optional(),
});
export type PlatformRequest = z.infer<typeof PlatformRequest>;

/**
 * Methods only the local UI socket answers — the UI's half of platform
 * delegation. Not remote methods: no paired device can reach them.
 */
export const LocalUiMethods = {
  /**
   * The UI's window gained or lost focus. `role` says whether it answers the
   * host's platform requests (`platform`, the supervising app — the default)
   * or only watches a host whose own app does (`viewer`, an attached window).
   */
  "ui.state": z.object({
    foreground: z.boolean(),
    role: z.enum(["platform", "viewer"]).optional(),
  }),
  /** The Mac app's own preferences and their values, sent on attach and on every change. */
  "ui.mac_preferences": z.object({ preferences: z.array(MacPreference) }),
  /** A `notify` banner was clicked (`action` null) or one of its buttons pressed. */
  "ui.notification_action": z.object({
    id: z.string(),
    action: z.number().int().nonnegative().nullable(),
  }),
} as const;
export type LocalUiMethod = keyof typeof LocalUiMethods;

// --- Event payload schemas -------------------------------------------------

export const EventPayloads = {
  "host.endpoints": z.object({ endpoints: z.array(RemoteEndpoint) }),
  "agent.event": z.object({ agent_id: z.string(), event: z.unknown() }),
  "agent.status": RemoteAgentStatus,
  /**
   * What changed in an agent's transcript since `revision - 1`. `messages` are
   * upserted by id (unknown ids append, in order); `removed_ids` were removed
   * or are now hidden. The other fields are the current values, small enough
   * to send whole. A gap in `revision`, or a new `epoch`, means: refetch.
   */
  "agent.transcript": z.object({
    agent_id: z.string(),
    epoch: z.string(),
    revision: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    messages: z.array(RemoteMessage),
    removed_ids: z.array(z.string()),
    title: z.string().nullable(),
    model: z.string().nullable(),
    pending_tool_name: z.string().nullable(),
    tasks: z.array(RemoteTask).nullable(),
    todos: z.array(RemoteTodo).nullable(),
    /** Replies suggested once the last turn ended. Absent on older hosts. */
    follow_ups: z.array(z.string()).optional(),
  }),
  "agent.queue": z.object({
    agent_id: z.string(),
    messages: z.array(RemoteQueuedMessage),
  }),
  "agent.capabilities": RemoteAgentCapabilities,
  /** The agent's unsent composer message changed, from any client or a send. */
  "agent.composer_draft": ComposerDraftChange,
  /**
   * The block an agent is still writing: apply `text` after the first `offset`
   * characters of the draft held under `id`; a new id starts at offset 0, a
   * gap waits for the next block. Null clears it — the finished message is in
   * the transcript by then.
   */
  "agent.draft": z.object({
    agent_id: z.string(),
    draft: z
      .object({
        id: z.string(),
        kind: z.enum(["text", "thinking"]),
        offset: z.number().int().nonnegative(),
        text: z.string(),
      })
      .nullable(),
  }),
  "permission.request": RemotePermissionRequest,
  "permission.cancel": z.object({
    agent_id: z.string(),
    tool_use_id: z.string(),
  }),
  /** `channel` is the renderer IPC channel; `args` its broadcast arguments. */
  ipc: z.object({ channel: z.string(), args: z.array(z.unknown()) }),
  "platform.request": PlatformRequest,
  /** The claim on a device changed — including being stolen from you. */
  "device.claim": RemoteDeviceClaimState,
  /** The hinge or orientation moved — from here, Device Hub, or an agent — or DeviceHub took or let go of its input. */
  "device.state": RemoteDeviceState,
  /** This guest's standing in its huddle room changed (host approved/denied/ended). */
  "huddle.state": HuddleStatePayload,
  /** Someone in the huddle said something to the room. */
  "huddle.chat": HuddleChatPayload,
  /** Null when the change is a deletion and the repo is no longer knowable —
   *  a client that cares refetches whatever it holds. */
  "sessions.changed": z.object({ repo_root: z.string().nullable() }),
  "projects.changed": z.object({}),
  /** A clone moved on: its phase, percent, or how it ended. */
  "projects.clone": CloneJob,
  /** Base64 output, in the order the terminal produced it. */
  "terminal.data": z.object({ terminal_id: z.string(), data: z.string() }),
  "terminal.exit": z.object({ terminal_id: z.string(), exit_code: z.number() }),
  /** Results of a search this device subscribed to as `code-search:<id>`. */
  "files.search": CodeSearchEvent,
  /** Carries the new state outright — the list is small, and a rate limit or a
   *  finished login landing on the account screen should not need a refetch. */
  "claude_accounts.changed": z.object({
    accounts: z.array(RemoteClaudeAccount),
    active_id: z.string(),
  }),
  /** One account's plan limits after a probe or a running agent's rate-limit
   *  report, so a client showing them never has to poll. */
  "usage_limits.changed": ClaudeAccountLimits,
  /** The star prompt became due, or was answered on some client. */
  "star_prompt.changed": StarPromptState,
  /** A custom widget was saved, refreshed or deleted; the whole list. */
  "widgets.changed": z.object({ widgets: z.array(CustomWidget) }),
  /** A runner update was found, dismissed, or moved a step. */
  "runner_updates.changed": RunnerUpdatesState,
  /** The assistant asked `client` to show `route`; other clients ignore it. */
  "assistant.navigate": AssistantNavigate,
  /** Pushed when a sign-in starts needing a code, and again when it ends — the
   *  same shape `login_status` returns, so a client has one thing to render. */
  "claude_accounts.login": RemoteClaudeLoginState,
  notification: z.object({
    agent_id: z.string().nullable(),
    session_id: z.string().nullable(),
    /** The prompt a quick action answers; only set for "permission". */
    tool_use_id: z.string().nullable(),
    /** `usage`: a plan limit crossed the warning threshold. */
    kind: z.enum(["finished", "failed", "permission", "push", "usage"]),
    title: z.string(),
    body: z.string(),
    /** The Claude account `switch_account` moves to; absent from older hosts. */
    account_id: z.string().nullable().optional(),
    /** A teammate's message: the chat a tap opens. Absent from older hosts. */
    teammate_id: z.string().nullable().optional(),
    thread_id: z.string().nullable().optional(),
    /** Buttons on the notification itself — the same set the desktop shows. */
    actions: z
      .array(
        z.object({
          id: z.enum(["approve", "deny", "switch_account"]),
          title: z.string(),
        }),
      )
      .default([]),
  }),
} as const;

// --- Type-only views -------------------------------------------------------

/** Everything a device may call on the gateway: the allowlist plus the huddle plane. */
export type GatewayMethod = HuddleMethod | RemoteMethod;

/**
 * What a request for `M` carries. Types only, so a client that skips runtime
 * validation can be typed from the catalog without shipping zod.
 */
export type GatewayParams<M extends GatewayMethod> = M extends RemoteMethod
  ? z.input<(typeof MethodParams)[M]>
  : M extends HuddleMethod
    ? z.input<(typeof HuddleMethodParams)[M]>
    : never;

/** What the host answers `M` with. */
export type GatewayResult<M extends GatewayMethod> = M extends RemoteMethod
  ? z.output<(typeof MethodResult)[M]>
  : M extends HuddleMethod
    ? z.output<(typeof HuddleMethodResult)[M]>
    : never;

/** The payload of event `E`. */
export type GatewayEventPayload<E extends RemoteEventType> = z.output<
  (typeof EventPayloads)[E]
>;
