/**
 * The Slack bot's seam, wired to the real host: sessions, agents, the
 * permission flow every client answers through, and telemetry.
 */

import type { SlackApi } from "./api";
import type { SlackBotDeps } from "./deps";
import type { SlackThread, SlackThreadStore } from "./threads";
import type { FollowCandidate, FollowTarget } from "../teammate/followRouting";
import { limitResetAt } from "@argus/claude-accounts";
import type { ImageAttachment } from "@argus/remote-protocol";
import { emitHostEvent } from "@argus/host/bus";
import { appState } from "../../state";
import { getPublicUrl, isRemoteActive } from "../remote/remoteService";
import { startAgentWhenReady } from "../remote/startWhenReady";
import { createSession } from "../session/manager";
import { waitForSessionReady } from "../session/waitForReady";
import { ensureFrontDesk, isFrontDesk } from "../teammate/frontDesk";
import { findTeammate, teammateCache } from "../teammate/registry";
import { teammatesActive } from "../teammate/settings";
import { capture } from "../telemetry/telemetry";
import { SLACK_REPLY_STYLE } from "./replyStyle";
import { sessionDeletion, slackProposals } from "./sessionHooks";
import { setSlackWarning } from "./status";
import { loadSlackConfig, loadSlackIdentity, updateSlackConfig } from "./store";

export function sessionLinks(
  sessionId: string,
  agentId: string | null,
): { app: string; web: string | null } {
  const route = agentId
    ? `sessions/${encodeURIComponent(sessionId)}/agents/${encodeURIComponent(agentId)}`
    : `sessions/${encodeURIComponent(sessionId)}/agents`;
  const gateway = isRemoteActive() ? getPublicUrl() : null;
  const web = gateway
    ? `${gateway.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/+$/, "")}/${route}`
    : null;

  return { app: `argus://${route}`, web };
}

function topLevelAgent(sessionId: string): string | null {
  for (const agent of appState.agents.values()) {
    if (agent.sessionId === sessionId && !agent.parentAgentId) {
      return agent.agentId;
    }
  }

  return null;
}

async function continueSession(
  thread: SlackThread,
  text: string,
  images: ImageAttachment[],
  author: string | null,
  authorUrl?: string | null,
  fromOwner = false,
): Promise<{ agentId: string } | null> {
  if (thread.teammate) {
    return await continueTeammate(
      thread.teammate,
      text,
      images,
      author,
      authorUrl,
      fromOwner,
    );
  }
  const sessionId = thread.sessionId;
  if (!sessionId || !appState.sessions.has(sessionId)) {
    return null;
  }
  let agentId =
    thread.agentId && appState.agents.has(thread.agentId)
      ? thread.agentId
      : topLevelAgent(sessionId);
  // Lazy: the agent stack reaches back to the gateway through notifications.
  if (!agentId) {
    await waitForSessionReady(sessionId);
    const { startAgent } = await import("../agent/agentService");
    const info = await startAgent(
      sessionId,
      undefined,
      undefined,
      thread.resumeRef ?? undefined,
      SLACK_REPLY_STYLE,
    );
    emitHostEvent("agent:started", info);
    agentId = info.agent_id;
  }
  const { submitAgentMessage } = await import("../agent/conversation/actions");
  await submitAgentMessage(agentId, {
    text,
    author: author ?? undefined,
    authorUrl: authorUrl ?? undefined,
    images: images.length ? images : undefined,
  });

  return { agentId };
}

/** A teammate's thread: its agent, woken or resumed under the teammate's prompt. */
async function continueTeammate(
  ref: { teammateId: string; threadId: string },
  text: string,
  images: ImageAttachment[],
  author: string | null,
  authorUrl: string | null | undefined,
  fromOwner: boolean,
): Promise<{ agentId: string } | null> {
  const { openThread } = await import("../teammate/threads");
  let agentId: string;
  try {
    agentId = (await openThread(ref.teammateId, { threadId: ref.threadId }))
      .agent_id;
  } catch {
    return null;
  }
  const { submitAgentMessage } = await import("../agent/conversation/actions");
  await submitAgentMessage(agentId, {
    text,
    author: author ?? undefined,
    authorUrl: authorUrl ?? undefined,
    images: images.length ? images : undefined,
    fromOwner,
  });

  return { agentId };
}

function teammateByHandle(handle: string): { id: string; name: string } | null {
  if (!teammatesActive()) {
    return null;
  }
  const teammate = teammateCache().find((t) => t.handle === handle);

  return teammate ? { id: teammate.id, name: teammate.name } : null;
}

/** The teammate untagged messages go to: the one picked, else the front desk. */
function untaggedTeammate(
  preferredId: string | null,
): { id: string; name: string } | null {
  if (!teammatesActive()) {
    return null;
  }
  const teammate =
    (preferredId ? findTeammate(preferredId) : null) ?? ensureFrontDesk();

  return { id: teammate.id, name: teammate.name };
}

/** Teammates that could follow `target`; a PR brings its linked Linear issues and projects. */
async function followCandidatesFor(
  target: FollowTarget,
  context: string,
): Promise<FollowCandidate[]> {
  if (!teammatesActive()) {
    return [];
  }
  // Lazy: the follow sources reach back into Slack.
  const [{ pullRequestLinks }, { followCandidates, NO_LINKS }, { dutiesOf }] =
    await Promise.all([
      import("../signals/follows/resolve"),
      import("../teammate/followRouting"),
      import("../teammate/manager"),
    ]);
  const links =
    target.kind === "pull_request"
      ? await pullRequestLinks(target.ref).catch(() => NO_LINKS)
      : NO_LINKS;

  return followCandidates(
    teammateCache()
      .filter((t) => !isFrontDesk(t))
      .map((teammate) => ({ teammate, duties: dutiesOf(teammate.id) })),
    target,
    links,
    context,
  );
}

async function startTeammate(teammateId: string) {
  const { openThread } = await import("../teammate/threads");
  const opened = await openThread(teammateId, {
    fresh: true,
    surface: "slack",
  });

  return {
    sessionId: opened.session_id,
    agentId: opened.agent_id,
    threadId: opened.thread.id,
  };
}

export function hostDeps(
  teamId: string,
  api: SlackApi,
  threads: SlackThreadStore,
  respondToPermission: SlackBotDeps["respondToPermission"],
  onChannelMessage: SlackBotDeps["onChannelMessage"],
  onConfigChanged: () => void,
): SlackBotDeps {
  return {
    api,
    threads,
    config: () => loadSlackConfig(teamId),
    updateConfig: (fn) => {
      const next = updateSlackConfig(teamId, fn);
      onConfigChanged();

      return next;
    },
    identity: () => loadSlackIdentity(teamId),
    projects: () => [...appState.repoRoots],
    startSession: async (repoRoot, prompt, images) => {
      const session = await createSession(
        repoRoot,
        "",
        prompt.slice(0, 500) || "Request from Slack",
      );
      const agentReady = startAgentWhenReady(session.id, prompt, {
        images: images.length ? images : undefined,
        appendSystemPrompt: SLACK_REPLY_STYLE,
      });

      return { sessionId: session.id, agentReady };
    },
    continueSession,
    teammateByHandle,
    untaggedTeammate,
    followCandidates: followCandidatesFor,
    teammateDirectory: () =>
      teammatesActive()
        ? teammateCache().map((t) => ({ handle: t.handle, name: t.name }))
        : [],
    proposals: slackProposals,
    sessionDeletion,
    deleteSession: async (sessionId) => {
      const { deleteSession } = await import("../session/manager");
      await deleteSession(sessionId, false);
    },
    startTeammate,
    resumeTeammate: async (threadId, author) => {
      const { threadRecord } = await import("../teammate/threads");
      if (!threadRecord(threadId)) {
        return null;
      }
      const { resumeThread } = await import("../teammate/recovery");
      const opened = await resumeThread(threadId, "slack", author ?? undefined);

      return { agentId: opened.agent_id };
    },
    limitResetAt: (agentId) => limitResetAt(agentId),
    pendingPrompt: (agentId, toolUseId) => {
      const prompt = appState.agentPendingPermissions
        .get(agentId)
        ?.get(toolUseId);

      return prompt
        ? { toolName: prompt.tool_name, toolInput: prompt.tool_input }
        : null;
    },
    respondToPermission,
    resumeRef: (agentId) => appState.agents.get(agentId)?.resumeRef ?? null,
    links: sessionLinks,
    notePosted: (thread, post) => {
      const threadId = thread.teammate?.threadId;
      if (threadId) {
        import("../teammate/slackPosts")
          .then(({ recordSlackPost }) =>
            recordSlackPost(threadId, { team_id: teamId, ...post }),
          )
          .catch(() => undefined);
      }
    },
    telemetry: {
      messageHandled: (props) => capture("slack_message_handled", props),
      permissionAnswered: (decision) =>
        capture("slack_permission_answered", { decision }),
      proposalCard: (action) => capture("slack_proposal_card", { action }),
      sessionReported: (success) =>
        capture("slack_session_reported", { success }),
      unknownHandle: (props) => capture("slack_unknown_handle", props),
      sessionDeleted: (props) => capture("slack_session_deleted", props),
      statusFallback: (reason) => capture("slack_status_fallback", { reason }),
      threadMembership: (action) =>
        capture("slack_thread_membership", { action }),
      followRouted: (props) => capture("slack_follow_routed", props),
    },
    onChannelMessage,
    setWarning: (warning) => {
      setSlackWarning(teamId, warning);
      onConfigChanged();
    },
  };
}
