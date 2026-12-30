/**
 * Host lifecycle — everything the core needs to come up and go down, with no
 * window in sight. The desktop shell calls these around its own window, tray
 * and menu work; `bin/argus-host.ts` calls them and nothing else.
 */

import { setLinkBrowserOpener } from "@argus/account/link";
import { startAccount, stopAccount } from "@argus/account/service";
import { setArchivedTranscriptRoots } from "@argus/agent-runner";
import {
  startLimitAutoSwitch,
  stopLimitAutoSwitch,
  applyActiveAccountToProcessEnv,
  startUsageWarnings,
  stopUsageWarnings,
} from "@argus/claude-accounts";
import { setDeviceAssetResolver } from "@argus/device-stream";
import { killManagedTunnelNow, killTunnelsNow } from "@argus/tunnel";
import { addHostEventSink } from "@argus/host/bus";
import { registerHostCommands } from "./commands/index";
import { createLogger } from "./logger";
import { hostPlatform } from "./platform";
import { stopPowerAssertion } from "./serverMode";
import { destroyAllAgents, spawnSpare } from "./services/agent/agentService";
import { sweepAgentTmpDirs } from "./services/agent/agentTmp";
import { startLineAttribution } from "./services/agent/attribution/attribution";
import { startChatImages } from "./services/agent/chatImages";
import {
  startHostConversations,
  stopHostConversations,
} from "./services/agent/conversation/hostDriver";
import { startIdlePause, stopIdlePause } from "./services/agent/idlePause";
import { startPinnedChats } from "./services/agent/pins/resume";
import { releaseAgentsForQuit } from "./services/agent/quit";
import { reapOrphanedAgentProcesses } from "./services/agent/reapOrphans";
import { startAgentReattach } from "./services/agent/reattach";
import { startWarmPolicy, stopWarmPolicy } from "./services/agent/warmPolicy";
import { migrateLegacyDefaultModel } from "./services/appSettings/store";
import { initAutomations } from "./services/automation/manager";
import { initAutomationOutcomes } from "./services/automation/outcomes";
import {
  startAutomationScheduler,
  stopAutomationScheduler,
} from "./services/automation/scheduler";
import { handleWebhook, isWebhookRoute } from "./services/automation/webhook";
import { initBlueprints } from "./services/blueprint/manager";
import { stopAllScreencasts } from "./services/browser/cdpScreencast";
import {
  startMjpegServer,
  stopMjpegServer,
} from "./services/browser/mjpegServer";
import { webBrowserPool } from "./services/browser/pool";
import { writeCliShim } from "./services/cli/argus/shim";
import { initCodeService, stopCodeService } from "./services/code/lifecycle";
import { initComposerDrafts } from "./services/composerDrafts/store";
import { applyCurrentConductorPath } from "./services/conductor/current";
import { stopAllDebugStreams } from "./services/conductor/debug";
import { initConductorOverride } from "./services/conductor/override";
import {
  registerAndroidDeviceHosts,
  stopAndroidProxies,
} from "./services/deviceHosts/android";
import {
  initEasDeviceHosts,
  stopEasDeviceHosts,
} from "./services/deviceHosts/eas/registry";
import { stopDeviceHosts } from "./services/deviceHosts/registry";
import {
  importCliChats,
  importEnabled,
  startCliChatImport,
} from "./services/externalChats/importer";
import {
  startPrWatches,
  stopPrWatches,
} from "./services/github/prWatch/watcher";
import {
  startSessionPullRequests,
  stopSessionPullRequests,
} from "./services/github/sessionPullRequests";
import { initIssueReports } from "./services/integrations/report";
import {
  initLanguageServers,
  stopAllLanguageServers,
} from "./services/lsp/watchedFiles";
import {
  handleOutsideMcp,
  isOutsideMcpRoute,
} from "./services/mcp/outside/endpoint";
import { startMcpServer, stopMcpServer } from "./services/mcp/server";
import {
  startProjectIconWatch,
  stopProjectIconWatch,
} from "./services/projectIcon/detect";
import { disconnectDevice } from "./services/remote/gateway";
import { setOutsideHttpHandler } from "./services/remote/localGatewayServer";
import {
  startLiveActivities,
  stopLiveActivities,
} from "./services/remote/push/liveActivity/dispatch";
import { installRemoteStatusBroadcast } from "./services/remote/remoteAdmin";
import {
  applyRemoteSettings,
  setRemoteConfig,
  setWebClientDir,
  stopRemote,
} from "./services/remote/remoteService";
import {
  startRunnerUpdates,
  stopRunnerUpdates,
} from "./services/runnerUpdates/service";
import { restoreScratchPads } from "./services/scratchPad/manager";
import {
  configureHostDeviceStore,
  migrateLegacySecretStores,
} from "./services/secrets/legacyStores";
import { stopAllBranchTracking } from "./services/session/branchTracker";
import { stopLastMessageStamps } from "./services/session/lastMessage";
import { restoreRepoRoots } from "./services/session/manager";
import { archivedClaudeProjectRoots } from "./services/session/runnerArchive";
import {
  startSessionStacks,
  stopSessionStacks,
} from "./services/session/stackDetect";
import {
  startSessionTriage,
  stopSessionTriage,
} from "./services/session/triage";
import {
  startVolumeWatcher,
  stopVolumeWatcher,
} from "./services/session/volumeWatcher";
import { startSlack, stopSlack } from "./services/slack/service";
import {
  defaultAutoResumeDeps,
  resumeInterruptedThreads,
} from "./services/teammate/autoResume";
import {
  startDutyReports,
  stopDutyReports,
} from "./services/teammate/dutyReports";
import { stopThreadRecovery } from "./services/teammate/recovery";
import {
  startLinearMentions,
  stopLinearMentions,
} from "./services/teammate/surfaces/linearMentions";
import {
  startThreadUnread,
  stopThreadUnread,
} from "./services/teammate/threadActivity";
import {
  startHeapSampling,
  stopHeapSampling,
} from "./services/telemetry/heapSample";
import {
  capture as telemetryCapture,
  captureWhenEnabled,
  initTelemetry,
  shutdownTelemetry,
} from "./services/telemetry/telemetry";
import {
  destroyAllTerminals,
  destroyAllTerminalsAndWait,
} from "./services/terminal/multiplexer";
import { reapOrphanedSpawnHelpers } from "./services/terminal/reapOrphans";
import { fixProcessPath } from "./services/terminal/shellEnv";
import { resolveAssetPath } from "./services/tools/assets";
import { configureHostClaudeAccounts } from "./services/usage/claudeAccounts";
import { initWidgets, stopWidgetScheduler } from "./services/widgets/manager";
import {
  startWorktreeCleanup,
  stopWorktreeCleanup,
} from "./services/worktreeCleanup/sweep";

const log = createLogger("boot");

/**
 * Move stores Electron's `safeStorage` sealed onto the shared scheme. Only a
 * platform that can still read them (Electron) supplies `legacySecretStorage`.
 */
function migrateSecretStores(): void {
  const platform = hostPlatform();
  if (!platform.legacySecretStorage) {
    return;
  }
  for (const result of migrateLegacySecretStores(
    platform.legacySecretStorage,
    platform.secretStorage,
  )) {
    if (result.outcome === "failed") {
      log.warn(
        `[secrets] ${result.store} not migrated, staying on safeStorage until next launch: ${result.error}`,
      );
    } else if (result.outcome === "migrated") {
      log.info(`[secrets] ${result.store} moved off safeStorage`);
    }
    // `already` is every launch after the first: nothing to measure.
    if (result.outcome !== "already") {
      captureWhenEnabled("secret_store_migrated", {
        store: result.store,
        outcome: result.outcome,
      });
    }
  }
}

export interface StartHostOptions {
  /**
   * Bring the gateway up regardless of the user's remote setting. A headless
   * host has no other way in.
   */
  forceRemote?: boolean;
  /** Built web client to serve over the gateway, if one is available. */
  webClientDir?: string | null;
}

export interface StartedHost {
  /** Settles once the gateway is listening, or with why it failed to start. */
  remoteReady: Promise<{ error: string | null }>;
}

/**
 * Bring the host core up: restore state, start the clock, the MCP server, the
 * gateway and the MJPEG server, and register every host command. Install the
 * platform (`setHostPlatform`) before calling this.
 */
export function startHost(options: StartHostOptions = {}): StartedHost {
  // Anonymous telemetry. Starts in presence mode (one heartbeat per launch);
  // the renderer raises it to full if the user opted in during onboarding.
  initTelemetry();

  // Restore a user-pinned conductor version, installing it in the background
  // if it isn't provisioned yet. Falls back to the bundled version meanwhile.
  initConductorOverride();

  // Where device capture finds argus-sim-bridge, scrcpy-server and friends.
  setDeviceAssetResolver(resolveAssetPath);
  registerAndroidDeviceHosts();

  // Before anything opens the device store or an MCP token.
  migrateSecretStores();
  configureHostDeviceStore();
  setLinkBrowserOpener((url) => hostPlatform().openExternal(url));
  migrateLegacyDefaultModel();

  // The projects this host had open last run. Must happen before the gateway
  // accepts anyone: a client hydrates from this set the moment it attaches,
  // and on a headless host nothing else would ever fill it.
  restoreRepoRoots();
  restoreScratchPads();
  startVolumeWatcher();
  startSessionPullRequests();
  startSessionStacks();
  startPrWatches();
  // Chats of worktree folders handed to another session stay findable by id.
  setArchivedTranscriptRoots(archivedClaudeProjectRoots);
  startWorktreeCleanup();
  startSessionTriage();

  initAutomations();
  initBlueprints();
  initWidgets();
  initAutomationOutcomes();
  initIssueReports();
  startAutomationScheduler();
  startLinearMentions();
  startDutyReports();
  startThreadUnread();

  // Chats run with the plain CLI join each project's history.
  startCliChatImport();
  addHostEventSink((channel, args) => {
    if (
      channel === "project:added" &&
      typeof args[0] === "string" &&
      importEnabled()
    ) {
      importCliChats(args[0]).catch(() => undefined);
    }
  });

  // The code editor's watches, searches and language servers end with their session.
  initCodeService();
  initLanguageServers();
  // A deleted session's composer drafts go with it.
  initComposerDrafts();

  // node-pty spawn-helpers and claude subprocesses from prior runs that never
  // got to clean up reparent to launchd and pile up across restarts.
  reapOrphanedSpawnHelpers().catch((err) => {
    log.error("reapOrphanedSpawnHelpers failed:", err);
  });
  reapOrphanedAgentProcesses().catch((err) => {
    log.error("reapOrphanedAgentProcesses failed:", err);
  });

  // A GUI-launched process gets launchd's bare PATH, not the login shell's.
  for (const line of fixProcessPath()) {
    log.info(`[shellEnv] ${line}`);
  }
  // Terminals get the active conductor; older Argus versions left versioned dirs.
  applyCurrentConductorPath(process.env);

  configureHostClaudeAccounts();
  // Point this process (and everything inheriting its env) at the active
  // Claude account.
  applyActiveAccountToProcessEnv();

  startMcpServer().catch((err) => {
    log.error("Failed to start MCP server:", err);
  });
  setOutsideHttpHandler({
    matches: isOutsideMcpRoute,
    handle: handleOutsideMcp,
  });
  setOutsideHttpHandler(
    { matches: isWebhookRoute, handle: handleWebhook },
    "webhooks",
  );
  try {
    writeCliShim();
  } catch (err) {
    log.warn("Failed to write the argus CLI shim:", err);
  }

  // Before any listing: EAS devices resolve through their own namespace, and
  // billed sessions an earlier process left running get stopped.
  initEasDeviceHosts();

  // Commands first, so nothing that attaches over the gateway finds a gap.
  registerHostCommands();
  // Until a UI claims them, the host folds agent conversations itself.
  startHostConversations();
  // Images in live chats go to their project's blob store as they arrive.
  startChatImages();
  // Agents the daemon kept running while no host was up; then the temp dirs
  // nobody owns any more.
  startAgentReattach()
    .then(() => sweepAgentTmpDirs())
    .catch((err) => {
      log.error("sweepAgentTmpDirs failed:", err);
    });
  startLineAttribution();
  startLiveActivities();
  startWarmPolicy({ spawn: spawnSpare });
  startProjectIconWatch();
  startIdlePause();
  startLimitAutoSwitch();
  startUsageWarnings();
  startRunnerUpdates();
  // Pinned chats come back idle once the MCP server is listening.
  startPinnedChats();
  // Teammate conversations a crash or restart cut off mid-turn.
  resumeInterruptedThreads(defaultAutoResumeDeps).catch((err) => {
    log.error("resumeInterruptedThreads failed:", err);
  });
  // Outbound only (Socket Mode); a no-op until Slack is connected.
  startSlack();

  setWebClientDir(options.webClientDir ?? null);
  const remoteReady = (
    options.forceRemote
      ? setRemoteConfig({ enabled: true }).then(() => undefined)
      : applyRemoteSettings()
  ).then(
    () => ({ error: null }),
    (err: unknown) => {
      log.error("Failed to start remote access:", err);

      return { error: err instanceof Error ? err.message : String(err) };
    },
  );

  // Push status to every client whenever the tunnel state changes (e.g. a
  // quick tunnel finishing startup and revealing its URL).
  installRemoteStatusBroadcast();

  // Linked hosts publish presence and poll the account log; unlinked ones idle.
  startAccount({ disconnect: disconnectDevice }).catch((err) => {
    log.error("Failed to start the account link:", err);
  });

  startMjpegServer().catch((err) => {
    log.error("Failed to start MJPEG server:", err);
  });

  startHeapSampling();

  return { remoteReady };
}

/**
 * Stop every long-lived host service that needs no waiting on. Synchronous,
 * so a shell can interleave its own teardown (telling windows to save) before
 * the processes go.
 */
export function stopHostServices(): void {
  telemetryCapture("app_quit");
  stopHeapSampling();
  shutdownTelemetry().catch(() => undefined);
  stopAutomationScheduler();
  stopWidgetScheduler();
  stopVolumeWatcher();
  stopAllBranchTracking();
  stopSessionPullRequests();
  stopSessionStacks();
  stopPrWatches();
  stopWorktreeCleanup();
  stopLastMessageStamps();
  stopSessionTriage();
  stopHostConversations();
  stopLiveActivities();
  stopWarmPolicy();
  stopProjectIconWatch();
  stopIdlePause();
  stopLinearMentions();
  stopDutyReports();
  stopThreadUnread();
  stopThreadRecovery();
  stopLimitAutoSwitch();
  stopUsageWarnings();
  stopRunnerUpdates();
  stopSlack();
  stopMcpServer();
  stopRemote();
  stopAccount();
  stopMjpegServer();
  stopAllScreencasts();
  stopAllDebugStreams();
  stopAndroidProxies();
  stopDeviceHosts();
  stopCodeService();
  stopAllLanguageServers();
  stopPowerAssertion();
  webBrowserPool.releaseAll().catch((err) => {
    log.error("webBrowserPool.releaseAll failed:", err);
  });
}

/**
 * Tear down every PTY and agent subprocess and wait for them to exit, so
 * run-commands and their detached grandchildren don't outlive the host and
 * node-pty's spawn-helpers get reaped instead of reparenting to launchd.
 */
export async function terminateHostProcesses(
  options: ShutdownOptions = {},
): Promise<void> {
  await Promise.allSettled([
    // Every EAS session bills until it stops; bounded, the rest is swept next launch.
    stopEasDeviceHosts(),
    destroyAllTerminalsAndWait(1500),
    // `kill()` escalates to SIGKILL after 2 s for a child ignoring SIGTERM.
    options.keepAgents ? releaseAgentsForQuit() : destroyAllAgents(),
  ]);
}

export interface ShutdownOptions {
  /** Leave the agents the daemon holds running; the next host reattaches them. */
  keepAgents?: boolean;
}

/** Orderly shutdown: stop services, then wait for child processes to exit. */
export async function shutdownHost(
  options: ShutdownOptions = {},
): Promise<void> {
  stopHostServices();
  await terminateHostProcesses(options);
}

/**
 * Last-ditch cleanup for exits that skip the orderly path (signals, uncaught
 * exits). Synchronous, so it still runs while the event loop is going away.
 */
export function syncHostCleanup(): void {
  try {
    destroyAllTerminals();
  } catch {
    // Best-effort; we're on the way out.
  }
  try {
    // SIGKILL the tunnel children, else cloudflared/tailscale orphans.
    killTunnelsNow();
    killManagedTunnelNow();
    stopRemote();
  } catch {
    // Best-effort; we're on the way out.
  }
  try {
    stopAllLanguageServers();
  } catch {
    // Best-effort; we're on the way out.
  }
  try {
    stopAndroidProxies();
    stopDeviceHosts();
  } catch {
    // Best-effort; we're on the way out.
  }
  stopPowerAssertion();
}
