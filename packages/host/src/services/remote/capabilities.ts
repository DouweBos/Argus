/**
 * The hard capability allowlist: the ONLY methods a remote device can invoke.
 *
 * A method is reachable iff it has an entry here. There is deliberately no
 * handler for spawn/send/terminal/write — those service functions are simply
 * unreachable from the remote surface, regardless of payload. Widening the
 * surface (e.g. adding "full control") means adding an entry here plus a new
 * capability grant — an explicit, reviewable change, never an accidental unlock.
 */

import type { AgentSession } from "../agent/models";
import type { DiffScope } from "../agent/turns";
import type { Session } from "../session/models";
import type { SimulatorDeviceState } from "../simulator/deviceState";
import {
  clearDevicePush,
  renameDevice,
  setDeviceNotifications,
  setDevicePush,
  type PairedDevice,
} from "@argus/account/deviceStore";
import { applyPushedEntries } from "@argus/account/lifecycle";
import {
  remoteAccountStatus,
  requestLinkFromPaired,
} from "@argus/account/service";
import type { InitializeResponse } from "@argus/agent-runner";
import {
  limitHandoffAccounts,
  dismissLimitResume,
  isAuthStalled,
  isLimitStalled,
  limitResumeAt,
  getActiveAccountId,
  refreshAllAccountIdentities,
  removeClaudeAccount,
  renameClaudeAccount,
  setActiveAccount,
  claudeAddAccount,
  claudeLoginCancel,
  claudeLoginStart,
  claudeLoginSubmitCode,
  emitAccountsChanged,
  getClaudeLoginState,
  recheckFlaggedAccounts,
  getUsageLimits,
} from "@argus/claude-accounts";
import { readChatImage } from "@argus/conversation/chatImages";
import { liveCursor, readConversation } from "@argus/conversation/live";
import {
  findImage,
  type RawConversation,
  type RawImage,
  type RawMessage,
  toRemoteTasks,
  toRemoteTodos,
  transcriptPage,
} from "@argus/conversation/transcript";
import {
  androidButton,
  androidKeyboard,
  androidTouch,
  isAndroidCapturing,
  listAndroidDevices,
  getVideoDims,
} from "@argus/device-stream";
import {
  claimDevice,
  claimState,
  getClaim,
  releaseDevice,
  type ClaimHolder,
  GatewayError,
  type RemoteExtension,
  remoteExtension,
  unknownMethodError,
} from "@argus/gateway";
import {
  browserClaimId,
  isAgentInScope,
  isBrowserInScope,
  isDeviceInScope,
  METHOD_SCOPE,
  MethodParams,
  REMOTE_METHODS,
  type Capability,
  type GrantScope,
  type RemoteAgentCapabilities,
  type RemoteAgentStatus,
  type RemoteClaudeAccount,
  type RemoteGitStatus,
  type RemoteDevice,
  type RemoteDeviceState,
  type RemoteGitBranch,
  type RemoteMcpServerStatus,
  type RemoteMethod,
  type RemotePlatform,
  type RemoteSession,
  type RemoteStoppedAgent,
  type SlackOverview,
  CLIENT_FEATURE_IMAGE_REFS,
} from "@argus/remote-protocol";
import { getEndpoints } from "@argus/tunnel";
import type { z } from "zod";
import { emitHostEvent } from "@argus/host/bus";
import { appState } from "../../state";
import {
  ensureAwake,
  interruptAgent,
  needsWake,
  respondToPermission,
  setAgentEffort,
  setAgentModel,
  setAgentPermissionMode,
  startAgent,
  stopAgent,
} from "../agent/agentService";
import { alwaysAllowRule } from "../agent/alwaysAllowRule";
import { getLineAttribution } from "../agent/attribution/attribution";
import { exportAgentChat } from "../agent/chatExport";
import {
  deleteHistoryEntry,
  loadConversation,
  loadHistoryIndex,
  searchChatHistory,
} from "../agent/chatHistory";
import { agentRepoRoot, chatImage } from "../agent/chatImages";
import { agentContextWindow } from "../agent/contextWindow";
import { showsPaused } from "../agent/lifecycleState";
import { localImage } from "../agent/localImages";
import { agentMcpControl } from "../agent/mcpControl";
import { agentMcpStatus } from "../agent/mcpStatus";
import {
  enqueueMessage,
  listQueue,
  removeQueuedMessage,
  updateQueuedMessage,
} from "../agent/messageQueue";
import {
  isPinned,
  pinForHistory,
  setAgentPinned,
  setHistoryPinned,
} from "../agent/pins/pins";
import { projectDefaultAccount } from "../agent/projectAccount";
import { resumeRefOf } from "../agent/resumeRef";
import { pinSessionAccount } from "../agent/sessionAccountPin";
import { getStartOptions } from "../agent/startOptions";
import {
  type TimelineRestore,
  getSessionTimeline,
  restoreToTurnEnd,
  undoTurnRestore,
} from "../agent/timeline";
import { listSessionTurns, sessionDiffRange } from "../agent/turns";
import { setViewingSession } from "../agent/warmPolicy";
import { loadAppSettings, saveAppSettings } from "../appSettings/store";
import {
  noteAssistantMessage,
  openAssistant,
  resetAssistant,
} from "../assistant/session";
import { listChanges, undoChange } from "../assistant/undo";
import { revisePlaybook } from "../automation/authoring";
import { appDefaultAutonomy } from "../automation/autonomy";
import {
  deleteRun,
  getAutomation,
  getAutomationRun,
} from "../automation/manager";
import {
  deleteAutomationMemory,
  listAutomationMemories,
  saveAutomationMemory,
} from "../automation/memory/service";
import { calibrationFor } from "../automation/outcomes";
import { cancelAutomationRun } from "../automation/runner";
import { startAutomationRun } from "../automation/runner";
import { viewUpcoming } from "../automation/upcoming";
import { draftBlueprintFromProjects } from "../blueprint/draft";
import {
  createBlueprint,
  deleteBlueprint,
  listBlueprintRuns,
  listBlueprints,
  updateBlueprint,
} from "../blueprint/manager";
import { reviseBlueprintInstructions } from "../blueprint/revise";
import {
  cancelClone,
  cloneDefaults,
  listClones,
  previewClone,
  startClone,
} from "../clone/jobs";
import {
  deletePullRequestBranch,
  editPullRequestBody,
  markPullRequestVisited,
  readyPullRequest,
  reopenPullRequest,
  resolvePullRequestConflicts,
  togglePullRequestReaction,
} from "../codeHost/prDetailActions";
import { repoRootForSlug } from "../codeHost/repos";
import {
  CommandParamsError,
  getCommand,
  invokeCommand,
} from "../command/registry";
import {
  addComposerDraftImages,
  clearComposerDraft,
  clearComposerDraftOnSend,
  type DraftWriter,
  getComposerDraft,
  removeComposerDraftImage,
  setComposerDraftElements,
  setComposerDraftImageEdits,
  setComposerDraftText,
} from "../composerDrafts/store";
import { compareToDesign } from "../design/compare";
import {
  isEasDeviceId,
  remoteEasDeviceHosts,
  runningEasDevice,
  startEasSession,
  stopEasSession,
} from "../deviceHosts/eas/registry";
import { listDeviceHosts } from "../deviceHosts/registry";
import { diskUsage, reclaimDisk, setDiskPolicy } from "../diskCleanup/service";
import { listSessionFiles, resolveMentionPath } from "../file/operations";
import { saveSessionAttachment } from "../file/sessionAttachments";
import {
  cancelCiRun,
  dispatchCiWorkflow,
  getCiJobLog,
  getCiRun,
  getCiDispatchForm,
  getCiWorkflowFile,
  listCiArtifacts,
  listCiJobAnnotations,
  listCiJobs,
  listCiRuns,
  listCiWorkflows,
  readCiArtifact,
  rerunCiRun,
} from "../github/actions";
import { readChecksCard, readRunCard } from "../github/actionsCard";
import { searchGithubIssues } from "../github/issueContext";
import { isPullRequestWatched } from "../github/prWatch/watched";
import { sessionDisplayPullRequest } from "../github/sessionPullRequests";
import { figmaFrameDetails } from "../integrations/figma/service";
import { issueRefFor, prepareIssueStart } from "../integrations/issueStart";
import {
  commentOnLinearIssueById,
  connectWithKey,
  disconnect as disconnectIntegration,
  getLinearIssue,
  integrationStatus,
  linearTeamStates,
  listIntegrations,
  listLinearIssues,
  updateLinearIssue,
} from "../integrations/service";
import {
  addRegistryAgent,
  listRegistry,
  removeRegistryAgent,
  updateRegistryAgent,
} from "../llm/acpRegistry/service";
import { getRunnerById } from "../llm/registry";
import { listRunnerAccounts } from "../llm/runnerAccounts";
import { mcpAppForTool } from "../mcp/apps/mcpApps";
import { collectAllProjects } from "../mcp/projectDiscovery";
import { captureCategoryChanges } from "../notifications/categories";
import {
  isProjectMuted,
  isSessionMuted,
  setProjectMuted,
  setSessionMuted,
} from "../notifications/mutes";
import { cachedProjectIcon } from "../projectIcon/detect";
import {
  askAboutStop,
  generateReviewGuide,
  getReviewGuide,
  guideTarget,
} from "../reviewGuide/service";
import {
  checkRunnerUpdates,
  dismissAllRunnerUpdates,
  dismissRunnerUpdate,
  runnerUpdatesState,
  startRunnerUpdate,
} from "../runnerUpdates/service";
import { createScratchPad, listScratchPads } from "../scratchPad/manager";
import { answerSecretRequest } from "../secretRequest/requests";
import { isSecretRequestTool } from "../secretRequest/toolName";
import { draftCommitMessage } from "../session/commitDraft";
import { startConflictFix } from "../session/conflictFix";
import { makeCrossProjectSession } from "../session/crossProject";
import { git } from "../session/git";
import {
  gitCheckout,
  gitCreateBranch,
  gitDeleteBranch,
  gitDiscardAndCheckout,
  gitListLocalBranches,
  gitListRemoteBranches,
  gitStashAndCheckout,
} from "../session/gitBranchOps";
import { GitError, serializeGitError } from "../session/gitError";
import { gitStatus } from "../session/gitStatus";
import { gitListTags } from "../session/gitTags";
import {
  clearSessionSetupError,
  createSession,
  deleteSession,
  listSessions,
  removeRepoRoot,
  renameSession,
  renameSessionBranch,
  retrySessionSetup,
} from "../session/manager";
import { pauseSession } from "../session/pause/pause";
import { resumeSession } from "../session/pause/resume";
import { getSessionProgress } from "../session/progress";
import { withAncestors } from "../session/projectFolderTree";
import {
  createProjectFolder,
  deleteProjectFolder,
  listProjectFolders,
  moveProjectToFolder,
  projectColors,
  projectFolderIndex,
  renameProjectFolder,
  setProjectColor,
  setProjectFolderAppearance,
} from "../session/projectFolders";
import { reorderProject, reorderProjectFolder } from "../session/projectOrder";
import { pullRequestDiffRange } from "../session/pullRequestDiff";
import {
  getSessionBranchDiff,
  getSessionFullDiff,
  getSessionConflicts,
  getSessionMergeBlockers,
  getSessionUntrackedDiff,
  canSignCommits,
  getGitAuthor,
  gitCommit,
  gitStashApply,
  gitStashDrop,
  gitStashList,
  listAllBranches,
  mergeSessionIntoBase,
  pushSessionBranch,
  readArgusConfig,
  setSessionBaseBranch,
  stageAll,
} from "../session/sessionOps";
import { restackSession } from "../session/stack";
import {
  readSessionStack,
  sessionStackLayerCount,
} from "../session/stackDetect";
import { landStack } from "../session/stackLand";
import {
  sessionTriage,
  setSessionSettled,
  setSessionStatus,
  setSessionUnread,
  setSessionArchived,
  snoozeSession,
} from "../session/triage";
import {
  getSessionViewedFiles,
  setSessionFileViewed,
} from "../session/viewedFiles";
import { computeSessionDiffStats } from "../session/watcher";
import {
  connectAndroidPhone,
  disconnectAndroidPhone,
  discoverAndroidPhones,
  pairAndroidPhone,
} from "../simulator/androidWireless";
import { typeDeviceText } from "../simulator/deviceText";
import {
  androidSetOrientation,
  deviceTool,
  deviceToolScreenshot,
  deviceToolState,
} from "../simulator/deviceTools";
import {
  isSimulatorCapturing,
  listAllSimulators,
  restartSimulator,
  simulatorButton,
  simulatorDeviceState,
  simulatorKeyboard,
  simulatorSetFold,
  simulatorSetOrientation,
  simulatorTouch,
} from "../simulator/ios";
import { devicePng } from "../simulator/screenshot";
import {
  installSkill,
  removeSkill,
  updateSkill,
  viewSkills,
} from "../skills/install";
import { shareSkill } from "../skills/share";
import { slackManifestJson } from "../slack/manifest";
import { remoteSlackStatus, slackOverview } from "../slack/status";
import { respondStarPrompt, starPromptState } from "../starPrompt/starPrompt";
import {
  createBlankTeammate,
  createTeammateFromTemplate,
  deleteTeammateMemory,
  getTeammate,
  listTeammateMemories,
  promoteAutomation,
  saveTeammateMemory,
  saveTeammateSoul,
  updateTeammate,
} from "../teammate/manager";
import { resumeThread } from "../teammate/recovery";
import { reviseSoul } from "../teammate/revise";
import { teammatesActive } from "../teammate/settings";
import { deleteSlackPost, editSlackPost } from "../teammate/slackPosts";
import {
  markTeammateReportsRead,
  teammateSummaries,
} from "../teammate/summaries";
import {
  archiveThread,
  deleteTeammateWithThreads,
  listThreads,
  openThread,
} from "../teammate/threads";
import {
  listTerminals,
  readTerminalOutput,
  terminalScrollback,
} from "../terminal/multiplexer";
import { getClaudeUsageSummary } from "../usage/summary";
import { getUsagePrices, setUsagePrices } from "../usage/usagePrices";
import { listPinnedBranches } from "../userProjectSettings/store";
import { composeWidget } from "../widgets/compose";
import {
  deleteWidgetFromApp,
  listWidgets,
  refreshWidget,
} from "../widgets/manager";
import { listTemplates } from "../widgets/templates";
import {
  cleanupPolicy,
  previewCleanup,
  runCleanup,
} from "../worktreeCleanup/sweep";
import {
  createRemoteAutomation,
  deleteRemoteAutomation,
  markRemoteRunRead,
  submitRemoteRunFeedback,
  remoteAutomation,
  remoteAutomationDraft,
  remoteAutomationRun,
  remoteAutomationRuns,
  remoteAutomations,
  remoteRunners,
  remoteScratchRuns,
  remoteSignalSources,
  saveRemoteScratchRun,
  startRemoteScratchRun,
  rotateRemoteWebhook,
  addRemoteFollow,
  extendRemoteFollow,
  removeRemoteFollow,
  setRemoteAutomationEnabled,
  toRemoteAutomationRun,
  updateRemoteAutomation,
} from "./automationsRemote";
import { clientHasFeature } from "./clientFeatures";
import {
  compareScreenshot,
  createCompareRun,
  keepCompareSlot,
  scoreCompareRun,
} from "./compareRemote";
import {
  bootStatus,
  heldByAgent,
  shutdownDevice,
  startDeviceBoot,
} from "./devicePower";
import {
  cancelSessionSearch,
  readSessionFile,
  readSessionFileBytes,
  readSessionFileRange,
  searchSessionFiles,
} from "./filesRemote";
import {
  branchLog,
  branchPrUrl,
  commitDiff,
  compareBranches,
  mergeIntoCurrent,
  pullCurrent,
  pushBranch,
  rebaseCurrent,
  renameLocalBranch,
  setBranchPinned,
} from "./gitRemote";
import {
  commentOnRemotePullRequest,
  reviewRemotePullRequest,
  createRemotePullRequest,
  fillRemotePullRequest,
  mergeRemotePullRequest,
  remotePullRequestDiff,
  remotePullRequestTemplate,
  remotePullRequest,
  remotePullRequests,
  remotePullRequestViewedFiles,
  remoteTarget,
  setRemotePullRequestFileViewed,
  closeRemotePullRequest,
} from "./githubRemote";
import { hostFeatures } from "./hostFeatures";
import { hostLabelForAgent } from "./huddle";
import {
  acceptRemoteProposal,
  dismissRemoteProposal,
  performRemoteProposalCleanup,
  previewRemoteProposalCleanup,
  remoteProposal,
  remoteProposals,
  requestRemoteProposalRevision,
  resolveRemoteProposal,
} from "./proposalsRemote";
import {
  ensureVapidPublicKey,
  getPushConfigStatus,
  isPushConfigured,
} from "./push/config";
import {
  currentActivitySnapshot,
  registerLiveActivity,
  unregisterLiveActivity,
} from "./push/liveActivity/dispatch";
import { isAllowedWebPushEndpoint } from "./push/webpush";
import { ShareError } from "./shareError";
import { startAgentWhenReady } from "./startWhenReady";
import {
  addRemoteDuty,
  remoteTeammate,
  remoteTeammateTemplates,
  removeRemoteDuty,
} from "./teammatesRemote";

export { GatewayError, unknownMethodError };

/**
 * Screen-stream control for a connection. Implemented by `DeviceConnection`,
 * which owns the binary media channel; kept as an interface so `capabilities`
 * stays free of transport concerns.
 */
export interface DeviceMediaController {
  /** Start streaming a device's screen; returns the binary-frame stream id. */
  watch: (deviceId: string, platform: RemotePlatform) => Promise<number>;
  unwatch: (deviceId: string) => void;
  /** Same, for an embedded browser session's JPEG frames. */
  watchBrowser: (sessionId: string) => number;
  unwatchBrowser: (sessionId: string) => void;
}

/** Per-connection context handed to each handler. */
export interface GatewayContext {
  device: PairedDevice;
  /** Identifies this connection, not the device — a reconnect is a new id. */
  connectionId: string;
  /** `agentId::toolUseId` prompts this device was forwarded and may answer. */
  outstandingPermissions: Set<string>;
  /** Screen-stream control, present when the transport carries a media channel. */
  media?: DeviceMediaController;
  /**
   * Narrows this connection to specific agents and devices (a huddle guest).
   * Absent — the case for every paired device — means no narrowing at all.
   */
  scope?: GrantScope;
  /**
   * The local UI socket: the app on this machine, authenticated by owning the
   * socket file. The only caller allowed `host`-tier commands.
   */
  console?: boolean;
}

export function permissionKey(agentId: string, toolUseId: string): string {
  return `${agentId}::${toolUseId}`;
}

function claimHolder(ctx: GatewayContext): ClaimHolder {
  return {
    connectionId: ctx.connectionId,
    deviceId: ctx.device.device_id,
    label: ctx.device.label,
  };
}

/**
 * Take the interaction claim on behalf of this connection, or refuse the input.
 * Watching stays unclaimed — only HID injection arbitrates.
 *
 * The refusal carries the claim state verbatim, so a client that raced the
 * `device.claim` event can show "controlled by …" from the error alone. Both
 * the typed `devices.*` handlers and the raw admin passthrough come through
 * here, which is what keeps a desktop and a phone agreeing on who is driving.
 */
function requireDeviceInput(deviceId: string, ctx: GatewayContext): void {
  const result = claimDevice(deviceId, claimHolder(ctx));
  if (!result.granted) {
    throw new GatewayError(
      "capability_denied",
      `device is being controlled by ${result.holder?.label ?? "another client"}`,
      claimState(deviceId),
    );
  }
}

/**
 * Map the host's simulator state onto the wire shape. Only iOS reports one —
 * Android emulators have no hinge and rotate the framebuffer themselves, so
 * there is nothing for a client to correct for.
 */
export function toRemoteDeviceState(
  state: SimulatorDeviceState,
): RemoteDeviceState {
  return {
    device_id: state.udid,
    fold: state.fold,
    orientation: state.orientation,
    display: state.display
      ? {
          width: state.display.width,
          height: state.display.height,
          rotation: state.display.rotation,
          screen_id: state.display.screenID,
        }
      : null,
    input_blocked: state.inputBlocked,
  };
}

/** Map a booted iOS simulator to the remote device shape. */
function iosToRemoteDevice(d: {
  udid: string;
  name: string;
  runtime: string;
  booted: boolean;
  deviceHostLabel?: string;
}): RemoteDevice {
  const dims = getVideoDims(d.udid);

  return {
    id: d.udid,
    platform: "ios",
    name: d.name,
    runtime: d.runtime,
    booted: d.booted,
    is_tv: d.runtime.toLowerCase().includes("tvos"),
    capturing: isSimulatorCapturing(d.udid),
    width: dims?.width,
    height: dims?.height,
    ...(d.deviceHostLabel ? { device_host_label: d.deviceHostLabel } : {}),
  };
}

/** Map an online Android device/emulator to the remote device shape. */
function androidToRemoteDevice(d: {
  serial: string;
  name: string;
  online: boolean;
  isTv: boolean;
  wireless: boolean;
  deviceHostLabel?: string;
}): RemoteDevice {
  const dims = getVideoDims(d.serial);

  return {
    id: d.serial,
    platform: "android",
    name: d.name,
    booted: d.online,
    is_tv: d.isTv,
    capturing: isAndroidCapturing(d.serial),
    width: dims?.width,
    height: dims?.height,
    ...(d.wireless ? { wireless: true } : {}),
    ...(d.deviceHostLabel ? { device_host_label: d.deviceHostLabel } : {}),
  };
}

// --- Mappers (desktop model → monitor-scoped remote model) -----------------

function sessionStatus(status: Session["status"]): RemoteSession["status"] {
  return typeof status === "string" ? status : "error";
}

function toRemoteSession(s: Session): RemoteSession {
  return {
    id: s.id,
    repo_root: s.repo_root,
    kind: s.kind,
    branch: s.branch,
    display_name: s.display_name ?? null,
    base_branch: s.base_branch ?? null,
    parent_session_id: s.parent_session_id ?? null,
    claude_account_id: s.claude_account_id ?? null,
    status: sessionStatus(s.status),
    setup_error:
      typeof s.status === "object" && "error" in s.status
        ? s.status.error
        : null,
    progress:
      s.status === "initializing" || s.status === "deleting"
        ? getSessionProgress(s.id)
        : null,
    delete_failed:
      typeof s.status === "object" ? (s.delete_failed ?? null) : null,
    availability: s.availability ?? "available",
    paused_at: s.unavailable_reason === "paused" ? (s.paused_at ?? null) : null,
    pause_transition: s.pause_transition ?? null,
    pause_error: s.pause_error ?? null,
    // The drive's name, not its mount point — this schema keeps host paths
    // off the wire, and the name is what the user has to go and plug in.
    unavailable_volume: s.unavailable_volume
      ? (s.unavailable_volume.split("/").pop() ?? null)
      : null,
    volume: s.volume ? (s.volume.split("/").pop() ?? null) : null,
    linked_issue: s.linked_issue ?? null,
    design_refs: s.design_refs ?? null,
    setup_pending: s.setup_pending ?? false,
    pull_request: sessionDisplayPullRequest(s.id),
    pull_request_watched: isPullRequestWatched(s.id),
    notifications_muted: isSessionMuted(s.id),
    stack_layers: sessionStackLayerCount(s.id),
    ...sessionTriage(s.id),
    compare_group: s.compare_group ?? null,
    push_locked: s.push_locked ?? false,
    merge_locked: s.merge_locked ?? false,
    ...(s.new_agent_workspace
      ? { new_agent_workspace: s.new_agent_workspace }
      : {}),
    ...(s.linked_repos?.length
      ? {
          linked_repos: s.linked_repos.map((r) => ({
            session_id: r.session_id,
            repo_root: r.repo_root,
            branch: r.branch,
          })),
        }
      : {}),
    ...(s.cross_project_of ? { cross_project_of: s.cross_project_of } : {}),
  };
}

function sessionLabel(sessionId: string): string {
  const s = appState.sessions.get(sessionId);
  if (!s) {
    return "unknown session";
  }
  if (s.kind === "project_root") {
    return "Project root";
  }

  return s.display_name ?? s.branch;
}

/** Repository the session lives in, named the way `projects.list` names it. */
function sessionProjectName(sessionId: string): string | undefined {
  const session = appState.sessions.get(sessionId);
  // These live in a folder of their own, not a project; their name is the session label.
  if (
    session?.kind === "scratch_pad" ||
    session?.kind === "assistant" ||
    session?.kind === "automation_host"
  ) {
    return undefined;
  }
  const repoRoot = session?.repo_root;

  return repoRoot ? (repoRoot.split("/").pop() ?? repoRoot) : undefined;
}

/** The agent's generated conversation title. */
function agentTitle(agentId: string): string | null {
  try {
    const title = readConversation(agentId)?.title;

    return title && title.trim() ? title : null;
  } catch {
    return null;
  }
}

/**
 * What an agent is blocked on the user for. Permission prompts are tracked
 * host-side; questions and plan approvals never raise one in auto-approving
 * modes, so those come from the unresolved tool call in the transcript.
 */
export function agentAwaiting(agentId: string): RemoteAgentStatus["awaiting"] {
  const pending = appState.agentPendingPermissions.get(agentId);
  const prompt = pending ? [...pending.values()][0] : undefined;
  if (prompt) {
    return awaitingForTool(prompt.tool_name) ?? "permission";
  }

  try {
    const conv = readConversation(agentId) as RawConversation | null;
    for (const message of (conv?.messages ?? []).slice(-3).reverse()) {
      for (const tc of message.toolCalls ?? []) {
        if (tc.result != null) {
          continue;
        }
        if (tc.pendingPermission) {
          return awaitingForTool(tc.name) ?? "permission";
        }
        const awaiting = awaitingForTool(tc.name);
        if (awaiting) {
          return awaiting;
        }
      }
    }
  } catch {
    // A malformed conversation — treat as nothing pending.
  }

  return null;
}

function awaitingForTool(name: string | undefined): "plan" | "question" | null {
  if (name === "AskUserQuestion" || isSecretRequestTool(name)) {
    return "question";
  }

  return name === "ExitPlanMode" ? "plan" : null;
}

export function toRemoteAgentStatus(a: AgentSession): RemoteAgentStatus {
  // The live conversation is dropped once the agent stops; resumeRef outlives it.
  const runnerSessionId = resumeRefOf(a);

  return {
    agent_id: a.agentId,
    session_id: a.sessionId,
    session_label: sessionLabel(a.sessionId),
    project_name: sessionProjectName(a.sessionId),
    title: agentTitle(a.agentId),
    status: a.status,
    model: a.model,
    context_window: agentContextWindow(a),
    permission_mode: a.permissionMode ?? null,
    parent_agent_id: a.parentAgentId,
    created_at: a.createdAt,
    last_activity_at: a.lastEventAt,
    awaiting: agentAwaiting(a.agentId),
    limit_resume_at: limitResumeAt(a.agentId),
    limit_stalled: isLimitStalled(a.agentId),
    auth_stalled: isAuthStalled(a.agentId),
    ...(a.effort ? { effort: a.effort } : {}),
    ...(runnerSessionId ? { runner_session_id: runnerSessionId } : {}),
    runner_id: a.runner.id,
    pinned: isPinned(a.agentId),
    ...(showsPaused(a) ? { paused: true } : {}),
    ...(a.accountId ? { account_id: a.accountId } : {}),
    ...(a.stopReason && (a.status === "stopped" || a.status === "error")
      ? { stop_reason: a.stopReason }
      : {}),
  };
}

/** Narrow a runner's initialize response to the input pickers' shape. */
export function toRemoteAgentCapabilities(
  init: Pick<InitializeResponse, "agents" | "commands" | "models">,
): RemoteAgentCapabilities {
  return {
    models: init.models.map((m) => ({
      value: m.value,
      displayName: m.displayName,
      description: m.description,
      supportsEffort: m.supportsEffort,
      supportedEffortLevels: m.supportedEffortLevels,
      supportsFastMode: m.supportsFastMode,
      resolvedModel: m.resolvedModel,
    })),
    commands: init.commands.map((c) => ({
      name: c.name,
      description: c.description,
      argumentHint: c.argumentHint,
    })),
    agents: init.agents.map((a) => ({
      name: a.name,
      description: a.description,
      model: a.model,
    })),
  };
}

/** The client declared `image_refs`: transcript images carry their sha256. */
function imageRefs(ctx: GatewayContext): boolean {
  return clientHasFeature(ctx.connectionId, CLIENT_FEATURE_IMAGE_REFS);
}

/** A transcript image's bytes for `agents.image`, read from the blob store when it's a ref. */
function inlineImage(
  repoRoot: string | null,
  found: RawImage | null,
  imageId: string,
): { data: string; media_type: string } {
  const data =
    found?.data ??
    (found?.ref && repoRoot
      ? readWholeImage(repoRoot, found.ref.sha256)
      : null);
  if (!found || !data) {
    throw new GatewayError("not_found", `no image ${imageId}`);
  }

  return { data, media_type: found.media_type };
}

function readWholeImage(repoRoot: string, sha256: string): string | null {
  const chunks: Buffer[] = [];
  let offset = 0;
  for (;;) {
    const chunk = readChatImage(repoRoot, sha256, offset);
    if (!chunk) {
      return null;
    }
    const bytes = Buffer.from(chunk.data, "base64");
    chunks.push(bytes);
    offset += bytes.length;
    if (bytes.length === 0 || offset >= chunk.bytes) {
      return Buffer.concat(chunks).toString("base64");
    }
  }
}

/** An agent's conversation, or throw a gateway error. */
function liveTranscript(agentId: string): RawConversation {
  const conv = readConversation(agentId) as RawConversation | null;
  if (!conv) {
    throw new GatewayError("not_found", `no transcript for ${agentId}`);
  }

  return conv;
}

/**
 * Read a stopped agent's conversation back off disk. Its live one is gone
 * the moment the agent is torn down, so saved chat history is the only record.
 */
function loadStoppedConversation(
  repoRoot: string,
  historyId: string,
): RawConversation {
  const saved = loadConversation(repoRoot, historyId);
  if (!saved) {
    throw new GatewayError("not_found", `no stopped agent ${historyId}`);
  }

  return {
    messages: saved.messages as RawMessage[],
    model: saved.model ?? null,
    title: saved.title,
  };
}

// --- Handlers --------------------------------------------------------------

type Handler = (params: unknown, ctx: GatewayContext) => Promise<unknown>;

type ParamsOf<M extends RemoteMethod> = z.infer<(typeof MethodParams)[M]>;

function parse<M extends RemoteMethod>(
  method: M,
  params: unknown,
): ParamsOf<M> {
  const schema = MethodParams[method] as unknown as z.ZodType<ParamsOf<M>>;
  const result = schema.safeParse(params);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new GatewayError(
      "bad_request",
      `invalid params for ${method}${first ? `: ${first.path.join(".") || "(root)"} ${first.message}` : ""}`,
    );
  }

  return result.data;
}

/** Git refuses to delete a branch whose commits live nowhere else. */
function isUnmergedBranch(err: unknown): boolean {
  const text =
    err instanceof Error
      ? `${err.message} ${err instanceof GitError ? (err.stderr ?? "") : ""}`
      : String(err);

  return /not fully merged/i.test(text);
}

/**
 * Who to credit a message to, or undefined to leave it bare.
 *
 * A shared transcript has to say whose message each one is: several people are
 * writing into it, so unattributed means "could be anyone". Outside a huddle
 * there is only the engineer, and labelling every message would be noise.
 */
/** The unsent message is the owner's; a huddle guest has a composer of their own. */
function ownerOnly(ctx: GatewayContext, method: string): void {
  if (ctx.scope) {
    throw new GatewayError("capability_denied", method);
  }
}

function draftWriter(
  ctx: GatewayContext,
  p: { origin?: string; client?: DraftWriter["client"] },
): DraftWriter {
  ownerOnly(ctx, "agents.draft");

  return { device: ctx.device.device_id, origin: p.origin, client: p.client };
}

function messageAuthor(
  agentId: string,
  ctx: GatewayContext,
): string | undefined {
  // A scoped connection is a guest, and they answer to their own name.
  if (ctx.scope) {
    return ctx.device.label || undefined;
  }

  // Otherwise it is the engineer, reaching in from one of their own devices.
  return hostLabelForAgent(agentId);
}

/** Look up a live agent or throw a gateway not_found. */
function requireAgent(agentId: string): AgentSession {
  const agent = appState.agents.get(agentId);
  if (!agent) {
    throw new GatewayError("not_found", `no agent ${agentId}`);
  }

  return agent;
}

/** Ensure a session exists or throw a gateway not_found. */
/** How much of a terminal a phone reads: enough to follow a dev server. */
const TERMINAL_READ_TAIL = 64 * 1024;

function requireSession(id: string): void {
  if (!appState.sessions.has(id)) {
    throw new GatewayError("not_found", `no session ${id}`);
  }
}

/** The repo root behind a session, whose worktree shares its remotes. */
function sessionRepoRoot(id: string): string {
  return appState.sessions.get(id)!.repo_root;
}

/**
 * Reject a client-supplied repo root that isn't a registered project, so a
 * remote can't point session listing/creation at an arbitrary repo on disk
 * (whose project setup pipeline would otherwise run on create).
 */
function requireKnownRepoRoot(repoRoot: string): void {
  if (!collectAllProjects().some((p) => p.path === repoRoot)) {
    throw new GatewayError("not_found", `unknown repo_root`);
  }
}

/**
 * Reject an `owner/repo` no registered project has as a remote, so a device
 * can't use this host's `gh` login to read any repository it can see. The app
 * on this machine may still open any repository.
 */
async function requireKnownRepoSlug(
  ctx: GatewayContext,
  repo: string | undefined,
): Promise<void> {
  if (ctx.console || repo === undefined) {
    return;
  }
  if (!(await repoRootForSlug(repo))) {
    throw new GatewayError("not_found", "unknown repo");
  }
}

/**
 * A saved chat's folder: a project, or a scratch pad's or automation run's own
 * folder, which no project lists but whose agents save history all the same.
 */
function requireKnownHistoryRoot(repoRoot: string): void {
  const ownFolder = [...appState.sessions.values()].some(
    (s) =>
      (s.kind === "scratch_pad" ||
        s.kind === "automation_host" ||
        s.kind === "assistant") &&
      s.repo_root === repoRoot,
  );
  if (!ownFolder) {
    requireKnownRepoRoot(repoRoot);
  }
}

/**
 * Belt-and-braces rejection of "trusted" (bypassPermissions). The wire schema
 * already excludes it, but an unattended host auto-approving every tool call is
 * the one failure worth checking twice.
 */
function requireKnownRepoRoots(repoRoots: string[]): void {
  repoRoots.forEach(requireKnownRepoRoot);
}

/**
 * Reject a runner the host no longer has. `startAgent` would quietly fall back
 * to the default, which is the wrong answer for a deliberate pick.
 */
function requireKnownRunner(runnerId: string | undefined): void {
  if (runnerId && !getRunnerById(runnerId)) {
    throw new GatewayError("not_found", `unknown runner ${runnerId}`);
  }
}

function requireRemotePermissionMode(mode: string | undefined): void {
  if (mode && !["ask", "auto", "plan", "review"].includes(mode)) {
    throw new GatewayError("capability_denied", `permission mode ${mode}`);
  }
}

/** The account list in wire shape — shared with the accounts-changed bridge. */
export function remoteClaudeAccounts(): {
  accounts: RemoteClaudeAccount[];
  active_id: string;
} {
  return {
    accounts: refreshAllAccountIdentities().map((a) => ({
      id: a.id,
      label: a.label ?? null,
      email: a.email ?? null,
      org_name: a.org_name ?? null,
      subscription_type: a.subscription_type ?? null,
      needs_reauth: a.needs_reauth === true,
      rate_limited: a.rate_limited === true,
      account_type: a.account_type,
    })),
    active_id: getActiveAccountId(),
  };
}

/** Run a control-service call, mapping its string throws to gateway errors. */
function remoteRestore(r: TimelineRestore) {
  return {
    id: r.id,
    checkpoint_id: r.checkpointId,
    turn_number: r.turnNumber,
    timestamp: r.timestamp,
    undone_at: r.undoneAt,
    can_undo: r.canUndo,
  };
}

async function control<T>(fn: () => Promise<T> | T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw asGatewayError(err);
  }
}

/** A GitError keeps its kind and recovery in `data`, so clients offer the fix (e.g. Pull Then Push). */
function asGatewayError(err: unknown): GatewayError {
  if (err instanceof GatewayError) {
    return err;
  }
  if (err instanceof GitError) {
    return new GatewayError("bad_request", err.message, serializeGitError(err));
  }

  return new GatewayError(
    "bad_request",
    err instanceof Error ? err.message : String(err),
  );
}

const HANDLERS: Record<RemoteMethod, Handler> = {
  // Lets a client re-sync every address on connect, so a phone that paired on
  // the LAN can reach this desktop over a tunnel without being re-paired.
  "host.endpoints": async () => {
    return { endpoints: getEndpoints() };
  },
  // Keepalive for clients that can't send WebSocket pings (browsers).
  "host.ping": async () => ({}),

  "account.status": async () => remoteAccountStatus(),
  // Only raises the console's own link prompt; the host still has to confirm.
  "account.request_link": () => control(() => requestLinkFromPaired()),
  // Signed entries verify against this host's own log; no tier gate beyond
  // monitor, so a monitor-only phone's removals still land.
  "account.sync": async (params) => {
    const { epoch, entries } = parse("account.sync", params);

    return applyPushedEntries(epoch, entries);
  },

  "projects.list": async () => {
    const folderOf = projectFolderIndex();
    const colors = projectColors();
    const projects = collectAllProjects().map((p) => ({
      repo_root: p.path,
      name: p.path.split("/").pop() ?? p.path,
      folder_id: folderOf.get(p.path) ?? null,
      color: colors[p.path] ?? null,
      icon_png: cachedProjectIcon(p.path),
      claude_account_id: projectDefaultAccount(p.path),
      notifications_muted: isProjectMuted(p.path),
    }));
    const folders = listProjectFolders().map(
      ({ id, name, color, icon, parent_id }) => ({
        id,
        name,
        parent_id: parent_id ?? null,
        color: color ?? null,
        icon: icon ?? null,
      }),
    );

    return { projects, folders, project_looks: true };
  },

  "sessions.list": async (params) => {
    const { repo_root } = parse("sessions.list", params);
    requireKnownRepoRoot(repo_root);
    const listed = await listSessions(repo_root);
    // A session still making (or that failed to make) its worktree has no path
    // and isn't on disk, but the client must see it to show it set up or failed.
    const pending = [...appState.sessions.values()].filter(
      (s) =>
        s.kind === "worktree" &&
        s.repo_root === repo_root &&
        !s.path &&
        !listed.some((l) => l.id === s.id),
    );

    return { sessions: [...pending, ...listed].map(toRemoteSession) };
  },

  "sessions.viewing": async (params, ctx) => {
    const { session_id, runner_id } = parse("sessions.viewing", params);
    // Only the owner's own clients warm sessions: not a guest, not a monitor.
    if (!ctx.scope && hasCapability(ctx, "control")) {
      setViewingSession(session_id ?? null, {
        runnerId: runner_id,
        local: ctx.console === true,
      });
    }

    return {};
  },

  "scratch_pads.list": async (params) => {
    parse("scratch_pads.list", params);

    return { sessions: listScratchPads().map(toRemoteSession) };
  },

  "agents.list": async (params) => {
    const { session_id, repo_root } = parse("agents.list", params);
    if (repo_root) {
      requireKnownRepoRoot(repo_root);
    }
    const agents = [...appState.agents.values()]
      .filter((a) => {
        if (session_id) {
          return a.sessionId === session_id;
        }
        if (repo_root) {
          // All agents in the project, across every session incl. the root —
          // `sessions.list` omits project_root sessions, so filter by repo here.
          return appState.sessions.get(a.sessionId)?.repo_root === repo_root;
        }

        return true;
      })
      .map(toRemoteAgentStatus);

    return { agents };
  },

  "agents.status": async (params) => {
    const { agent_id } = parse("agents.status", params);
    const agent = appState.agents.get(agent_id);
    if (!agent) {
      throw new GatewayError("not_found", `no agent ${agent_id}`);
    }

    return { agent: toRemoteAgentStatus(agent) };
  },

  "agents.vitals": async (params) => {
    const { agent_id } = parse("agents.vitals", params);
    const a = appState.agents.get(agent_id);
    if (!a) {
      throw new GatewayError("not_found", `no agent ${agent_id}`);
    }

    return {
      vitals: {
        agent_id: a.agentId,
        status: a.status,
        last_event_at: a.lastEventAt,
        tool_uses_total: a.toolUsesTotal,
        last_tool_name: a.lastToolName,
        last_tool_use_at: a.lastToolUseAt,
        turns_completed: a.turnsCompleted,
      },
    };
  },

  "agents.mcp_status": async (params) => {
    const { agent_id } = parse("agents.mcp_status", params);
    const a = appState.agents.get(agent_id);
    if (!a) {
      throw new GatewayError("not_found", `no agent ${agent_id}`);
    }
    let servers: RemoteMcpServerStatus[] | null;
    try {
      servers = await agentMcpStatus(a);
    } catch (error) {
      throw new GatewayError("internal", String(error));
    }

    return { servers, account_id: a.accountId ?? null };
  },

  "agents.mcp_server": async (params) => {
    const { agent_id, server, action, callback_url } = parse(
      "agents.mcp_server",
      params,
    );
    const a = appState.agents.get(agent_id);
    if (!a) {
      throw new GatewayError("not_found", `no agent ${agent_id}`);
    }
    if (action === "finish_sign_in" && !callback_url) {
      throw new GatewayError(
        "bad_request",
        "finish_sign_in needs a callback_url",
      );
    }
    const outcome = await control(async () => {
      let agent = a;
      if (needsWake(agent_id)) {
        await ensureAwake(agent_id, "mcp");
        agent = requireAgent(agent_id);
      }
      agent.idleSince = Date.now();

      return agentMcpControl(
        agent,
        action === "finish_sign_in"
          ? { action, server, callbackUrl: callback_url ?? "" }
          : { action, server },
      );
    });

    return {
      auth_url: outcome.authUrl,
      callback_expected: outcome.callbackExpected,
    };
  },

  "agents.transcript": async (params, ctx) => {
    const { agent_id, after, before, limit } = parse(
      "agents.transcript",
      params,
    );
    // The cursor first: reading it sends any pending delta, so the page and
    // the deltas that follow it line up.
    const cursor = liveCursor(agent_id);
    const conv = liveTranscript(agent_id);

    return {
      ...transcriptPage(
        conv,
        { after, before, limit },
        { refs: imageRefs(ctx) },
      ),
      ...(cursor ?? {}),
      tasks: toRemoteTasks(conv),
      todos: toRemoteTodos(conv),
      follow_ups: conv.followUps ?? [],
      model: conv.model ?? null,
      pending_tool_name: conv.pendingToolName ?? null,
    };
  },

  "agents.image": async (params) => {
    const { agent_id, image_id } = parse("agents.image", params);
    const conv = liveTranscript(agent_id);

    return inlineImage(
      agentRepoRoot(agent_id),
      findImage(conv, image_id),
      image_id,
    );
  },

  "agents.chat_image": async (params, ctx) => {
    const { agent_id, repo_root, sha256, offset } = parse(
      "agents.chat_image",
      params,
    );
    if (!agent_id && !repo_root) {
      throw new GatewayError(
        "bad_request",
        "agent_id or repo_root is required",
      );
    }
    if (!agent_id && repo_root) {
      requireKnownHistoryRoot(repo_root);
    }
    try {
      return chatImage(
        {
          agentId: agent_id,
          repoRoot: repo_root,
          // A guest reads its agent's chat, not the whole project's store.
          onlyShown: Boolean(ctx.scope),
        },
        sha256,
        offset,
        "remote",
      );
    } catch (e) {
      throw new GatewayError(
        e === "Invalid image sha256" ? "bad_request" : "not_found",
        String(e),
      );
    }
  },

  "agents.local_image": async (params, ctx) => {
    const p = parse("agents.local_image", params);
    if (!p.agent_id && !p.session_id && !p.repo_root) {
      throw new GatewayError(
        "bad_request",
        "agent_id, session_id or repo_root is required",
      );
    }
    if (!p.agent_id && !p.session_id && p.repo_root) {
      requireKnownHistoryRoot(p.repo_root);
    }
    try {
      return localImage(
        {
          agentId: p.agent_id,
          sessionId: p.session_id,
          repoRoot: p.repo_root,
          // A guest only gets paths its agent names in the chat it can read.
          onlyShown: Boolean(ctx.scope),
        },
        p.path,
        p.offset,
        p.version,
        "remote",
      );
    } catch (e) {
      throw new GatewayError("not_found", (e as Error).message);
    }
  },

  "agents.stopped": async (params) => {
    const { repo_root, limit } = parse("agents.stopped", params);
    requireKnownHistoryRoot(repo_root);
    // The index is already newest-first. Chat history is also written while an
    // agent is still running, so drop anything still live — those belong to
    // `agents.list`, and listing them here would double them up.
    //
    // Unasked, serve the whole index, as the desktop does: it is already
    // capped by the history's own retention, and a client that files these
    // under the session they ran in needs all of them to file.
    const index = loadHistoryIndex(repo_root).filter(
      (e) => !e.agentId || !appState.agents.has(e.agentId),
    );
    const agents = (limit === undefined ? index : index.slice(0, limit)).map(
      (e): RemoteStoppedAgent => ({
        history_id: e.id,
        ...(e.agentId ? { agent_id: e.agentId } : {}),
        runner_session_id: e.sessionId,
        title: e.title,
        branch: e.sessionBranch,
        ...(e.argusSessionId ? { session_id: e.argusSessionId } : {}),
        description: e.sessionDescription,
        model: e.model ?? null,
        message_count: e.messageCount,
        started_at: e.createdAt,
        ended_at: e.endedAt,
        ...(e.importedFrom ? { imported_from: e.importedFrom } : {}),
        ...(e.runnerId ? { runner_id: e.runnerId } : {}),
        ...(e.permissionMode ? { permission_mode: e.permissionMode } : {}),
        ...(e.effort ? { effort: e.effort } : {}),
        ...(pinForHistory(e) ? { pinned: true } : {}),
      }),
    );

    return { agents };
  },

  "agents.stopped_transcript": async (params, ctx) => {
    const { repo_root, history_id, after, before, limit } = parse(
      "agents.stopped_transcript",
      params,
    );
    requireKnownHistoryRoot(repo_root);
    const conv = loadStoppedConversation(repo_root, history_id);

    return {
      ...transcriptPage(
        conv,
        { after, before, limit },
        { settled: true, refs: imageRefs(ctx) },
      ),
      model: conv.model ?? null,
    };
  },

  "agents.stopped_image": async (params) => {
    const { repo_root, history_id, image_id } = parse(
      "agents.stopped_image",
      params,
    );
    requireKnownHistoryRoot(repo_root);
    const found = findImage(
      loadStoppedConversation(repo_root, history_id),
      image_id,
    );

    return inlineImage(repo_root, found, image_id);
  },

  "agents.history_search": async (params) => {
    const { repo_root, query } = parse("agents.history_search", params);
    requireKnownHistoryRoot(repo_root);

    return {
      results: searchChatHistory(repo_root, query).map((r) => ({
        history_id: r.entry.id,
        message_matches: r.messageMatches.map((m) => ({
          role: m.role,
          snippet: m.snippet,
          match_start: m.matchStart,
          match_end: m.matchEnd,
        })),
      })),
    };
  },

  "agents.export": async (params, ctx) => {
    const { agent_id, repo_root, history_id, format } = parse(
      "agents.export",
      params,
    );
    // A guest's scope names agents, never saved chats.
    if (ctx.scope && (!agent_id || repo_root || history_id)) {
      throw new GatewayError("capability_denied", "agents.export");
    }
    if (repo_root) {
      requireKnownHistoryRoot(repo_root);
    }
    if (!agent_id && !(repo_root && history_id)) {
      throw new GatewayError(
        "bad_request",
        "agents.export needs an agent_id, or a repo_root and history_id",
      );
    }
    try {
      const file = exportAgentChat(
        { agentId: agent_id, repoRoot: repo_root, historyId: history_id },
        format,
        "remote",
      );

      return { file_name: file.fileName, content: file.content };
    } catch {
      throw new GatewayError("not_found", "chat not found");
    }
  },

  "agents.history_delete": async (params) => {
    const { repo_root, history_id } = parse("agents.history_delete", params);
    requireKnownHistoryRoot(repo_root);
    await control(() => deleteHistoryEntry(repo_root, history_id));

    return { accepted: true };
  },

  "permission.respond": async (params, ctx) => {
    const { agent_id, tool_use_id, decision, message, always_allow } = parse(
      "permission.respond",
      params,
    );
    // Only answer a prompt THIS gateway forwarded to THIS device — no
    // pre-authorization. `message` rides along with a deny to carry
    // AskUserQuestion answers / plan feedback. An always-allow rule is derived
    // here from the prompt itself, never taken from the device.
    const key = permissionKey(agent_id, tool_use_id);
    if (!ctx.outstandingPermissions.has(key)) {
      throw new GatewayError("bad_request", "no such outstanding prompt");
    }
    const prompt = appState.agentPendingPermissions
      .get(agent_id)
      ?.get(tool_use_id);
    const allowRule =
      decision === "allow" && always_allow && prompt
        ? alwaysAllowRule(prompt.tool_name, prompt.tool_input)
        : undefined;
    respondToPermission(
      agent_id,
      tool_use_id,
      decision,
      allowRule,
      allowRule !== undefined,
      decision === "deny" ? message : undefined,
    );
    ctx.outstandingPermissions.delete(key);

    return allowRule
      ? { accepted: true, allow_rule: allowRule }
      : { accepted: true };
  },

  // The value goes straight to the request; it is never logged or emitted.
  "secret.respond": async (params, ctx) => {
    const { agent_id, tool_use_id, value, feedback } = parse(
      "secret.respond",
      params,
    );
    if (ctx.scope) {
      throw new GatewayError(
        "capability_denied",
        "only the host's owner can answer a secret request",
      );
    }
    const key = permissionKey(agent_id, tool_use_id);
    if (!ctx.outstandingPermissions.has(key)) {
      throw new GatewayError("bad_request", "no such outstanding prompt");
    }
    try {
      answerSecretRequest(agent_id, tool_use_id, value ?? null, feedback);
    } catch (e) {
      throw new GatewayError("bad_request", String(e));
    }
    ctx.outstandingPermissions.delete(key);

    return { accepted: true };
  },

  "device.rename": async (params, ctx) => {
    const { name } = parse("device.rename", params);
    await renameDevice(ctx.device.device_id, name);
    // Keep this connection's in-memory record in sync with the persisted label.
    ctx.device.label = name;

    return { accepted: true };
  },

  "device.capabilities": async (_params, ctx) => {
    return { capabilities: ctx.device.capabilities, host: hostFeatures() };
  },

  "device.push_info": async () => {
    const status = await getPushConfigStatus();

    return {
      configured: await isPushConfigured(),
      enabled: status.enabled,
      // Minted on first ask — web push needs no user-supplied credentials.
      vapid_public_key: status.enabled ? await ensureVapidPublicKey() : null,
      relay_url: status.enabled ? status.relayUrl : null,
    };
  },

  "device.register_push": async (params, ctx) => {
    const {
      service,
      token,
      environment,
      keys,
      push_key: pushKey,
      auth_key: authKey,
    } = parse("device.register_push", params);
    if (service === "webpush" && !isAllowedWebPushEndpoint(token)) {
      throw new GatewayError(
        "bad_request",
        "invalid params for device.register_push: token is not a public https URL",
      );
    }
    const registration = {
      service,
      token,
      environment,
      keys,
      push_key: pushKey,
      auth_key: authKey,
      updated_at: Date.now(),
    };
    await setDevicePush(ctx.device.device_id, registration);
    ctx.device.push = registration;

    // Tell the phone whether pushes will actually go anywhere, so its settings
    // screen can say "the desktop still needs credentials" instead of lying.
    return { accepted: true, configured: await isPushConfigured() };
  },

  "device.unregister_push": async (_params, ctx) => {
    await clearDevicePush(ctx.device.device_id);
    ctx.device.push = null;

    return { accepted: true };
  },

  "device.set_notifications": async (params, ctx) => {
    const prefs = parse("device.set_notifications", params);
    const before = ctx.device.notifications;
    await setDeviceNotifications(ctx.device.device_id, prefs);
    ctx.device.notifications = prefs;
    captureCategoryChanges("device", before, prefs);

    return { accepted: true };
  },

  "live_activity.snapshot": async () => {
    return { snapshot: currentActivitySnapshot() };
  },

  "live_activity.register": async (params, ctx) => {
    const { token, environment, push_key, auth_key } = parse(
      "live_activity.register",
      params,
    );
    registerLiveActivity(ctx.device.device_id, {
      token,
      environment,
      pushKey: push_key,
      authKey: auth_key,
    });

    return { accepted: true, enabled: (await getPushConfigStatus()).enabled };
  },

  "live_activity.unregister": async (_params, ctx) => {
    unregisterLiveActivity(ctx.device.device_id);

    return { accepted: true };
  },

  // --- control-scoped ---------------------------------------------------

  "sessions.start_options": async (params) => {
    const { session_id, runner_id } = parse("sessions.start_options", params);
    const options = await getStartOptions(session_id, runner_id);

    return {
      capabilities: toRemoteAgentCapabilities({
        commands: options.slashCommands,
        models: options.models,
        agents: [],
      }),
    };
  },

  "agents.capabilities": async (params) => {
    const { agent_id } = parse("agents.capabilities", params);
    const init = requireAgent(agent_id).handle.initializeResponse();
    if (!init) {
      throw new GatewayError("not_found", "capabilities not ready");
    }

    return { capabilities: toRemoteAgentCapabilities(init) };
  },

  "agents.send": async (params, ctx) => {
    const { agent_id, message, display_text, images, quote } = parse(
      "agents.send",
      params,
    );
    requireAgent(agent_id);
    const author = messageAuthor(agent_id, ctx);
    const { noteHumanMessage } = await import("../automation/humanTakeover");
    noteHumanMessage(agent_id);
    noteAssistantMessage(agent_id, ctx.device.device_id);

    // Loaded on use: the conversation stack reaches back to this gateway for push.
    const { submitAgentMessage } =
      await import("../agent/conversation/actions");
    const { queued } = await control(() =>
      submitAgentMessage(
        agent_id,
        {
          text: message,
          displayText: display_text,
          author,
          images,
          quote: quote
            ? { messageId: quote.message_id, text: quote.text }
            : undefined,
          // A guest's connection is scoped; the engineer's own devices aren't.
          fromOwner: !ctx.scope,
        },
        // A scoped guest's message stays with the agent its scope names.
        {
          documents: "worktree",
          deviceId: ctx.scope ? undefined : ctx.device.device_id,
        },
      ),
    );

    if (!ctx.scope) {
      clearComposerDraftOnSend(agent_id, ctx.device.device_id);
    }

    return queued ? { accepted: true, queued: true } : { accepted: true };
  },

  "agents.interrupt": async (params) => {
    const { agent_id } = parse("agents.interrupt", params);
    requireAgent(agent_id);
    await control(() => interruptAgent(agent_id));

    return { accepted: true };
  },

  "agents.dismiss_limit_resume": async (params) => {
    const { agent_id } = parse("agents.dismiss_limit_resume", params);
    requireAgent(agent_id);
    await control(() => dismissLimitResume(agent_id));

    return { accepted: true };
  },

  "agents.limit_handoff": async (params, ctx) => {
    // Which Claude accounts the host owner has is theirs, not a guest's.
    ownerOnly(ctx, "agents.limit_handoff");
    const { agent_id } = parse("agents.limit_handoff", params);
    requireAgent(agent_id);

    return { accounts: await limitHandoffAccounts(agent_id) };
  },

  "agents.handoff_to_account": async (params, ctx) => {
    ownerOnly(ctx, "agents.handoff_to_account");
    const { agent_id, account_id, include_children } = parse(
      "agents.handoff_to_account",
      params,
    );
    requireAgent(agent_id);
    // Through the registry: importing accountSwitch here closes an import cycle.
    await control(() =>
      invokeCommand("handoff_agent_to_account", {
        agentId: agent_id,
        accountId: account_id,
        includeChildren: include_children,
      }),
    );

    return { accepted: true };
  },

  "agents.stop": async (params) => {
    const { agent_id } = parse("agents.stop", params);
    requireAgent(agent_id);
    // stopAgent broadcasts agent:status:${id}="stopped", which the gateway
    // forwards, so both desktop and remote reflect the kill live.
    await control(() => stopAgent(agent_id));

    return { accepted: true };
  },

  "agents.set_title": async (params) => {
    const { agent_id, title } = parse("agents.set_title", params);
    requireAgent(agent_id);
    const { setConversationTitle } =
      await import("../agent/conversation/actions");
    await control(() => setConversationTitle(agent_id, title));

    return { accepted: true };
  },

  "agents.set_model": async (params) => {
    const { agent_id, model } = parse("agents.set_model", params);
    await control(() => setAgentModel(agent_id, model));

    return { accepted: true };
  },

  "agents.set_claude_account": async (params, ctx) => {
    ownerOnly(ctx, "agents.set_claude_account");
    const { agent_id, account_id } = parse("agents.set_claude_account", params);
    const agent = requireAgent(agent_id);
    await control(() =>
      invokeCommand("set_session_claude_account", {
        sessionId: agent.sessionId,
        accountId: account_id,
        agentId: agent_id,
      }),
    );

    return { accepted: true };
  },

  "agents.set_permission_mode": async (params) => {
    const { agent_id, mode } = parse("agents.set_permission_mode", params);
    requireRemotePermissionMode(mode);
    await control(() => setAgentPermissionMode(agent_id, mode));

    return { accepted: true };
  },

  "agents.set_effort": async (params) => {
    const { agent_id, level } = parse("agents.set_effort", params);
    await control(() => setAgentEffort(agent_id, level));

    return { accepted: true };
  },

  "agents.set_pinned": async (params, ctx) => {
    const { agent_id, repo_root, history_id, pinned } = parse(
      "agents.set_pinned",
      params,
    );
    if (ctx.scope) {
      throw new GatewayError("capability_denied", "agents.set_pinned");
    }
    if (agent_id) {
      return control(() => setAgentPinned(agent_id, pinned, "remote"));
    }
    if (repo_root && history_id) {
      requireKnownHistoryRoot(repo_root);

      return control(() =>
        setHistoryPinned(repo_root, history_id, pinned, "remote"),
      );
    }
    throw new GatewayError(
      "bad_request",
      "agents.set_pinned needs an agent_id, or a repo_root and history_id",
    );
  },

  "agents.spawn": async (params) => {
    const {
      session_id,
      model,
      permission_mode,
      resume_session_id,
      runner_id,
      claude_account_id,
    } = parse("agents.spawn", params);
    requireRemotePermissionMode(permission_mode);
    requireKnownRunner(runner_id);
    // Pinned before the spawn, so the first turn already runs on the account picked.
    if (claude_account_id !== undefined) {
      await control(() =>
        pinSessionAccount(session_id, claude_account_id || null),
      );
    }
    const info = await control(() =>
      startAgent(
        session_id,
        model,
        permission_mode,
        resume_session_id,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        runner_id,
      ),
    );
    // Announce the agent exactly like the start_agent IPC does — the host's
    // conversation driver and every client listen for this. Without it the
    // agent is a backend-only "ghost": never shown on the desktop and with no
    // transcript for us to read back.
    emitHostEvent("agent:started", info);
    const agent = appState.agents.get(info.agent_id);
    if (!agent) {
      throw new GatewayError("internal", "spawned agent vanished");
    }

    return { agent: toRemoteAgentStatus(agent) };
  },

  "agents.queue_list": async (params) => {
    const { agent_id } = parse("agents.queue_list", params);

    return { messages: listQueue(agent_id) };
  },

  "agents.queue_add": async (params, ctx) => {
    const { agent_id, message, display_text, images, quote } = parse(
      "agents.queue_add",
      params,
    );
    requireAgent(agent_id);
    const { noteQueuedByClient, quotedMessage } =
      await import("../agent/conversation/actions");
    noteQueuedByClient(agent_id);
    noteAssistantMessage(agent_id, ctx.device.device_id);
    // A scoped guest's message stays with the agent its scope names.
    if (!quote && !ctx.scope) {
      const { routeFrontDeskMessage } =
        await import("../teammate/frontDeskRouting");
      const routed = await control(() =>
        routeFrontDeskMessage(
          agent_id,
          {
            text: message,
            displayText: display_text,
            author: messageAuthor(agent_id, ctx),
            images,
            fromOwner: !ctx.scope,
          },
          ctx.device.device_id,
        ),
      );
      if (routed) {
        clearComposerDraftOnSend(agent_id, ctx.device.device_id);

        // Nothing waits in the front desk's queue: the message went to the teammate.
        return {
          message: {
            id: crypto.randomUUID(),
            text: message,
            queued_at: Date.now(),
          },
        };
      }
    }
    const quoted = quote
      ? quotedMessage(agent_id, {
          text: message,
          displayText: display_text,
          quote: { messageId: quote.message_id, text: quote.text },
        })
      : { text: message, displayText: display_text };
    const queued = await control(() =>
      enqueueMessage(agent_id, {
        ...quoted,
        author: messageAuthor(agent_id, ctx),
        images,
      }),
    );
    if (!ctx.scope) {
      clearComposerDraftOnSend(agent_id, ctx.device.device_id);
    }

    return { message: queued };
  },

  "agents.draft_get": async (params, ctx) => {
    const { agent_id } = parse("agents.draft_get", params);
    ownerOnly(ctx, "agents.draft_get");

    return { draft: getComposerDraft(agent_id) };
  },

  "agents.draft_set_text": async (params, ctx) => {
    const p = parse("agents.draft_set_text", params);

    return {
      draft: setComposerDraftText(p.agent_id, p.text, draftWriter(ctx, p)),
    };
  },

  "agents.draft_add_images": async (params, ctx) => {
    const p = parse("agents.draft_add_images", params);

    return {
      draft: addComposerDraftImages(p.agent_id, p.images, draftWriter(ctx, p)),
    };
  },

  "agents.draft_remove_image": async (params, ctx) => {
    const p = parse("agents.draft_remove_image", params);

    return {
      draft: removeComposerDraftImage(
        p.agent_id,
        p.image_id,
        draftWriter(ctx, p),
      ),
    };
  },

  "agents.draft_set_image_edits": async (params, ctx) => {
    const p = parse("agents.draft_set_image_edits", params);

    return {
      draft: setComposerDraftImageEdits(
        p.agent_id,
        p.image_id,
        p.edits,
        draftWriter(ctx, p),
      ),
    };
  },

  "agents.draft_set_elements": async (params, ctx) => {
    const p = parse("agents.draft_set_elements", params);

    return {
      draft: setComposerDraftElements(
        p.agent_id,
        p.picked_elements,
        draftWriter(ctx, p),
      ),
    };
  },

  "agents.draft_clear": async (params, ctx) => {
    const p = parse("agents.draft_clear", params);
    clearComposerDraft(p.agent_id, draftWriter(ctx, p));

    return { accepted: true };
  },

  "agents.queue_remove": async (params) => {
    const { agent_id, id } = parse("agents.queue_remove", params);
    removeQueuedMessage(agent_id, id);

    return { accepted: true };
  },

  "agents.queue_update": async (params) => {
    const { agent_id, id, message } = parse("agents.queue_update", params);
    updateQueuedMessage(agent_id, id, message);

    return { accepted: true };
  },

  "agents.queue_send_now": async (params) => {
    const { agent_id, id } = parse("agents.queue_send_now", params);
    requireAgent(agent_id);
    const { sendQueuedMessageNow } =
      await import("../agent/conversation/hostDriver");

    return control(() => sendQueuedMessageNow(agent_id, id));
  },

  "agents.rewind": async (params) => {
    const { agent_id, message_id, text } = parse("agents.rewind", params);
    requireAgent(agent_id);
    // Loaded on use: the conversation stack reaches back to this gateway for push.
    const { rewindAgent } = await import("../agent/conversation/actions");
    await control(() =>
      rewindAgent(agent_id, message_id, { resend: { text } }),
    );

    return { accepted: true };
  },

  "agents.fork": async (params, ctx) => {
    const { agent_id, message_id, into, description, branch } = parse(
      "agents.fork",
      params,
    );
    if (ctx.scope) {
      throw new GatewayError("capability_denied", "agents.fork");
    }
    requireAgent(agent_id);
    const { forkChatAt } = await import("../agent/conversation/forkAt");
    const forked = await control(() =>
      forkChatAt(agent_id, message_id, into, { description, branch }),
    );
    const agent = appState.agents.get(forked.agent.agent_id);
    if (!agent) {
      throw new GatewayError("internal", "forked agent vanished");
    }

    return { session_id: forked.sessionId, agent: toRemoteAgentStatus(agent) };
  },

  "agents.transfer": async (params, ctx) => {
    const { agent_id, session_id, repo_root } = parse(
      "agents.transfer",
      params,
    );
    if (ctx.scope) {
      throw new GatewayError("capability_denied", "agents.transfer");
    }
    requireAgent(agent_id);
    if (!session_id === !repo_root) {
      throw new GatewayError(
        "bad_request",
        "session_id or repo_root, not both",
      );
    }
    if (session_id) {
      requireSession(session_id);
    }
    const { transferAgent } = await import("../agent/conversation/transfer");
    const moved = await control(() =>
      transferAgent(
        agent_id,
        session_id ? { sessionId: session_id } : { repoRoot: repo_root! },
      ),
    );
    const agent = moved.agent && appState.agents.get(moved.agent.agent_id);

    return {
      session_id: moved.sessionId,
      agent: agent ? toRemoteAgentStatus(agent) : null,
    };
  },

  "agents.resume": async (params) => {
    const { agent_id, via } = parse("agents.resume", params);
    requireAgent(agent_id);
    const { resumeStoppedAgent } = await import("../agent/resumeInPlace");
    await control(() => resumeStoppedAgent(agent_id, via));
    const agent = appState.agents.get(agent_id);
    if (!agent) {
      throw new GatewayError("internal", "resumed agent vanished");
    }

    return { agent: toRemoteAgentStatus(agent) };
  },

  "agents.continue_on_runner": async (params, ctx) => {
    const { agent_id, runner_id, source } = parse(
      "agents.continue_on_runner",
      params,
    );
    if (ctx.scope) {
      throw new GatewayError("capability_denied", "agents.continue_on_runner");
    }
    requireAgent(agent_id);
    requireKnownRunner(runner_id);
    // Through the registry: importing the service here closes an import cycle.
    const info = await control(() =>
      invokeCommand("continue_agent_on_runner", {
        agentId: agent_id,
        runnerId: runner_id,
        source,
      }),
    );
    const agent = appState.agents.get((info as { agent_id: string }).agent_id);
    if (!agent) {
      throw new GatewayError("internal", "continued agent vanished");
    }

    return { agent: toRemoteAgentStatus(agent) };
  },

  "agents.switch_runner": async (params, ctx) => {
    const { agent_id, runner_id, model } = parse(
      "agents.switch_runner",
      params,
    );
    if (ctx.scope) {
      throw new GatewayError("capability_denied", "agents.switch_runner");
    }
    requireAgent(agent_id);
    requireKnownRunner(runner_id);
    // Through the registry: importing the service here closes an import cycle.
    const result = await control(() =>
      invokeCommand("switch_agent_runner", {
        agentId: agent_id,
        runnerId: runner_id,
        model: model ?? null,
      }),
    );

    return result as { deferred: boolean };
  },

  "agents.ask_side": async (params) => {
    const { agent_id, question } = parse("agents.ask_side", params);
    requireAgent(agent_id);
    const { askSideQuestion } = await import("../agent/sideQuestion");

    return control(() => askSideQuestion(agent_id, question));
  },

  "sessions.create": async (params) => {
    const {
      repo_root,
      branch,
      description,
      use_existing_branch,
      base_branch,
      parent_session_id,
      prompt,
      model,
      permission_mode,
      runner_id,
      claude_account_id,
      images,
      linear_issue,
      github_issue,
    } = parse("sessions.create", params);
    // Before setup finishes and its agent starts, so that agent runs on the account picked.
    const pin = async (sessionId: string): Promise<void> => {
      if (claude_account_id) {
        await control(() => pinSessionAccount(sessionId, claude_account_id));
      }
    };
    requireKnownRepoRoot(repo_root);
    requireRemotePermissionMode(permission_mode);
    requireKnownRunner(runner_id);
    const issueRef = issueRefFor(repo_root, linear_issue, github_issue);
    if (issueRef) {
      const start = await control(() =>
        prepareIssueStart(issueRef, prompt ?? ""),
      );
      const session = await control(() =>
        createSession(
          repo_root,
          start.branch,
          start.description,
          false,
          base_branch,
          undefined,
          {
            linkedIssue: start.linkedIssue,
            designRefs: start.designRefs,
            parentSessionId: parent_session_id,
          },
        ),
      );
      await pin(session.id);
      startAgentWhenReady(session.id, start.prompt, {
        model,
        permissionMode: permission_mode,
        runnerId: runner_id,
        images: start.images,
      }).catch(() => {});

      return { session: toRemoteSession(session) };
    }
    const session = await control(() =>
      createSession(
        repo_root,
        branch,
        // Named from the prompt when the client left the description out.
        description.trim() || prompt?.trim() || "",
        use_existing_branch,
        base_branch,
        undefined,
        { parentSessionId: parent_session_id },
      ),
    );
    await pin(session.id);
    if (prompt?.trim()) {
      startAgentWhenReady(session.id, prompt, {
        model,
        permissionMode: permission_mode,
        runnerId: runner_id,
        images,
      }).catch(() => {});
    }

    return { session: toRemoteSession(session) };
  },

  "sessions.create_compare": async (params) => {
    const p = parse("sessions.create_compare", params);
    requireKnownRepoRoot(p.repo_root);
    requireRemotePermissionMode(p.permission_mode);
    for (const slot of p.slots) {
      requireKnownRunner(slot.runner_id);
    }
    const run = await control(() =>
      createCompareRun({
        repoRoot: p.repo_root,
        description: p.description,
        baseBranch: p.base_branch,
        prompt: p.prompt,
        images: p.images,
        permissionMode: p.permission_mode,
        linearIssue: p.linear_issue,
        githubIssue: p.github_issue,
        slots: p.slots,
      }),
    );

    return {
      group_id: run.groupId,
      sessions: run.sessions.map(toRemoteSession),
    };
  },

  "sessions.compare": async (params) => {
    const { group_id } = parse("sessions.compare", params);
    const slots = await control(() => scoreCompareRun(group_id));

    return { slots };
  },

  "sessions.compare_screenshot": async (params) => {
    const { session_id } = parse("sessions.compare_screenshot", params);
    requireSession(session_id);

    return compareScreenshot(session_id);
  },

  "sessions.keep_compare": async (params) => {
    const { session_id, land, strategy, delete_others } = parse(
      "sessions.keep_compare",
      params,
    );
    requireSession(session_id);
    const kept = await control(() =>
      keepCompareSlot({
        sessionId: session_id,
        land,
        strategy,
        deleteOthers: delete_others,
      }),
    );

    return { pull_request_url: kept.pullRequestUrl, deleted: kept.deleted };
  },

  "scratch_pads.create": async (params) => {
    const { name } = parse("scratch_pads.create", params);
    const session = await control(() => createScratchPad({ name }));

    return { session: toRemoteSession(session) };
  },

  "triage.start": async (params) => {
    const problem = parse("triage.start", params);
    // Lazy: the manager starts agents, and agentService reaches back here.
    const { startTriage } = await import("../triage/manager");
    const { session, agent } = await control(() => startTriage(problem));
    const status = appState.agents.get(agent.agent_id);
    if (!status) {
      throw new GatewayError("internal", "triage agent vanished");
    }

    return {
      session: toRemoteSession(session),
      agent: toRemoteAgentStatus(status),
    };
  },

  "sessions.files": async (params) => {
    const { session_id } = parse("sessions.files", params);
    const files = await control(() => listSessionFiles(session_id));

    return { files };
  },

  "mcp.app_for_tool": async (params) => {
    const { session_id, tool_name } = parse("mcp.app_for_tool", params);
    requireSession(session_id);

    return mcpAppForTool(session_id, tool_name);
  },

  "files.read": async (params) => {
    const { session_id, path } = parse("files.read", params);
    requireSession(session_id);

    return control(() => readSessionFile(session_id, path));
  },

  "files.read_bytes": async (params) => {
    const { session_id, path } = parse("files.read_bytes", params);
    requireSession(session_id);

    return control(() => readSessionFileBytes(session_id, path));
  },

  "files.read_range": async (params) => {
    const { session_id, path, offset, length } = parse(
      "files.read_range",
      params,
    );
    requireSession(session_id);

    return control(() =>
      readSessionFileRange(session_id, path, offset, length),
    );
  },

  "files.search": async (params) => {
    const p = parse("files.search", params);
    requireSession(p.session_id);

    return control(() => searchSessionFiles(p));
  },

  "files.search_cancel": async (params) => {
    const { session_id, search_id } = parse("files.search_cancel", params);

    return cancelSessionSearch(session_id, search_id);
  },

  "sessions.resolve_mention_path": async (params, ctx) => {
    const { session_id, query } = parse(
      "sessions.resolve_mention_path",
      params,
    );
    // Confine browsing to the session worktree plus registered projects so a
    // remote can @-mention a backend file in another project, but not read
    // arbitrary paths like `~/.ssh` or `/etc`. The app on this machine browses the whole disk.
    // A huddle guest gets the session worktree only.
    const projectRoots = ctx.console
      ? undefined
      : ctx.scope
        ? []
        : collectAllProjects().map((p) => p.path);
    const { entries, resolvedPath } = await control(() =>
      resolveMentionPath(session_id, query, projectRoots),
    );

    return {
      entries: entries.map((e) => ({ name: e.name, is_dir: e.is_dir })),
      resolved_path: resolvedPath,
    };
  },

  "sessions.upload_attachment": async (params) => {
    const { session_id, name, data } = parse(
      "sessions.upload_attachment",
      params,
    );
    requireSession(session_id);

    return control(() => saveSessionAttachment(session_id, name, data));
  },

  "sessions.delete": async (params) => {
    const { id, delete_branch, skip_teardown } = parse(
      "sessions.delete",
      params,
    );
    requireSession(id);
    await control(() =>
      deleteSession(id, delete_branch, { skipTeardown: skip_teardown }),
    );

    return { accepted: true };
  },

  "sessions.pause": async (params) => {
    const { session_id } = parse("sessions.pause", params);
    requireSession(session_id);

    return control(() => pauseSession(session_id, "manual"));
  },

  "sessions.resume": async (params) => {
    const { session_id } = parse("sessions.resume", params);
    requireSession(session_id);
    await control(() => resumeSession(session_id));

    return { accepted: true };
  },

  "sessions.rename": async (params) => {
    const { id, display_name } = parse("sessions.rename", params);
    requireSession(id);
    await control(() => renameSession(id, display_name));

    return { accepted: true };
  },

  "sessions.set_muted": async (params) => {
    const { session_id, muted } = parse("sessions.set_muted", params);
    requireSession(session_id);
    await control(() => setSessionMuted(session_id, muted));

    return { accepted: true };
  },

  "sessions.rename_branch": async (params) => {
    const { id, branch } = parse("sessions.rename_branch", params);
    requireSession(id);
    await control(() => renameSessionBranch(id, branch));

    return { accepted: true };
  },

  "sessions.make_cross_project": async (params) => {
    const { id, repo_roots } = parse("sessions.make_cross_project", params);
    requireSession(id);
    requireKnownRepoRoots(repo_roots);
    const result = await control(() => makeCrossProjectSession(id, repo_roots));

    return {
      session: toRemoteSession(result.session),
      failed: result.failed,
    };
  },

  "sessions.set_base_branch": async (params) => {
    const { id, base_branch } = parse("sessions.set_base_branch", params);
    requireSession(id);
    await control(() => setSessionBaseBranch(id, base_branch));

    return { accepted: true };
  },

  "sessions.retry_setup": async (params) => {
    const { id } = parse("sessions.retry_setup", params);
    requireSession(id);
    await control(() => retrySessionSetup(id));

    return { accepted: true };
  },

  "sessions.mark_ready": async (params) => {
    const { id } = parse("sessions.mark_ready", params);
    requireSession(id);
    const session = appState.sessions.get(id)!;
    const failed = typeof session.status === "object";
    await control(() => clearSessionSetupError(id));
    // The session's prompt was dropped when setup failed; hand it to an agent
    // now, same as the desktop's "Mark as ready".
    const prompt = session.description.trim();
    if (failed && prompt) {
      startAgentWhenReady(id, prompt).catch(() => {});
    }

    return { accepted: true };
  },

  "sessions.watch_pull_request": async (params) => {
    const { session_id, watching } = parse(
      "sessions.watch_pull_request",
      params,
    );
    requireSession(session_id);
    // Loaded on use: the watcher wakes agents through the conversation stack.
    const { unwatchPullRequest, watchPullRequest } =
      await import("../github/prWatch/watcher");
    if (watching) {
      await control(() => watchPullRequest(session_id, { via: "ui" }));
    } else {
      await control(() => unwatchPullRequest(session_id, "ui"));
    }

    return { watching: isPullRequestWatched(session_id) };
  },

  "sessions.settle": async (params) => {
    const { session_id, settled } = parse("sessions.settle", params);
    requireSession(session_id);
    await control(() => setSessionSettled(session_id, settled));

    return { accepted: true };
  },

  "sessions.set_status": async (params) => {
    const { session_id, status, note } = parse("sessions.set_status", params);
    requireSession(session_id);
    await control(() => setSessionStatus(session_id, status, note, "user"));

    return { accepted: true };
  },

  "sessions.archive": async (params) => {
    const { session_id, archived } = parse("sessions.archive", params);
    requireSession(session_id);
    await control(() => setSessionArchived(session_id, archived));

    return { accepted: true };
  },

  "sessions.set_unread": async (params) => {
    const { session_id, unread } = parse("sessions.set_unread", params);
    requireSession(session_id);
    await control(() => setSessionUnread(session_id, unread));

    return { accepted: true };
  },

  "sessions.snooze": async (params) => {
    const { session_id, until } = parse("sessions.snooze", params);
    requireSession(session_id);
    await control(() => snoozeSession(session_id, until));

    return { accepted: true };
  },

  "terminals.list": async (params) => {
    const { session_id } = parse("terminals.list", params);
    requireSession(session_id);

    return {
      terminals: listTerminals(session_id).map((t) => ({
        id: t.id,
        title: t.title,
        run_title: t.runTitle,
      })),
    };
  },

  "terminals.read": async (params) => {
    const { terminal_id } = parse("terminals.read", params);
    const terminal = appState.terminals.get(terminal_id);
    if (!terminal) {
      throw new GatewayError("not_found", `no terminal ${terminal_id}`);
    }
    const read = readTerminalOutput(terminal_id, {
      tailBytes: TERMINAL_READ_TAIL,
    });

    return {
      output: read.output,
      running: read.running,
      exit_code: read.exitCode,
      truncated:
        terminal.outputLog.length > TERMINAL_READ_TAIL || read.droppedBytes > 0,
    };
  },

  "terminals.scrollback": async (params) => {
    const { terminal_id } = parse("terminals.scrollback", params);
    if (!appState.terminals.has(terminal_id)) {
      throw new GatewayError("not_found", `no terminal ${terminal_id}`);
    }
    const scrollback = terminalScrollback(terminal_id);

    return {
      data: scrollback.data,
      truncated: scrollback.truncated,
      exit_code: scrollback.exitCode,
    };
  },

  "sessions.git_status": async (params) => {
    const { session_id } = parse("sessions.git_status", params);
    requireSession(session_id);
    const [s, diff] = await control(() =>
      Promise.all([gitStatus(session_id), computeSessionDiffStats(session_id)]),
    );

    return {
      status: {
        branch: s.branch,
        upstream: s.upstream,
        ahead: s.ahead,
        behind: s.behind,
        dirty_count: s.dirtyCount,
        stash_count: s.stashCount,
        conflict_count: s.conflictCount,
        detached: s.detached,
        last_fetch_at: s.lastFetchAt,
        in_progress: s.inProgress
          ? {
              kind: s.inProgress.kind,
              head: s.inProgress.head,
              onto: s.inProgress.onto,
            }
          : null,
        diff_additions: diff.additions,
        diff_deletions: diff.deletions,
      } satisfies RemoteGitStatus,
    };
  },

  "sessions.branches": async (params) => {
    const { session_id } = parse("sessions.branches", params);
    requireSession(session_id);
    const [local, remote] = await control(() =>
      Promise.all([
        gitListLocalBranches(session_id),
        gitListRemoteBranches(session_id),
      ]),
    );
    const localNames = new Set(local.map((b) => b.name));
    const repoRoot = appState.sessions.get(session_id)?.repo_root;
    const pinned = new Set(repoRoot ? listPinnedBranches(repoRoot) : []);
    const branches: RemoteGitBranch[] = [
      ...local.map((b) => ({
        name: b.name,
        scope: "local" as const,
        is_current: b.isCurrent,
        pinned: pinned.has(b.name),
        upstream: b.upstream,
        ahead: b.ahead,
        behind: b.behind,
        last_commit_subject: b.lastCommit?.subject,
        last_commit_at: b.lastCommit?.timestamp,
      })),
      // Remote-only branches: checking one out DWIMs a local tracking branch.
      ...remote
        .filter((b) => !localNames.has(b.branchName))
        .map((b) => ({
          name: b.branchName,
          scope: "remote" as const,
          remote: b.remote,
          is_current: false,
          ahead: 0,
          behind: 0,
          last_commit_subject: b.lastCommit?.subject,
          last_commit_at: b.lastCommit?.timestamp,
        })),
    ];

    return { branches };
  },

  "projects.remove": async (params) => {
    const { repo_root } = parse("projects.remove", params);
    requireKnownRepoRoot(repo_root);
    await control(() => removeRepoRoot(repo_root, "remote"));

    return { accepted: true };
  },

  "projects.create_folder": async (params) => {
    const { name, parent_id } = parse("projects.create_folder", params);

    return {
      folder: await control(() => createProjectFolder(name, parent_id ?? null)),
    };
  },

  "projects.rename_folder": async (params) => {
    const { folder_id, name } = parse("projects.rename_folder", params);
    await control(() => renameProjectFolder(folder_id, name));

    return { accepted: true };
  },

  "projects.delete_folder": async (params) => {
    const { folder_id } = parse("projects.delete_folder", params);
    await control(() => deleteProjectFolder(folder_id));

    return { accepted: true };
  },

  "projects.set_folder_appearance": async (params) => {
    const { folder_id, color, icon } = parse(
      "projects.set_folder_appearance",
      params,
    );
    await control(() => setProjectFolderAppearance(folder_id, color, icon));

    return { accepted: true };
  },

  "projects.set_color": async (params) => {
    const { repo_root, color } = parse("projects.set_color", params);
    requireKnownRepoRoot(repo_root);
    await control(() => setProjectColor(repo_root, color));

    return { accepted: true };
  },

  "projects.set_muted": async (params) => {
    const { repo_root, muted } = parse("projects.set_muted", params);
    requireKnownRepoRoot(repo_root);
    await control(() => setProjectMuted(repo_root, muted));

    return { accepted: true };
  },

  "projects.move_to_folder": async (params) => {
    const { repo_root, folder_id } = parse("projects.move_to_folder", params);
    requireKnownRepoRoot(repo_root);
    await control(() => moveProjectToFolder(repo_root, folder_id));

    return { accepted: true };
  },

  "projects.reorder": async (params) => {
    const { repo_root, folder_id, before_repo_root } = parse(
      "projects.reorder",
      params,
    );
    requireKnownRepoRoot(repo_root);
    await control(() => reorderProject(repo_root, folder_id, before_repo_root));

    return { accepted: true };
  },

  "projects.reorder_folder": async (params) => {
    const { folder_id, parent_id, before_folder_id } = parse(
      "projects.reorder_folder",
      params,
    );
    await control(() =>
      reorderProjectFolder(folder_id, parent_id, before_folder_id),
    );

    return { accepted: true };
  },

  "projects.base_branches": async (params) => {
    const { repo_root } = parse("projects.base_branches", params);
    requireKnownRepoRoot(repo_root);
    const branches = await listAllBranches(repo_root);
    const config = readArgusConfig(repo_root);

    return {
      local: branches.local,
      origin_refs: branches.originRefs,
      protected_branches: config.protected_branches,
      default_base_branch: config.default_base_branch || null,
    };
  },

  "sessions.checkout": async (params) => {
    const { session_id, branch, dirty } = parse("sessions.checkout", params);
    requireSession(session_id);
    try {
      if (dirty === "stash") {
        await gitStashAndCheckout(session_id, { branch });
      } else if (dirty === "discard") {
        await gitDiscardAndCheckout(session_id, { branch });
      } else {
        await gitCheckout(session_id, { branch });
      }
    } catch (err) {
      // Report a dirty tree back instead of failing, so the client can offer
      // stash/discard the way the desktop's checkout dialog does.
      if (err instanceof GitError && err.kind === "dirty-working-tree") {
        return { accepted: false, blocked_by: "dirty" as const };
      }
      throw new GatewayError(
        "bad_request",
        err instanceof Error ? err.message : String(err),
      );
    }

    return { accepted: true };
  },

  "sessions.create_branch": async (params) => {
    const { session_id, name, start_point, checkout } = parse(
      "sessions.create_branch",
      params,
    );
    requireSession(session_id);
    await control(() =>
      gitCreateBranch(session_id, {
        name,
        startPoint: start_point,
        checkout: checkout ?? true,
      }),
    );

    return { accepted: true };
  },

  "sessions.delete_branch": async (params) => {
    const { session_id, name, force } = parse("sessions.delete_branch", params);
    requireSession(session_id);
    try {
      await gitDeleteBranch(session_id, { name, force });
    } catch (err) {
      // Unmerged commits are a question for the user, not a failure — the
      // client re-sends with force once they confirm.
      if (!force && isUnmergedBranch(err)) {
        return { accepted: false, blocked_by: "unmerged" as const };
      }
      throw new GatewayError(
        "bad_request",
        err instanceof Error ? err.message : String(err),
      );
    }

    return { accepted: true };
  },

  "sessions.branch_log": async (params) => {
    const { session_id, branch, count } = parse("sessions.branch_log", params);
    requireSession(session_id);

    return {
      commits: await control(() => branchLog(session_id, branch, count)),
    };
  },

  "sessions.commit_diff": async (params) => {
    const { session_id, hash } = parse("sessions.commit_diff", params);
    requireSession(session_id);

    return { diff: await control(() => commitDiff(session_id, hash)) };
  },

  "sessions.compare_branches": async (params) => {
    const { session_id, left, right } = parse(
      "sessions.compare_branches",
      params,
    );
    requireSession(session_id);

    return await control(() => compareBranches(session_id, left, right));
  },

  "sessions.branch_pr_url": async (params) => {
    const { session_id, branch } = parse("sessions.branch_pr_url", params);
    requireSession(session_id);

    return { url: await control(() => branchPrUrl(session_id, branch)) };
  },

  // A merge or rebase that stops on conflicts comes back as git's message;
  // resolving it is a desktop job.
  "sessions.merge_branch": async (params) => {
    const { session_id, from, squash } = parse("sessions.merge_branch", params);
    requireSession(session_id);
    await control(() => mergeIntoCurrent(session_id, from, squash ?? false));

    return { accepted: true };
  },

  "sessions.rebase_current": async (params) => {
    const { session_id, onto } = parse("sessions.rebase_current", params);
    requireSession(session_id);
    await control(() => rebaseCurrent(session_id, onto));

    return { accepted: true };
  },

  "sessions.push_branch": async (params) => {
    const { session_id, branch, remote, set_upstream, force_with_lease } =
      parse("sessions.push_branch", params);
    requireSession(session_id);

    return {
      output: await control(() =>
        pushBranch(session_id, {
          branch,
          remote,
          setUpstream: set_upstream,
          forceWithLease: force_with_lease,
        }),
      ),
    };
  },

  "sessions.pull": async (params) => {
    const { session_id, strategy } = parse("sessions.pull", params);
    requireSession(session_id);

    return { output: await control(() => pullCurrent(session_id, strategy)) };
  },

  "sessions.rename_local_branch": async (params) => {
    const { session_id, from, to } = parse(
      "sessions.rename_local_branch",
      params,
    );
    requireSession(session_id);
    await control(() => renameLocalBranch(session_id, from, to));

    return { accepted: true };
  },

  "sessions.pin_branch": async (params) => {
    const { session_id, branch, pinned } = parse("sessions.pin_branch", params);
    requireSession(session_id);

    return {
      pinned: await control(() => setBranchPinned(session_id, branch, pinned)),
    };
  },

  "sessions.diff": async (params) => {
    const { session_id, mode, checkpoint_id, branch } = parse(
      "sessions.diff",
      params,
    );
    requireSession(session_id);
    const session = appState.sessions.get(session_id);
    if (mode === "stack" || mode === "layer") {
      if (mode === "layer" && !branch) {
        throw "Name the stack layer to diff";
      }
      const diff = await control(async () => {
        const { from, to } = await sessionDiffRange(
          session_id,
          mode === "stack"
            ? { kind: "stack" }
            : { kind: "layer", branch: branch! },
        );

        return git(session?.path ?? "", ["diff", from, to]);
      });

      return { diff, base_branch: session?.base_branch ?? null };
    }
    if (mode === "pull_request") {
      return control(async () => {
        const { from, to, moved } = await pullRequestDiffRange(session_id);
        const diff = await git(session?.path ?? "", ["diff", from, to]);

        return {
          diff,
          base_branch: session?.base_branch ?? null,
          head_sha: to,
          moved,
        };
      });
    }
    if (mode === "turn") {
      const diff = await control(async () => {
        const { from, to } = await sessionDiffRange(session_id, {
          kind: "turn",
          checkpointId: checkpoint_id,
        });

        return git(session?.path ?? "", ["diff", from, to]);
      });

      return { diff, base_branch: session?.base_branch ?? null };
    }
    // `git diff` skips untracked files, which the changed-file count includes.
    const withUntracked =
      mode === "working" ||
      (session?.kind !== "project_root" && !!session?.base_branch);
    const diff = await control(async () => {
      const tracked =
        mode === "working"
          ? await getSessionFullDiff(session_id)
          : await getSessionBranchDiff(session_id, {});

      return withUntracked
        ? tracked + (await getSessionUntrackedDiff(session_id))
        : tracked;
    });
    const base = session?.base_branch ?? null;

    return { diff, base_branch: base };
  },
  "sessions.viewed_files": async (params) => {
    const { session_id, mode } = parse("sessions.viewed_files", params);
    requireSession(session_id);

    return { files: await getSessionViewedFiles(session_id, mode ?? "branch") };
  },
  "sessions.set_file_viewed": async (params) => {
    const { session_id, mode, path, viewed } = parse(
      "sessions.set_file_viewed",
      params,
    );
    requireSession(session_id);
    const diffMode = mode ?? "branch";
    await control(() =>
      setSessionFileViewed({
        sessionId: session_id,
        mode: diffMode,
        path,
        viewed,
      }),
    );

    return { files: await getSessionViewedFiles(session_id, diffMode) };
  },
  "sessions.turns": async (params) => {
    const { session_id } = parse("sessions.turns", params);
    requireSession(session_id);
    const turns = await listSessionTurns(session_id);

    return {
      turns: turns.map((t) => ({
        number: t.number,
        checkpoint_id: t.checkpointId,
        agent_id: t.agentId,
        prompt: t.prompt,
        timestamp: t.timestamp,
      })),
    };
  },
  "sessions.timeline": async (params) => {
    const { session_id } = parse("sessions.timeline", params);
    requireSession(session_id);
    const timeline = await control(() => getSessionTimeline(session_id));

    return {
      turns: timeline.turns.map((t) => ({
        number: t.number,
        checkpoint_id: t.checkpointId,
        agent_id: t.agentId,
        agent_title: t.agentTitle,
        prompt: t.prompt,
        timestamp: t.timestamp,
        available: t.available,
        finished: t.finished,
        files: t.files,
        additions: t.additions,
        deletions: t.deletions,
      })),
      restores: timeline.restores.map(remoteRestore),
      busy: timeline.busy,
    };
  },
  "sessions.line_attribution": async (params) => {
    const { session_id } = parse("sessions.line_attribution", params);
    requireSession(session_id);

    return control(() => getLineAttribution(session_id));
  },
  "sessions.restore_turn": async (params) => {
    const { session_id, checkpoint_id } = parse(
      "sessions.restore_turn",
      params,
    );
    requireSession(session_id);
    const restore = await control(() =>
      restoreToTurnEnd(session_id, checkpoint_id),
    );

    return { restore: remoteRestore(restore) };
  },
  "sessions.undo_restore": async (params) => {
    const { session_id, restore_id } = parse("sessions.undo_restore", params);
    requireSession(session_id);
    await control(() => undoTurnRestore(session_id, restore_id));

    return { ok: true as const };
  },
  "sessions.diff_range": async (params) => {
    const { session_id, scope, checkpoint_id, branch } = parse(
      "sessions.diff_range",
      params,
    );
    requireSession(session_id);

    if (scope === "pull_request") {
      return control(() => pullRequestDiffRange(session_id));
    }
    let diffScope: DiffScope;
    if (scope === "branch" || scope === "stack") {
      diffScope = { kind: scope };
    } else if (scope === "layer") {
      if (!branch) {
        throw "Name the stack layer to diff";
      }
      diffScope = { kind: "layer", branch };
    } else {
      diffScope = { kind: "turn", checkpointId: checkpoint_id };
    }

    return control(() => sessionDiffRange(session_id, diffScope));
  },
  "sessions.stack": async (params) => {
    const { session_id } = parse("sessions.stack", params);
    requireSession(session_id);

    return { stack: await readSessionStack(session_id) };
  },
  "sessions.commit": async (params) => {
    const { session_id, message, stage_all, amend, sign_off, sign } = parse(
      "sessions.commit",
      params,
    );
    requireSession(session_id);
    const output = await control(async () => {
      // A phone reviews whole files, so everything goes in unless the caller
      // says otherwise — a commit of nothing is the confusing alternative.
      if (stage_all !== false) {
        await stageAll(session_id);
      }

      return await gitCommit(session_id, message, amend ?? false, {
        signOff: sign_off,
        sign,
      });
    });

    return { output };
  },

  "sessions.draft_commit_message": async (params) => {
    const { session_id, all_changes } = parse(
      "sessions.draft_commit_message",
      params,
    );
    requireSession(session_id);

    return await control(() =>
      draftCommitMessage(session_id, all_changes ?? false),
    );
  },
  "sessions.commit_identity": async (params) => {
    const { session_id } = parse("sessions.commit_identity", params);
    requireSession(session_id);
    const [[name, email], canSign] = await control(() =>
      Promise.all([getGitAuthor(session_id), canSignCommits(session_id)]),
    );

    return { name, email, can_sign: canSign };
  },
  "sessions.stashes": async (params) => {
    const { session_id } = parse("sessions.stashes", params);
    requireSession(session_id);

    return { stashes: await gitStashList(session_id) };
  },
  "sessions.stash_apply": async (params) => {
    const { session_id, index, drop } = parse("sessions.stash_apply", params);
    requireSession(session_id);
    const output = await control(async () => {
      const applied = await gitStashApply(session_id, index);

      // Dropped only once the apply went through, so a conflict keeps it.
      return drop
        ? `${applied}\n${await gitStashDrop(session_id, index)}`.trim()
        : applied;
    });

    return { output };
  },
  "sessions.stash_drop": async (params) => {
    const { session_id, index } = parse("sessions.stash_drop", params);
    requireSession(session_id);

    return { output: await control(() => gitStashDrop(session_id, index)) };
  },
  "sessions.tags": async (params) => {
    const { session_id } = parse("sessions.tags", params);
    requireSession(session_id);

    return { tags: await gitListTags(session_id) };
  },
  "sessions.push": async (params) => {
    const { session_id } = parse("sessions.push", params);
    requireSession(session_id);
    const result = await control(() => pushSessionBranch(session_id));

    return {
      branch: result.branch,
      remote: result.remoteName,
      pr_url: result.prUrl,
    };
  },
  "sessions.merge_blockers": async (params) => {
    const { session_id } = parse("sessions.merge_blockers", params);
    requireSession(session_id);
    const blockers = await control(() => getSessionMergeBlockers(session_id));

    return { blockers };
  },
  "sessions.merge_conflicts": async (params) => {
    const { session_id } = parse("sessions.merge_conflicts", params);
    requireSession(session_id);

    return { files: await getSessionConflicts(session_id) };
  },
  "sessions.fix_conflicts": async (params) => {
    const { session_id } = parse("sessions.fix_conflicts", params);
    requireSession(session_id);
    const { agent_id } = await control(() => startConflictFix(session_id));

    return { agent_id };
  },
  "sessions.merge_base": async (params) => {
    const { session_id, strategy } = parse("sessions.merge_base", params);
    requireSession(session_id);
    // The host refuses a protected base branch and pre-checks for conflicts,
    // so nothing extra is gated here.
    await control(() => mergeSessionIntoBase(session_id, strategy));

    return { accepted: true };
  },
  "sessions.restack": async (params) => {
    const { session_id } = parse("sessions.restack", params);
    requireSession(session_id);

    return control(() => restackSession(session_id));
  },
  "sessions.land_stack": async (params) => {
    const { session_id, strategy } = parse("sessions.land_stack", params);
    requireSession(session_id);

    return control(() => landStack(session_id, strategy));
  },
  "automations.list": async () => remoteAutomations(),
  "automations.upcoming": async (params) => {
    const { viewed } = parse("automations.upcoming", params);

    return { runs: viewUpcoming(viewed === true) };
  },
  "automations.runs": async (params) =>
    remoteAutomationRuns(parse("automations.runs", params)),
  "automations.scratch_runs": async (params) =>
    remoteScratchRuns(parse("automations.scratch_runs", params)),
  "automations.run": async (params) => {
    const { run_id } = parse("automations.run", params);
    const detail = remoteAutomationRun(run_id);
    if (!detail) {
      throw new GatewayError("not_found", `no run ${run_id}`);
    }

    return detail;
  },
  "automations.get": async (params) => {
    const { automation_id } = parse("automations.get", params);
    const detail = remoteAutomation(automation_id);
    if (!detail) {
      throw new GatewayError("not_found", `no automation ${automation_id}`);
    }

    return detail;
  },
  "automations.sources": async () => await remoteSignalSources(),
  "automations.runners": async () => remoteRunners(),
  "automations.create": async (params) => {
    const { input } = parse("automations.create", params);
    requireKnownRepoRoots(input.repo_roots);

    return await control(() => createRemoteAutomation(input));
  },
  "automations.update": async (params) => {
    const { automation_id, patch } = parse("automations.update", params);
    if (patch.repo_roots) {
      requireKnownRepoRoots(patch.repo_roots);
    }

    return await control(() => updateRemoteAutomation(automation_id, patch));
  },
  "automations.revise_playbook": async (params) => {
    const { playbook, instruction, name } = parse(
      "automations.revise_playbook",
      params,
    );

    // Not wrapped in `control()`: nothing on the host changes. The rewrite
    // goes back to the phone, and only an `automations.update` saves it.
    return await revisePlaybook({ playbook, instruction, name });
  },
  "automations.memories": async (params) => {
    const { automation_id } = parse("automations.memories", params);
    if (!remoteAutomation(automation_id)) {
      throw new GatewayError("not_found", `no automation ${automation_id}`);
    }

    return { memories: listAutomationMemories(automation_id).memories };
  },
  "automations.save_memory": async (params) => {
    const { automation_id, memory } = parse("automations.save_memory", params);

    return await control(() => ({
      memory: saveAutomationMemory(automation_id, memory),
    }));
  },
  "automations.delete_memory": async (params) => {
    const { automation_id, name } = parse("automations.delete_memory", params);

    return await control(() => {
      deleteAutomationMemory(automation_id, name);

      return { accepted: true };
    });
  },
  "teammates.list": async () => ({
    teammates: teammateSummaries(),
    enabled: teammatesActive(),
  }),
  "teammates.get": async (params) => {
    const { teammate_id } = parse("teammates.get", params);
    if (!getTeammate(teammate_id)) {
      throw new GatewayError("not_found", `no teammate ${teammate_id}`);
    }

    return remoteTeammate(teammate_id);
  },
  "teammates.templates": async () => remoteTeammateTemplates(),
  "teammates.memories": async (params) => {
    const { teammate_id } = parse("teammates.memories", params);
    if (!getTeammate(teammate_id)) {
      throw new GatewayError("not_found", `no teammate ${teammate_id}`);
    }

    return { memories: listTeammateMemories(teammate_id) };
  },
  "teammates.create": async (params) => {
    const { input } = parse("teammates.create", params);
    requireKnownRepoRoots(input.scope?.repo_roots ?? []);
    requireKnownRunner(input.runner ?? undefined);

    return await control(() => ({ teammate: createBlankTeammate(input) }));
  },
  "teammates.update": async (params) => {
    const { teammate_id, patch, clear } = parse("teammates.update", params);
    requireKnownRepoRoots(patch.scope?.repo_roots ?? []);
    requireKnownRunner(patch.runner ?? undefined);

    return await control(() => ({
      teammate: updateTeammate(teammate_id, patch, clear),
    }));
  },
  "teammates.revise_soul": async (params) => {
    const { name, soul, instruction } = parse("teammates.revise_soul", params);

    return await control(() => reviseSoul({ name, soul, instruction }));
  },
  "teammates.delete": async (params) => {
    const { teammate_id, keep_duties } = parse("teammates.delete", params);

    return await control(async () => {
      await deleteTeammateWithThreads(teammate_id, keep_duties);

      return { accepted: true };
    });
  },
  "teammates.threads": async (params) => {
    const { teammate_id } = parse("teammates.threads", params);

    return { threads: listThreads(teammate_id) };
  },
  "teammates.open_thread": async (params) => {
    const { teammate_id, thread_id, fresh } = parse(
      "teammates.open_thread",
      params,
    );

    return await control(async () => {
      const opened = await openThread(teammate_id, {
        threadId: thread_id,
        fresh,
      });
      markTeammateReportsRead(teammate_id);

      return opened;
    });
  },
  "teammates.resume_thread": async (params) => {
    const { thread_id } = parse("teammates.resume_thread", params);

    return await control(() => resumeThread(thread_id, "app"));
  },
  "assistant.open": async (params, ctx) => {
    const { client, surface } = parse("assistant.open", params);

    return await control(() =>
      openAssistant(client, surface, ctx.device.device_id),
    );
  },
  "assistant.reset": async (params, ctx) => {
    const { client } = parse("assistant.reset", params);

    return await control(() => resetAssistant(client, ctx.device.device_id));
  },
  "assistant.undo": async (params) => {
    const { change_id } = parse("assistant.undo", params);

    return await control(async () => ({
      change: await undoChange(change_id),
    }));
  },
  "assistant.changes": async () => ({ changes: listChanges() }),
  "assistant.catch_up": async (params) => {
    const { change_id } = parse("assistant.catch_up", params);

    // Lazy: catch-up reaches the runner, which reaches the gateway.
    const { catchUpFromLine } = await import("../assistant/catchUp");

    return await control(async () => ({
      change: await catchUpFromLine(change_id),
    }));
  },
  "teammates.edit_slack_post": async (params) => {
    const { thread_id, ts, text } = parse("teammates.edit_slack_post", params);

    return await control(async () => {
      await editSlackPost(thread_id, ts, text);

      return { accepted: true };
    });
  },
  "teammates.delete_slack_post": async (params) => {
    const { thread_id, ts } = parse("teammates.delete_slack_post", params);

    return await control(async () => {
      await deleteSlackPost(thread_id, ts);

      return { accepted: true };
    });
  },
  "teammates.archive_thread": async (params) => {
    const { thread_id } = parse("teammates.archive_thread", params);

    return await control(async () => {
      await archiveThread(thread_id);

      return { accepted: true };
    });
  },
  "teammates.save_soul": async (params) => {
    const { teammate_id, soul } = parse("teammates.save_soul", params);

    return await control(() => {
      saveTeammateSoul(teammate_id, soul);

      return { accepted: true };
    });
  },
  "teammates.create_from_template": async (params) => {
    const { template_id, repo_roots } = parse(
      "teammates.create_from_template",
      params,
    );
    requireKnownRepoRoots(repo_roots);

    return await control(() => ({
      teammate: createTeammateFromTemplate(template_id, repo_roots),
    }));
  },
  "teammates.promote": async (params) => {
    const { automation_id, teammate_id, described } = parse(
      "teammates.promote",
      params,
    );

    return await control(() => ({
      teammate: promoteAutomation(automation_id, teammate_id, described),
    }));
  },
  "teammates.add_duty": async (params) => {
    const { teammate_id, input } = parse("teammates.add_duty", params);
    requireKnownRepoRoots(input.repo_roots);

    return await control(() => addRemoteDuty(teammate_id, input));
  },
  "teammates.remove_duty": async (params) => {
    const { automation_id } = parse("teammates.remove_duty", params);

    return await control(() => removeRemoteDuty(automation_id));
  },
  "teammates.save_memory": async (params) => {
    const { teammate_id, memory } = parse("teammates.save_memory", params);

    return await control(() => ({
      memory: saveTeammateMemory(teammate_id, memory),
    }));
  },
  "teammates.delete_memory": async (params) => {
    const { teammate_id, name } = parse("teammates.delete_memory", params);

    return await control(() => {
      deleteTeammateMemory(teammate_id, name);

      return { accepted: true };
    });
  },
  "automations.delete": async (params) => {
    const { automation_id } = parse("automations.delete", params);

    return await control(() => deleteRemoteAutomation(automation_id));
  },
  "automations.set_enabled": async (params) => {
    const { automation_id, enabled } = parse("automations.set_enabled", params);

    return await control(() =>
      setRemoteAutomationEnabled(automation_id, enabled),
    );
  },
  "automations.follow_add": async (params) => {
    const input = parse("automations.follow_add", params);

    return await control(() => addRemoteFollow(input));
  },
  "automations.follow_extend": async (params) => {
    const input = parse("automations.follow_extend", params);

    return await control(() => extendRemoteFollow(input));
  },
  "automations.follow_catch_up": async (params) => {
    const { automation_id, follow_ids } = parse(
      "automations.follow_catch_up",
      params,
    );
    const { catchUpFollows } = await import("../automation/catchUp");
    const run = await control(() =>
      catchUpFollows(automation_id, follow_ids, {
        by: "user",
        surface: "following_menu",
      }),
    );

    return { run: toRemoteAutomationRun(run) };
  },
  "automations.follow_remove": async (params) => {
    const input = parse("automations.follow_remove", params);

    return await control(() => removeRemoteFollow(input));
  },
  "automations.rotate_webhook": async (params) => {
    const { automation_id } = parse("automations.rotate_webhook", params);

    return await control(() => rotateRemoteWebhook(automation_id));
  },
  "automations.run_now": async (params) => {
    const { automation_id } = parse("automations.run_now", params);
    // Returns as soon as the record exists — a run that could not start is a
    // `skipped` record with the reason on it, not a thrown error.
    const run = await control(() =>
      startAutomationRun(automation_id, "manual (remote)"),
    );

    return { run: toRemoteAutomationRun(run) };
  },
  "automations.run_scratch": async (params) => {
    const input = parse("automations.run_scratch", params);
    requireKnownRepoRoots(input.repo_roots);

    return await control(() => startRemoteScratchRun(input));
  },
  "automations.save_scratch_run": async (params) => {
    const { run_id, name, description, enabled } = parse(
      "automations.save_scratch_run",
      params,
    );

    return await control(() =>
      saveRemoteScratchRun(run_id, { name, description, enabled }),
    );
  },
  "automations.cancel_run": async (params) => {
    const { run_id } = parse("automations.cancel_run", params);
    await control(() => cancelAutomationRun(run_id));

    return { accepted: true };
  },
  "automations.delete_run": async (params) => {
    const { run_id } = parse("automations.delete_run", params);
    if (!getAutomationRun(run_id)) {
      throw new GatewayError("not_found", `no run ${run_id}`);
    }
    await control(() => deleteRun(run_id));

    return { accepted: true };
  },
  "automations.calibration": async (params) => {
    const { automation_id } = parse("automations.calibration", params);
    if (!getAutomation(automation_id)) {
      throw new GatewayError("not_found", `no automation ${automation_id}`);
    }

    return calibrationFor(automation_id);
  },
  "automations.draft": async (params) => {
    const { description, timezone } = parse("automations.draft", params);

    // Spends the host's LLM, so it is gated like any other run.
    return control(() => remoteAutomationDraft(description, timezone));
  },
  "automations.default_autonomy": async (params) => {
    parse("automations.default_autonomy", params);

    return { autonomy: appDefaultAutonomy() };
  },
  "automations.set_default_autonomy": async (params) => {
    const { autonomy } = parse("automations.set_default_autonomy", params);
    await control(() => saveAppSettings({ default_autonomy: autonomy }));

    return { autonomy: appDefaultAutonomy() };
  },
  "worktrees.cleanup_preview": async (params) => {
    parse("worktrees.cleanup_preview", params);

    return previewCleanup();
  },
  "worktrees.cleanup_run": async (params) => {
    parse("worktrees.cleanup_run", params);

    return control(() => runCleanup("manual"));
  },
  "worktrees.set_cleanup_policy": async (params) => {
    const p = parse("worktrees.set_cleanup_policy", params);
    await control(() =>
      saveAppSettings({
        worktree_cleanup_enabled: p.enabled,
        worktree_cleanup_landed_days: p.landed_days,
        worktree_cleanup_idle_days: p.idle_days,
        worktree_cleanup_max_gb: p.max_gb,
      }),
    );

    return cleanupPolicy();
  },
  "disk.usage": async (params) => {
    parse("disk.usage", params);

    return diskUsage();
  },
  "disk.reclaim": async (params) => {
    const { categories } = parse("disk.reclaim", params);

    return control(() => reclaimDisk("manual", categories));
  },
  "disk.set_policy": async (params) => {
    const p = parse("disk.set_policy", params);

    return control(() => setDiskPolicy(p));
  },
  "integrations.list": async () => ({ integrations: listIntegrations() }),
  "slack.status": async () => remoteSlackStatus(),
  "integrations.connect_key": async (params) => {
    const { id, key } = parse("integrations.connect_key", params);

    return await control(async () => ({
      integration: await connectWithKey(id, key),
    }));
  },
  "integrations.disconnect": async (params) => {
    const { id } = parse("integrations.disconnect", params);

    return await control(() => {
      disconnectIntegration(id);

      return { integration: integrationStatus(id) };
    });
  },
  "slack.manifest": async () => ({ manifest: slackManifestJson() }),
  // Through the registry: importing the Slack service here closes an import cycle.
  "slack.connect": async (params) => {
    const { bot_token, app_token } = parse("slack.connect", params);
    const before = new Map(
      slackOverview().workspaces.map((w) => [w.team_id, w.claim_code]),
    );
    const overview = (await control(() =>
      invokeCommand("slack_connect", {
        botToken: bot_token,
        appToken: app_token,
      }),
    )) as SlackOverview;
    // Connecting mints a fresh claim code for an unowned workspace, or adds a new one.
    const connected =
      overview.workspaces.find(
        (w) =>
          !before.has(w.team_id) ||
          (w.claim_code !== null && w.claim_code !== before.get(w.team_id)),
      ) ?? null;
    const workspaces = overview.workspaces.map((w) => ({
      ...w,
      claim_code: w === connected ? w.claim_code : null,
    }));
    const status =
      workspaces.find((w) => w.team_id === connected?.team_id) ??
      remoteSlackStatus().status;

    return { status, workspaces };
  },
  "slack.disconnect": async (params) => {
    const { team_id } = parse("slack.disconnect", params);
    await control(() => invokeCommand("slack_disconnect", { teamId: team_id }));
    const remote = remoteSlackStatus();
    const status =
      remote.workspaces.find((w) => w.team_id === team_id) ?? remote.status;

    return { status, workspaces: remote.workspaces };
  },
  "slack.set_untagged_route": async (params) => {
    const { team_id, route, teammate_id } = parse(
      "slack.set_untagged_route",
      params,
    );
    await control(() =>
      invokeCommand("slack_set_untagged_route", {
        teamId: team_id,
        route,
        teammateId: teammate_id,
      }),
    );
    const remote = remoteSlackStatus();
    const status =
      remote.workspaces.find((w) => w.team_id === team_id) ?? remote.status;

    return { status, workspaces: remote.workspaces };
  },

  "linear.issues": async (params) => {
    const { query, scope, limit } = parse("linear.issues", params);
    const issues = await control(() =>
      listLinearIssues(query ?? null, limit ?? 30, scope),
    );

    return { issues };
  },
  "linear.issue": async (params) => {
    const { ref } = parse("linear.issue", params);
    const issue = await control(() => getLinearIssue(ref));
    // The picker falls back to the issue's own state without the workflow.
    const states = issue
      ? await linearTeamStates(issue.teamId).catch(() => [])
      : [];

    return { issue, states };
  },
  "linear.update_issue": async (params) => {
    const { issue_id, state_id, priority } = parse(
      "linear.update_issue",
      params,
    );
    if (state_id === undefined && priority === undefined) {
      throw new GatewayError("bad_request", "nothing to change");
    }
    const issue = await control(() =>
      updateLinearIssue(issue_id, { stateId: state_id, priority }),
    );

    return { issue };
  },
  "linear.comment": async (params) => {
    const { issue_id, body, parent_id } = parse("linear.comment", params);
    await control(() =>
      commentOnLinearIssueById(issue_id, body, parent_id ?? null),
    );

    return { accepted: true };
  },
  "figma.frame_details": async (params) => {
    const { url } = parse("figma.frame_details", params);

    return { details: await control(() => figmaFrameDetails(url)) };
  },
  "design.compare": async (params) => {
    const { url, platform, device_key } = parse("design.compare", params);
    const comparison = await control(async () => {
      const png = await devicePng(platform, device_key);
      if (!png) {
        throw new Error("Couldn't take a screenshot of that device.");
      }

      return compareToDesign(url, png, "app");
    });

    return { comparison };
  },

  "github.issues": async (params) => {
    const { repo_root, query, limit } = parse("github.issues", params);
    requireKnownRepoRoot(repo_root);
    const issues = await control(() =>
      searchGithubIssues(repo_root, query ?? "", limit ?? 30),
    );

    return { available: issues !== null, issues: issues ?? [] };
  },
  "github.pull_requests": async (params) => {
    const { repo_roots } = parse("github.pull_requests", params);
    const roots = repo_roots ?? collectAllProjects().map((p) => p.path);
    roots.forEach(requireKnownRepoRoot);

    return await remotePullRequests(roots);
  },
  "github.pull_request": async (params, ctx) => {
    const { repo, number } = parse("github.pull_request", params);
    await requireKnownRepoSlug(ctx, repo);

    return await remotePullRequest(repo, number);
  },
  "github.create_pull_request": async (params) => {
    const { session_id, title, body, draft } = parse(
      "github.create_pull_request",
      params,
    );
    requireSession(session_id);

    return await control(() =>
      createRemotePullRequest({
        sessionId: session_id,
        title,
        body,
        draft: draft ?? true,
      }),
    );
  },
  "github.pull_request_template": async (params) => {
    const { session_id } = parse("github.pull_request_template", params);
    requireSession(session_id);

    return remotePullRequestTemplate(session_id);
  },
  "github.fill_pull_request": async (params) => {
    const { session_id, title } = parse("github.fill_pull_request", params);
    requireSession(session_id);

    return await control(() => fillRemotePullRequest(session_id, title));
  },
  "github.merge_pull_request": async (params, ctx) => {
    const { repo, number, strategy, bypass } = parse(
      "github.merge_pull_request",
      params,
    );
    await requireKnownRepoSlug(ctx, repo);

    return await control(() =>
      mergeRemotePullRequest(repo, number, strategy, bypass),
    );
  },
  "github.comment_pull_request": async (params, ctx) => {
    const { repo, number, body } = parse("github.comment_pull_request", params);
    await requireKnownRepoSlug(ctx, repo);

    return await control(() => commentOnRemotePullRequest(repo, number, body));
  },
  "github.pull_request_diff": async (params, ctx) => {
    const { repo, number } = parse("github.pull_request_diff", params);
    await requireKnownRepoSlug(ctx, repo);

    return await remotePullRequestDiff(repo, number);
  },
  "github.pull_request_viewed_files": async (params, ctx) => {
    const { repo, number } = parse("github.pull_request_viewed_files", params);
    await requireKnownRepoSlug(ctx, repo);

    return await remotePullRequestViewedFiles(repo, number);
  },
  "github.set_pull_request_file_viewed": async (params, ctx) => {
    const p = parse("github.set_pull_request_file_viewed", params);
    await requireKnownRepoSlug(ctx, p.repo);

    return await control(() => setRemotePullRequestFileViewed(p));
  },
  "github.review_pull_request": async (params, ctx) => {
    const { repo, number, event, body, comments } = parse(
      "github.review_pull_request",
      params,
    );
    await requireKnownRepoSlug(ctx, repo);
    await control(() =>
      reviewRemotePullRequest(repo, number, { event, body, comments }),
    );

    return { accepted: true };
  },
  "github.close_pull_request": async (params, ctx) => {
    const { repo, number } = parse("github.close_pull_request", params);
    await requireKnownRepoSlug(ctx, repo);

    return await control(() => closeRemotePullRequest(repo, number));
  },
  "github.reopen_pull_request": async (params, ctx) => {
    const { repo, number } = parse("github.reopen_pull_request", params);
    await requireKnownRepoSlug(ctx, repo);
    await control(() => reopenPullRequest(remoteTarget(repo, number)));

    return { accepted: true };
  },
  "github.ready_pull_request": async (params, ctx) => {
    const { repo, number } = parse("github.ready_pull_request", params);
    await requireKnownRepoSlug(ctx, repo);
    await control(() => readyPullRequest(remoteTarget(repo, number)));

    return { accepted: true };
  },
  "github.edit_pull_request_body": async (params, ctx) => {
    const { repo, number, body } = parse(
      "github.edit_pull_request_body",
      params,
    );
    await requireKnownRepoSlug(ctx, repo);
    await control(() =>
      editPullRequestBody({ ...remoteTarget(repo, number), body }),
    );

    return { accepted: true };
  },
  "github.delete_pull_request_branch": async (params, ctx) => {
    const { repo, number } = parse("github.delete_pull_request_branch", params);
    await requireKnownRepoSlug(ctx, repo);
    await control(() => deletePullRequestBranch(remoteTarget(repo, number)));

    return { accepted: true };
  },
  "github.toggle_pull_request_reaction": async (params, ctx) => {
    const p = parse("github.toggle_pull_request_reaction", params);
    await requireKnownRepoSlug(ctx, p.repo);
    await control(() =>
      togglePullRequestReaction({
        ...remoteTarget(p.repo, p.number),
        subjectId: p.subject_id,
        content: p.content,
        reacted: p.reacted,
      }),
    );

    return { accepted: true };
  },
  "github.resolve_pull_request_conflicts": async (params, ctx) => {
    const { repo, number } = parse(
      "github.resolve_pull_request_conflicts",
      params,
    );
    await requireKnownRepoSlug(ctx, repo);
    const { sessionId } = await control(() =>
      resolvePullRequestConflicts(remoteTarget(repo, number)),
    );

    return { session_id: sessionId };
  },
  "github.mark_pull_request_visited": async (params, ctx) => {
    const { repo, number } = parse("github.mark_pull_request_visited", params);
    await requireKnownRepoSlug(ctx, repo);
    markPullRequestVisited(remoteTarget(repo, number));

    return { accepted: true };
  },
  "actions.workflows": async (params) => {
    const { session_id } = parse("actions.workflows", params);
    requireSession(session_id);

    return {
      workflows: await control(() =>
        listCiWorkflows(sessionRepoRoot(session_id)),
      ),
    };
  },
  "actions.runs": async (params) => {
    const { session_id, query } = parse("actions.runs", params);
    requireSession(session_id);
    const page = await control(() =>
      listCiRuns(sessionRepoRoot(session_id), query),
    );

    return { runs: page.runs, total_count: page.totalCount };
  },
  "actions.run": async (params) => {
    const { session_id, run_id } = parse("actions.run", params);
    requireSession(session_id);

    return {
      run: await control(() => getCiRun(sessionRepoRoot(session_id), run_id)),
    };
  },
  "actions.run_card": async (params, ctx) => {
    const { repo, run_id, session_id, source } = parse(
      "actions.run_card",
      params,
    );
    await requireKnownRepoSlug(ctx, repo);

    return {
      card: await control(() => readRunCard(repo, run_id, session_id, source)),
    };
  },
  "actions.checks_card": async (params, ctx) => {
    const { repo, number, session_id, source } = parse(
      "actions.checks_card",
      params,
    );
    await requireKnownRepoSlug(ctx, repo);

    return {
      card: await control(() =>
        readChecksCard(repo, number, session_id, source),
      ),
    };
  },
  "actions.jobs": async (params) => {
    const { session_id, run_id } = parse("actions.jobs", params);
    requireSession(session_id);

    return {
      jobs: await control(() =>
        listCiJobs(sessionRepoRoot(session_id), run_id),
      ),
    };
  },
  "actions.annotations": async (params) => {
    const { session_id, job_id } = parse("actions.annotations", params);
    requireSession(session_id);

    return {
      annotations: await control(() =>
        listCiJobAnnotations(sessionRepoRoot(session_id), job_id),
      ),
    };
  },
  "actions.job_log": async (params) => {
    const { session_id, job_id } = parse("actions.job_log", params);
    requireSession(session_id);

    return {
      log: await control(() =>
        getCiJobLog(sessionRepoRoot(session_id), job_id),
      ),
    };
  },
  "actions.artifacts": async (params) => {
    const { session_id, run_id } = parse("actions.artifacts", params);
    requireSession(session_id);

    return {
      artifacts: await control(() =>
        listCiArtifacts(sessionRepoRoot(session_id), run_id),
      ),
    };
  },
  "actions.artifact_download": async (params) => {
    const { session_id, artifact_id } = parse(
      "actions.artifact_download",
      params,
    );
    requireSession(session_id);

    return {
      file: await control(() =>
        readCiArtifact(sessionRepoRoot(session_id), artifact_id),
      ),
    };
  },
  "actions.dispatch_form": async (params) => {
    const { session_id, path, ref } = parse("actions.dispatch_form", params);
    requireSession(session_id);

    return {
      form: await control(() =>
        getCiDispatchForm(sessionRepoRoot(session_id), path, ref),
      ),
    };
  },
  "actions.rerun": async (params) => {
    const { session_id, run_id, failed_only } = parse("actions.rerun", params);
    requireSession(session_id);
    await control(() =>
      rerunCiRun(sessionRepoRoot(session_id), run_id, failed_only ?? false),
    );

    return { accepted: true };
  },
  "actions.cancel": async (params) => {
    const { session_id, run_id } = parse("actions.cancel", params);
    requireSession(session_id);
    await control(() => cancelCiRun(sessionRepoRoot(session_id), run_id));

    return { accepted: true };
  },
  "actions.workflow_file": async (params) => {
    const { session_id, path, ref } = parse("actions.workflow_file", params);
    requireSession(session_id);

    return {
      text: await control(() =>
        getCiWorkflowFile(sessionRepoRoot(session_id), path, ref),
      ),
    };
  },
  "actions.dispatch": async (params) => {
    const { session_id, workflow_id, ref, inputs } = parse(
      "actions.dispatch",
      params,
    );
    requireSession(session_id);
    await control(() =>
      dispatchCiWorkflow(
        sessionRepoRoot(session_id),
        workflow_id,
        ref,
        inputs ?? {},
      ),
    );

    return { accepted: true };
  },
  "review_guides.get": async (params) => {
    const p = parse("review_guides.get", params);
    if (p.session_id) {
      requireSession(p.session_id);
    }

    return {
      guide: await control(() => getReviewGuide(guideTarget(p), p.head_sha)),
    };
  },
  "review_guides.generate": async (params) => {
    const p = parse("review_guides.generate", params);
    if (p.session_id) {
      requireSession(p.session_id);
    }

    return {
      guide: await control(() =>
        generateReviewGuide(guideTarget(p), {
          force: p.force,
          headHint: p.head_sha,
        }),
      ),
    };
  },
  "review_guides.ask": async (params) => {
    const p = parse("review_guides.ask", params);
    if (p.session_id) {
      requireSession(p.session_id);
    }

    return {
      answer: await control(() =>
        askAboutStop(guideTarget(p), p.stop_id, p.question, p.head_sha),
      ),
    };
  },
  "proposals.list": async (params) =>
    remoteProposals(parse("proposals.list", params)),
  "proposals.accept": async (params) => {
    const { proposal_id, note } = parse("proposals.accept", params);

    // Starting a worktree and an agent is code execution, so it goes through
    // the same control gate a remote `agents.send` does.
    return control(() => acceptRemoteProposal(proposal_id, note));
  },
  "proposals.get": async (params) => {
    const { proposal_id } = parse("proposals.get", params);
    const found = remoteProposal(proposal_id);
    if (!found) {
      throw new GatewayError("not_found", `no proposal ${proposal_id}`);
    }

    return found;
  },
  "proposals.request_revision": async (params) => {
    const { proposal_id, note } = parse("proposals.request_revision", params);
    if (!remoteProposal(proposal_id)) {
      throw new GatewayError("not_found", `no proposal ${proposal_id}`);
    }

    return control(() => requestRemoteProposalRevision(proposal_id, note));
  },
  "proposals.perform_cleanup": async (params) => {
    const { proposal_id } = parse("proposals.perform_cleanup", params);

    // Deleting a branch or a worktree is not recoverable, so it is gated the
    // same way starting one is: never a monitor, never a huddle guest.
    return control(() => performRemoteProposalCleanup(proposal_id));
  },
  "proposals.cleanup_preview": async (params) => {
    const { proposal_id } = parse("proposals.cleanup_preview", params);
    if (!remoteProposal(proposal_id)) {
      throw new GatewayError("not_found", `no proposal ${proposal_id}`);
    }

    return previewRemoteProposalCleanup(proposal_id);
  },
  "proposals.resolve": async (params) => {
    const { proposal_id, note } = parse("proposals.resolve", params);
    const resolved = await control(() =>
      resolveRemoteProposal(proposal_id, note),
    );
    if (!resolved) {
      throw new GatewayError("not_found", `no proposal ${proposal_id}`);
    }

    return resolved;
  },
  "proposals.dismiss": async (params) => {
    const { proposal_id, reason } = parse("proposals.dismiss", params);
    const dismissed = await control(() =>
      dismissRemoteProposal(proposal_id, reason),
    );
    if (!dismissed) {
      throw new GatewayError("not_found", `no proposal ${proposal_id}`);
    }

    return dismissed;
  },
  "automations.mark_run_read": async (params) => {
    const { run_id } = parse("automations.mark_run_read", params);
    const marked = markRemoteRunRead(run_id);
    if (!marked) {
      throw new GatewayError("not_found", `no run ${run_id}`);
    }

    return marked;
  },
  "automations.run_feedback": async (params) => {
    const { run_id, note, allow_clearing } = parse(
      "automations.run_feedback",
      params,
    );

    return await control(() =>
      submitRemoteRunFeedback({ run_id, note, allow_clearing }),
    );
  },
  "widgets.list": async () => ({ widgets: listWidgets() }),
  "widgets.templates": async () => ({ templates: listTemplates() }),
  "widgets.refresh": async (params) => {
    const { widget_id } = parse("widgets.refresh", params);

    return await control(async () => ({
      widget: await refreshWidget(widget_id, "manual"),
    }));
  },
  "widgets.delete": async (params) => {
    const { widget_id } = parse("widgets.delete", params);

    return await control(() => {
      deleteWidgetFromApp(widget_id);

      return { accepted: true };
    });
  },
  "widgets.compose": async (params, ctx) => {
    const input = parse("widgets.compose", params);

    return await control(() => composeWidget(input, ctx.device.device_id));
  },
  "blueprints.list": async () => ({ blueprints: listBlueprints() }),
  "blueprints.runs": async (params) => {
    const { blueprint_id } = parse("blueprints.runs", params);

    return { runs: listBlueprintRuns(blueprint_id) };
  },
  "blueprints.create": async (params) => {
    const { input } = parse("blueprints.create", params);

    return await control(() => ({ blueprint: createBlueprint(input) }));
  },
  "blueprints.update": async (params) => {
    const { blueprint_id, patch } = parse("blueprints.update", params);

    return await control(() => ({
      blueprint: updateBlueprint(blueprint_id, patch),
    }));
  },
  "blueprints.delete": async (params) => {
    const { blueprint_id } = parse("blueprints.delete", params);

    return await control(() => {
      deleteBlueprint(blueprint_id);

      return { accepted: true };
    });
  },
  "blueprints.create_project": async (params) => {
    const { input } = parse("blueprints.create_project", params);
    // Lazy: creating a project reaches the agent service, which imports the gateway.
    const { createProjectFromBlueprint } = await import("../blueprint/create");

    return await control(async () => ({
      run: await createProjectFromBlueprint(input),
    }));
  },
  "projects.clone_defaults": async () => cloneDefaults(),
  "projects.clone_preview": async (params) => {
    const { input } = parse("projects.clone_preview", params);

    return previewClone(input);
  },
  "projects.clones": async () => ({ clones: listClones() }),
  "projects.clone": async (params) => {
    const { input } = parse("projects.clone", params);

    return await control(async () => ({ clone: await startClone(input) }));
  },
  "projects.clone_cancel": async (params) => {
    const { clone_id } = parse("projects.clone_cancel", params);

    return await control(() => ({ accepted: cancelClone(clone_id) }));
  },
  "skills.list": async () => viewSkills(),
  "skills.install": async (params) => {
    const { input } = parse("skills.install", params);

    return await control(() => installSkill(input));
  },
  "skills.update": async (params) => {
    const { path } = parse("skills.update", params);

    return await control(() => updateSkill(path));
  },
  "skills.remove": async (params) => {
    const { path } = parse("skills.remove", params);

    return await control(() => removeSkill(path));
  },
  "skills.share": async (params) => {
    const { input } = parse("skills.share", params);

    return await control(() => shareSkill(input));
  },
  "blueprints.draft": async (params) => {
    const { paths } = parse("blueprints.draft", params);

    // Spends the host's LLM; nothing is saved.
    return await control(async () => ({
      draft: await draftBlueprintFromProjects(paths),
    }));
  },
  "blueprints.revise": async (params) => {
    const { input } = parse("blueprints.revise", params);

    // Spends the host's LLM; nothing is saved.
    return await control(async () => reviseBlueprintInstructions(input));
  },
  "devices.list": async (params) => {
    const { include_shutdown } = parse("devices.list", params);
    // A missing toolchain (no Xcode / no Android SDK) contributes an empty
    // list rather than failing the whole call.
    const [ios, android] = await Promise.all([
      listAllSimulators().catch(() => []),
      listAndroidDevices().catch(() => []),
    ]);
    if (!include_shutdown) {
      return {
        devices: [
          ...ios.filter((d) => d.booted).map(iosToRemoteDevice),
          ...android.filter((d) => d.online).map(androidToRemoteDevice),
        ],
      };
    }
    const devices: RemoteDevice[] = [
      ...ios.map((d) => ({
        ...iosToRemoteDevice(d),
        ...(d.booted ? {} : bootStatus("ios", d.udid)),
        ...(heldByAgent(d.udid) ? { held_by_agent: true } : {}),
      })),
      ...android.map((d) => ({
        ...androidToRemoteDevice(d),
        ...(d.avdName ? { avd_name: d.avdName } : {}),
        ...(!d.online && d.avdName ? bootStatus("android", d.avdName) : {}),
        ...(heldByAgent(d.serial) ? { held_by_agent: true } : {}),
      })),
    ];

    return { devices };
  },
  "device_hosts.list": async () => ({
    hosts: [
      ...listDeviceHosts().map(({ id, label, status }) => ({
        id,
        label,
        status,
        kind: "ssh" as const,
      })),
      ...remoteEasDeviceHosts(),
    ],
  }),
  "device_hosts.start_eas_session": async (params) => {
    const { host_id } = parse("device_hosts.start_eas_session", params);

    return { device_id: await control(() => startEasSession(host_id)) };
  },
  "device_hosts.stop_eas_session": async (params) => {
    const { device_id } = parse("device_hosts.stop_eas_session", params);
    await control(() => stopEasSession(device_id));

    return { accepted: true };
  },
  "devices.android_discover": async () =>
    await control(() => discoverAndroidPhones()),
  "devices.android_pair": async (params) => {
    const { address, pairing_code } = parse("devices.android_pair", params);
    await control(() => pairAndroidPhone(address, pairing_code));

    return { accepted: true };
  },
  "devices.android_connect": async (params) => {
    const { address } = parse("devices.android_connect", params);

    return { serial: await control(() => connectAndroidPhone(address)) };
  },
  "devices.android_disconnect": async (params) => {
    const { serial } = parse("devices.android_disconnect", params);
    await control(() => disconnectAndroidPhone(serial));

    return { accepted: true };
  },
  "devices.watch": async (params, ctx) => {
    const { device_id, platform } = parse("devices.watch", params);
    if (!ctx.media) {
      throw new GatewayError("internal", "media channel unavailable");
    }
    // Watching is monitor-tier; booting an EAS device would start a billed session.
    if (isEasDeviceId(device_id) && !runningEasDevice(device_id)) {
      throw new GatewayError(
        "bad_request",
        "That EAS Simulator session isn't running.",
      );
    }
    const stream_id = await control(() =>
      ctx.media!.watch(device_id, platform),
    );

    return { stream_id };
  },
  "devices.unwatch": async (params, ctx) => {
    const { device_id } = parse("devices.unwatch", params);
    ctx.media?.unwatch(device_id);
    // A client that stopped watching can't be interacting either.
    releaseDevice(device_id, ctx.connectionId);

    return { accepted: true };
  },
  "browser.watch": async (params, ctx) => {
    const { session_id } = parse("browser.watch", params);
    if (!ctx.media) {
      throw new GatewayError("internal", "media channel unavailable");
    }

    return { stream_id: ctx.media.watchBrowser(session_id) };
  },
  "browser.unwatch": async (params, ctx) => {
    const { session_id } = parse("browser.unwatch", params);
    ctx.media?.unwatchBrowser(session_id);
    // A client that stopped watching can't be driving the browser either.
    releaseDevice(browserClaimId(session_id), ctx.connectionId);

    return { accepted: true };
  },
  "devices.claim": async (params, ctx) => {
    const { device_id, force } = parse("devices.claim", params);

    return claimDevice(device_id, claimHolder(ctx), force ?? false);
  },
  "devices.release": async (params, ctx) => {
    const { device_id } = parse("devices.release", params);
    releaseDevice(device_id, ctx.connectionId);

    return { accepted: true };
  },
  "devices.claim_status": async (params, ctx) => {
    const { device_id } = parse("devices.claim_status", params);

    return { holder: getClaim(device_id), connection_id: ctx.connectionId };
  },
  "devices.state": async (params) => {
    const { device_id, platform } = parse("devices.state", params);
    if (platform !== "ios") {
      return { state: null };
    }

    return {
      state: toRemoteDeviceState(await simulatorDeviceState(device_id)),
    };
  },
  "devices.set_orientation": async (params, ctx) => {
    const { device_id, platform, orientation } = parse(
      "devices.set_orientation",
      params,
    );
    requireDeviceInput(device_id, ctx);
    if (platform === "android") {
      await control(() => androidSetOrientation(device_id, orientation));

      return { state: null };
    }
    const state = await control(() =>
      simulatorSetOrientation(device_id, orientation),
    );

    return { state: toRemoteDeviceState(state) };
  },
  "devices.set_fold": async (params, ctx) => {
    const { device_id, platform, pose } = parse("devices.set_fold", params);
    if (platform !== "ios") {
      throw new GatewayError("bad_request", "folding is iOS-only");
    }
    requireDeviceInput(device_id, ctx);
    const state = await control(() => simulatorSetFold(device_id, pose));

    return { state: toRemoteDeviceState(state) };
  },
  "devices.restart": async (params, ctx) => {
    const { device_id, platform } = parse("devices.restart", params);
    if (platform !== "ios") {
      throw new GatewayError("bad_request", "restarting is iOS-only");
    }
    requireDeviceInput(device_id, ctx);
    const state = await control(() => restartSimulator(device_id));

    return { state: toRemoteDeviceState(state) };
  },
  "devices.tool_state": async (params) => {
    const { device_id, platform } = parse("devices.tool_state", params);

    return { state: await deviceToolState(device_id, platform) };
  },
  "devices.tool": async (params, ctx) => {
    const { device_id, platform, tool } = parse("devices.tool", params);
    requireDeviceInput(device_id, ctx);

    return {
      state: await control(() => deviceTool(device_id, platform, tool)),
    };
  },
  "devices.screenshot": async (params) => {
    const { device_id, platform } = parse("devices.screenshot", params);

    return { png: await deviceToolScreenshot(device_id, platform) };
  },
  "devices.boot": async (params) => {
    const { device_id, platform } = parse("devices.boot", params);
    await control(() => startDeviceBoot(platform, device_id));

    return { accepted: true };
  },
  "devices.shutdown": async (params) => {
    const { device_id, platform, force } = parse("devices.shutdown", params);
    await control(() => shutdownDevice(platform, device_id, force ?? false));

    return { accepted: true };
  },
  "devices.touch": async (params, ctx) => {
    const { device_id, platform, x, y, event_type } = parse(
      "devices.touch",
      params,
    );
    requireDeviceInput(device_id, ctx);
    await control(() =>
      platform === "ios"
        ? simulatorTouch(device_id, x, y, event_type)
        : androidTouch(device_id, x, y, event_type),
    );

    return { accepted: true };
  },
  "devices.button": async (params, ctx) => {
    const { device_id, platform, button } = parse("devices.button", params);
    requireDeviceInput(device_id, ctx);
    await control(() =>
      platform === "ios"
        ? simulatorButton(device_id, button)
        : androidButton(device_id, button),
    );

    return { accepted: true };
  },
  "devices.keyboard": async (params, ctx) => {
    const { device_id, platform, key_code, modifiers, is_down } = parse(
      "devices.keyboard",
      params,
    );
    requireDeviceInput(device_id, ctx);
    await control(() =>
      platform === "ios"
        ? simulatorKeyboard(device_id, key_code, modifiers, is_down)
        : androidKeyboard(device_id, key_code, modifiers, is_down),
    );

    return { accepted: true };
  },
  "devices.text": async (params, ctx) => {
    const { device_id, platform, text, via } = parse("devices.text", params);
    requireDeviceInput(device_id, ctx);
    await control(() => typeDeviceText(platform, device_id, text, via));

    return { accepted: true };
  },

  // --- Claude accounts ------------------------------------------------------
  // Reused by the accounts-changed bridge in gateway.ts, so the client gets the
  // new list rather than a nudge to refetch.
  "claude_accounts.list": async () => {
    recheckFlaggedAccounts();

    return remoteClaudeAccounts();
  },

  "runners.accounts": async (params) => {
    const { refresh } = parse("runners.accounts", params);

    return { runners: await listRunnerAccounts({ refresh }) };
  },

  "runners.registry": async (params) => {
    const { refresh } = parse("runners.registry", params);

    return control(() => listRegistry({ refresh }));
  },

  "runners.registry_add": async (params) => {
    const { id } = parse("runners.registry_add", params);

    return { agent: await control(() => addRegistryAgent(id)) };
  },

  "runners.registry_update": async (params) => {
    const { id } = parse("runners.registry_update", params);

    return { agent: await control(() => updateRegistryAgent(id)) };
  },

  "runners.registry_remove": async (params) => {
    const { id } = parse("runners.registry_remove", params);

    return { agent: await control(() => removeRegistryAgent(id)) };
  },

  "runner_updates.get": async (params) => {
    const { refresh } = parse("runner_updates.get", params);

    return refresh ? checkRunnerUpdates() : runnerUpdatesState();
  },

  "runner_updates.update": async (params) => {
    const { runner_id } = parse("runner_updates.update", params);

    return control(() => startRunnerUpdate(runner_id));
  },

  "runner_updates.dismiss": async (params) => {
    const { runner_id } = parse("runner_updates.dismiss", params);

    return control(() =>
      runner_id ? dismissRunnerUpdate(runner_id) : dismissAllRunnerUpdates(),
    );
  },

  "usage.limits": async (params) => {
    const { refresh } = parse("usage.limits", params);

    return getUsageLimits(refresh ?? false);
  },

  "usage.summary": async (params) => {
    const { range } = parse("usage.summary", params);

    return getClaudeUsageSummary(range);
  },

  "usage.prices": () => getUsagePrices(),

  "usage.set_prices": async (params) => {
    const { overrides } = parse("usage.set_prices", params);

    return control(() => setUsagePrices(overrides));
  },

  "usage.model_filter": async () => ({
    filter: loadAppSettings().usage_model_filter ?? null,
  }),

  "usage.set_model_filter": async (params) => {
    const { filter } = parse("usage.set_model_filter", params);
    const empty =
      !filter || (filter.include.length === 0 && filter.exclude.length === 0);

    return control(() => ({
      filter:
        saveAppSettings({ usage_model_filter: empty ? undefined : filter })
          .usage_model_filter ?? null,
    }));
  },

  "star_prompt.get": async () => starPromptState(),

  "star_prompt.respond": async (params, ctx) => {
    const { action, client } = parse("star_prompt.respond", params);

    return control(() =>
      respondStarPrompt(action, client, ctx.console === true),
    );
  },

  "claude_accounts.set_active": async (params) => {
    const { id } = parse("claude_accounts.set_active", params);
    await control(() => {
      setActiveAccount(id);
      emitAccountsChanged();
    });

    return { accepted: true };
  },

  "claude_accounts.add": async (params) => {
    const { use_console } = parse("claude_accounts.add", params);
    const { url } = await control(() =>
      claudeAddAccount({ useConsole: use_console }),
    );

    return { url };
  },

  "claude_accounts.remove": async (params) => {
    const { id } = parse("claude_accounts.remove", params);
    await control(async () => {
      await removeClaudeAccount(id);
      emitAccountsChanged();
    });

    return { accepted: true };
  },

  "claude_accounts.rename": async (params) => {
    const { id, label } = parse("claude_accounts.rename", params);
    await control(() => {
      renameClaudeAccount(id, label);
      emitAccountsChanged();
    });

    return { accepted: true };
  },

  "claude_accounts.login_start": async (params) => {
    const { account_id, use_console } = parse(
      "claude_accounts.login_start",
      params,
    );
    const { url } = await control(() =>
      claudeLoginStart({ accountId: account_id, useConsole: use_console }),
    );

    return { url };
  },

  "claude_accounts.login_cancel": async () => {
    await control(() => claudeLoginCancel());

    return { accepted: true };
  },

  "claude_accounts.login_submit_code": async (params) => {
    const { code } = parse("claude_accounts.login_submit_code", params);

    return await control(() => claudeLoginSubmitCode({ code }));
  },

  "claude_accounts.login_status": async () => getClaudeLoginState(),
};

/**
 * Strip "admin" from a grant that is about to be scoped. Admin is the raw IPC
 * passthrough — scoping it is not meaningful — so a scoped grant can only ever
 * be monitor/control. Call this wherever a scoped grant is minted; `dispatch`
 * enforces the same rule again at call time.
 */
export function scopeSafeCapabilities(
  capabilities: readonly Capability[],
): Capability[] {
  return capabilities.filter((c) => c !== "admin");
}

/**
 * Admin implies the narrower tiers — it is a superset, not a sibling. A scoped
 * context is the exception: its admin grant (if one ever got minted) counts for
 * nothing, so it can neither satisfy `admin` nor imply control/monitor.
 */
function hasCapability(ctx: GatewayContext, required: Capability): boolean {
  const granted = ctx.scope
    ? scopeSafeCapabilities(ctx.device.capabilities)
    : ctx.device.capabilities;

  return granted.includes(required) || granted.includes("admin");
}

/** Sessions the scoped agents are running in — nothing else is addressable. */
function scopedSessionIds(scope: GrantScope): Set<string> {
  const ids = new Set<string>();
  for (const agentId of scope.agent_ids) {
    const sessionId = appState.agents.get(agentId)?.sessionId;
    if (sessionId) {
      ids.add(sessionId);
    }
  }

  return ids;
}

/** Repos behind the scoped agents' sessions. */
function scopedRepoRoots(scope: GrantScope): Set<string> {
  const roots = new Set<string>();
  for (const sessionId of scopedSessionIds(scope)) {
    const repoRoot = appState.sessions.get(sessionId)?.repo_root;
    if (repoRoot) {
      roots.add(repoRoot);
    }
  }

  return roots;
}

function denyScope(method: string): never {
  throw new GatewayError(
    "capability_denied",
    `${method} is outside this grant's scope`,
  );
}

/**
 * Second gate, after the capability tier: a scoped grant may only address what
 * its scope names. Unscoped contexts — every paired device today — skip this
 * entirely, so their behaviour is unchanged.
 */
function requireInScope(
  method: RemoteMethod,
  params: unknown,
  scope: GrantScope,
): void {
  const rule = METHOD_SCOPE[method];
  if (rule.kind === "open" || rule.kind === "filter") {
    return;
  }
  if (rule.kind === "denied") {
    denyScope(method);
  }
  // Read the subject off the raw params: the schema parse happens inside the
  // handler, and a malformed request must be denied, not let through.
  const subject = (params as Record<string, unknown> | null | undefined)?.[
    rule.param
  ];
  if (typeof subject !== "string") {
    denyScope(method);
  }
  const allowed = {
    agent: () => isAgentInScope(scope, subject),
    device: () => isDeviceInScope(scope, subject),
    browser: () => isBrowserInScope(scope, subject),
    session: () => scopedSessionIds(scope).has(subject),
  }[rule.kind]();
  if (!allowed) {
    denyScope(method);
  }
}

/**
 * Narrow an enumerating method's result to the scope, so a guest sees one agent
 * instead of an error. Refusing these would make the client unusable — it has
 * to list something before it can address anything.
 */
function filterForScope(
  method: RemoteMethod,
  result: unknown,
  scope: GrantScope,
): unknown {
  const r = result as Record<string, unknown[]>;
  switch (method) {
    case "projects.list": {
      const roots = scopedRepoRoots(scope);
      const projects = (
        r.projects as { folder_id?: string | null; repo_root: string }[]
      ).filter((p) => roots.has(p.repo_root));
      const all = (r.folders ?? []) as {
        id: string;
        parent_id?: string | null;
      }[];
      const used = withAncestors(
        all,
        new Set(projects.flatMap((p) => (p.folder_id ? [p.folder_id] : []))),
      );

      // A scoped grant can't set looks, so it never hears they exist.
      return { projects, folders: all.filter((f) => used.has(f.id)) };
    }
    case "sessions.list":
    case "scratch_pads.list": {
      const ids = scopedSessionIds(scope);

      return {
        sessions: (r.sessions as { id: string }[]).filter((s) => ids.has(s.id)),
      };
    }
    case "agents.list":
      return {
        agents: (r.agents as { agent_id: string }[]).filter((a) =>
          isAgentInScope(scope, a.agent_id),
        ),
      };
    // Stopped agents are keyed by history id, so none of them can be in scope.
    case "agents.stopped":
      return { agents: [] };
    case "devices.list":
      return {
        devices: (r.devices as { id: string }[]).filter((d) =>
          isDeviceInScope(scope, d.id),
        ),
      };
    default:
      return result;
  }
}

/**
 * Raw input commands and the param field naming what they drive. Admin rides
 * the passthrough, so without this it would skip the arbitration the typed
 * `devices.*` path gets and two desktops would both inject into one sim — or
 * both steer one embedded browser.
 *
 * `browser` entries are namespaced by `browserClaimId` so a session id can
 * never collide with a simulator UDID in the shared claim table.
 */
const ADMIN_INPUT_SUBJECT: Record<string, { browser?: true; param: string }> = {
  simulator_touch: { param: "udid" },
  simulator_button: { param: "udid" },
  simulator_keyboard: { param: "udid" },
  android_touch: { param: "serial" },
  android_button: { param: "serial" },
  android_keyboard: { param: "serial" },
  simulator_text: { param: "udid" },
  android_text: { param: "serial" },
  // Pointer, key and wheel input into the embedded browser, plus the
  // navigation that changes what every viewer of it sees.
  browser_mouse_event: { browser: true, param: "sessionId" },
  browser_keyboard_event: { browser: true, param: "sessionId" },
  browser_wheel_event: { browser: true, param: "sessionId" },
  browser_view_navigate: { browser: true, param: "sessionId" },
  browser_view_back: { browser: true, param: "sessionId" },
  browser_view_forward: { browser: true, param: "sessionId" },
  browser_view_reload: { browser: true, param: "sessionId" },
  browser_update_preset: { browser: true, param: "sessionId" },
};

/**
 * Run a raw command on behalf of an admin device — the same command the host's
 * own renderer would invoke, looked up in the shared registry. The registry's
 * tier is the bound: "host" never leaves the machine.
 *
 * This tier deliberately inverts the model: monitor/control are an allowlist,
 * admin is a denylist. An allowlist exists to constrain a phone, but a Mac you
 * own driving your own host is the same trust level as sitting at its keyboard,
 * and an admin grant is a console-confirmed pairing against a pinned key that
 * you can revoke. Never grant it to a browser.
 */
async function dispatchAdmin(
  command: string,
  params: unknown,
  ctx: GatewayContext,
): Promise<unknown> {
  // Belt and braces: a scoped grant is never admin (see `hasCapability`), so
  // this is unreachable — but the passthrough is 200-odd unscopable commands,
  // and the safe answer for a scoped context is always no.
  if (ctx.scope) {
    throw new GatewayError(
      "capability_denied",
      "scoped grants cannot use the admin passthrough",
    );
  }
  const definition = getCommand(command);
  if (!definition) {
    throw unknownMethodError("not_found", command, "command");
  }
  if (definition.tier === "host") {
    if (!ctx.console) {
      throw new GatewayError(
        "capability_denied",
        `host-only command ${command}`,
      );
    }
  } else if (!hasCapability(ctx, definition.tier)) {
    throw new GatewayError(
      "capability_denied",
      `device lacks '${definition.tier}' capability`,
    );
  }

  const args = (params ?? {}) as Record<string, unknown>;

  const subject = ADMIN_INPUT_SUBJECT[command];
  const subjectId = subject ? args[subject.param] : undefined;
  if (typeof subjectId === "string") {
    requireDeviceInput(
      subject?.browser ? browserClaimId(subjectId) : subjectId,
      ctx,
    );
  }

  // The host's own picker browses the whole disk; a paired device must not.
  if (command === "resolve_mention_path" && !ctx.console) {
    const roots = collectAllProjects().map((p) => p.path);

    return control(() =>
      resolveMentionPath(args.id as string, args.query as string, roots),
    );
  }

  try {
    return (await invokeCommand(command, params)) ?? null;
  } catch (err) {
    // GitError rides the envelope's `data` field so the client can rehydrate
    // kind/recovery instead of parsing a message string.
    if (err instanceof GitError) {
      throw new GatewayError(
        "bad_request",
        err.message,
        serializeGitError(err),
      );
    }
    if (err instanceof CommandParamsError) {
      throw new GatewayError("bad_request", err.message, {
        issues: err.issues,
      });
    }
    // So a native client can walk the user through the fix, as the desktop does.
    if (err instanceof ShareError) {
      throw new GatewayError("bad_request", err.message, err.toPayload());
    }
    throw new GatewayError(
      "bad_request",
      err instanceof Error ? err.message : String(err),
    );
  }
}

async function dispatchExtension(
  extension: RemoteExtension,
  params: unknown,
  ctx: GatewayContext,
): Promise<unknown> {
  // Extensions can't declare a scope rule, so a narrowed grant gets nothing.
  if (ctx.scope) {
    throw new GatewayError(
      "capability_denied",
      "scoped grants cannot use extension methods",
    );
  }
  if (!hasCapability(ctx, extension.tier)) {
    throw new GatewayError(
      "capability_denied",
      `device lacks '${extension.tier}' capability`,
    );
  }
  try {
    return (
      (await extension.handler(params, {
        deviceId: ctx.device.device_id,
        connectionId: ctx.connectionId,
      })) ?? null
    );
  } catch (err) {
    throw asGatewayError(err);
  }
}

/**
 * Dispatch a decrypted request. Enforces the capability grant, then routes to
 * the handler. Throws `GatewayError` (mapped to a wire error by the caller).
 *
 * Dotted names (`agents.spawn`) are the monitor/control allowlist; anything
 * else is a raw IPC command name and needs `admin`.
 */
export async function dispatch(
  method: string,
  params: unknown,
  ctx: GatewayContext,
): Promise<unknown> {
  if (!(method in REMOTE_METHODS)) {
    const extension = remoteExtension(method);
    if (extension) {
      return dispatchExtension(extension, params, ctx);
    }
    if (!ctx.scope && ctx.device.capabilities.includes("admin")) {
      return dispatchAdmin(method, params, ctx);
    }

    throw unknownMethodError("capability_denied", method);
  }
  const remoteMethod = method as RemoteMethod;
  const required = REMOTE_METHODS[remoteMethod];
  if (!hasCapability(ctx, required)) {
    throw new GatewayError(
      "capability_denied",
      `device lacks '${required}' capability`,
    );
  }
  if (!ctx.scope) {
    return HANDLERS[remoteMethod](params, ctx);
  }

  requireInScope(remoteMethod, params, ctx.scope);

  return filterForScope(
    remoteMethod,
    await HANDLERS[remoteMethod](params, ctx),
    ctx.scope,
  );
}
