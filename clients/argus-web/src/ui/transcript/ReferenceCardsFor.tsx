/**
 * The live cards under a message for the agents, sessions, proposals, pull
 * requests, issues and runs it links (spec/composites/reference-cards.md).
 * Each card reads its own data by id from the stores, so it stays live.
 */

import { useMemo } from "react";
import {
  displayBlocks,
  effectiveWorkflowStatus,
  type EntityReference,
  extractEntityLinks,
  pauseLabel,
  referenceKey,
  relativeTimeMs,
} from "@argus/client-core";
import {
  Icons,
  ReferenceAgentCard,
  ReferenceCardPlaceholder,
  ReferenceCards,
  ReferenceGoneRow,
  SessionCard,
} from "@argus/peacock";
import type {
  RemoteAgentStatus,
  RemoteMessage,
  RemoteSession,
} from "../../lib/protocol";
import { useAgentsStore } from "../../stores/agents";
import { useGitStore } from "../../stores/git";
import { useProjectsStore } from "../../stores/projects";
import { useProposalsStore } from "../../stores/proposals";
import { agentAwaitingLabel, agentMetaLabel, mapAgentStatus } from "../agentStatus";
import { ProposalCardFor } from "../automations/ProposalCardFor";
import { CiRunReference } from "./CiReferenceCards";
import {
  IssueReference,
  PullRequestReference,
  RunReference,
} from "./ReferenceItemCards";
import {
  fallbackLabel,
  openReference,
  type ReferenceCardProps,
  referenceLabels,
  useLoadOnce,
} from "./referenceLookup";

export function ReferenceCardsFor({
  refs,
  labels,
  variant = "plain",
}: {
  refs: EntityReference[];
  /** Each link's own text, by `referenceKey`: the label a gone card shows. */
  labels?: Map<string, string>;
  variant?: "message" | "plain";
}) {
  if (refs.length === 0) {
    return null;
  }

  return (
    <ReferenceCards variant={variant}>
      {refs.map((ref) => {
        const key = referenceKey(ref);

        return (
          <ReferenceCardFor
            key={key}
            label={labels?.get(key) ?? fallbackLabel(ref)}
            reference={ref}
          />
        );
      })}
    </ReferenceCards>
  );
}

/** The cards under a finished assistant message; its own agent and session get none. */
export function MessageReferenceCards({
  agentId,
  msg,
}: {
  /** The agent whose transcript this is. */
  agentId: string;
  msg: RemoteMessage;
}) {
  const ownSession = useAgentsStore(
    (s) => s.statusByAgent[agentId]?.session_id,
  );
  const listedSession = useProjectsStore(
    (s) => findAgent(agentId, s)?.session_id,
  );
  const sessionId = ownSession ?? listedSession;
  const text = msg.role === "assistant" ? displayBlocks(msg).join("\n\n") : "";
  const { refs, labels } = useMemo(
    () => ({
      refs: extractEntityLinks(
        text,
        (ref) =>
          (ref.kind === "agent" && ref.agentId === agentId) ||
          (ref.kind === "session" && ref.sessionId === sessionId),
      ),
      labels: referenceLabels(text),
    }),
    [agentId, sessionId, text],
  );

  return <ReferenceCardsFor labels={labels} refs={refs} variant="message" />;
}

function ReferenceCardFor({
  reference,
  label,
}: {
  reference: EntityReference;
  label: string;
}) {
  switch (reference.kind) {
    case "agent":
      return <AgentReference label={label} reference={reference} />;
    case "session":
      return <SessionReference label={label} reference={reference} />;
    case "proposal":
      return <ProposalReference label={label} reference={reference} />;
    case "pullRequest":
      return <PullRequestReference label={label} reference={reference} />;
    case "issue":
      return <IssueReference label={label} reference={reference} />;
    case "run":
      return <RunReference label={label} reference={reference} />;
    case "ciRun":
      return (
        <CiRunReference
          label={label}
          params={{
            repo: reference.repo,
            runId: reference.runId,
            sessionId: reference.sessionId,
            source: "message",
          }}
        />
      );
  }
}

function findAgent(
  agentId: string,
  s: ReturnType<typeof useProjectsStore.getState>,
): RemoteAgentStatus | undefined {
  return (
    s.recentAgents.find((a) => a.agent_id === agentId) ??
    Object.values(s.agentsByRepo)
      .flat()
      .find((a) => a.agent_id === agentId)
  );
}

function findSession(
  sessionId: string,
  s: ReturnType<typeof useProjectsStore.getState>,
): RemoteSession | undefined {
  return Object.values(s.sessionsByRepo)
    .flat()
    .find((x) => x.id === sessionId);
}

const loadAgent = (agentId: string) =>
  useAgentsStore.getState().loadAgentStatus(agentId);

function AgentReference({ reference, label }: ReferenceCardProps<"agent">) {
  const { agentId, sessionId } = reference;
  const status = useAgentsStore((s) => s.statusByAgent[agentId]);
  const listed = useProjectsStore((s) => findAgent(agentId, s));
  const session = useProjectsStore((s) => findSession(sessionId, s));
  const agent = status ?? listed;
  const tried = useLoadOnce(!agent, agentId, loadAgent);

  if (!agent) {
    return tried ? (
      <ReferenceGoneRow kind="agent" label={label} />
    ) : (
      <ReferenceCardPlaceholder kind="agent" />
    );
  }
  const activity = agent.last_activity_at
    ? relativeTimeMs(agent.last_activity_at)
    : agentMetaLabel(agent.status);

  return (
    <ReferenceAgentCard
      meta={agentAwaitingLabel(agent) ?? activity}
      name={agent.title?.trim() || label}
      session={
        session ? (session.display_name ?? session.branch) : agent.session_label
      }
      status={agent.awaiting ? "pending" : mapAgentStatus(agent.status)}
      onOpen={() => openReference(reference)}
    />
  );
}

/** Every project's sessions, for a session no list holds yet. */
const loadAllSessions = async () => {
  const projects = useProjectsStore.getState();
  await Promise.all(
    projects.projects
      .filter((p) => !projects.sessionsByRepo[p.repo_root])
      .map((p) => projects.loadSessions(p.repo_root)),
  );
};

function SessionReference({ reference, label }: ReferenceCardProps<"session">) {
  const session = useProjectsStore((s) => findSession(reference.sessionId, s));
  const git = useGitStore((s) => s.gitStatusBySession[reference.sessionId]);
  const tried = useLoadOnce(!session, "sessions", loadAllSessions);

  if (!session) {
    return tried ? (
      <ReferenceGoneRow kind="session" label={label} />
    ) : (
      <ReferenceCardPlaceholder kind="session" />
    );
  }
  const name = session.display_name ?? session.branch;
  const workflow = effectiveWorkflowStatus(session);
  const status =
    pauseLabel(session) ??
    (session.status === "ready" ? workflow?.replace("_", " ") : session.status);
  const added = git?.diff_additions ?? 0;
  const removed = git?.diff_deletions ?? 0;

  return (
    <SessionCard
      framed
      interactive
      diff={
        added > 0 || removed > 0
          ? { added: added || undefined, removed: removed || undefined }
          : undefined
      }
      icon={
        session.kind === "project_root" ? (
          <Icons.RepoIcon size={13} />
        ) : (
          <Icons.BranchIcon size={13} />
        )
      }
      status={status ? { label: status, tone: "neutral" } : undefined}
      subtitle={name !== session.branch ? session.branch : undefined}
      title={name}
      onSelect={() => openReference(reference)}
    />
  );
}

const loadProposal = (id: string) =>
  useProposalsStore.getState().loadProposal(id);

function ProposalReference({
  reference,
  label,
}: ReferenceCardProps<"proposal">) {
  const { proposalId } = reference;
  const detail = useProposalsStore((s) => s.detailById[proposalId]);
  const listed = useProposalsStore(
    (s) =>
      s.pending.find((p) => p.id === proposalId) ??
      s.recent.find((p) => p.id === proposalId),
  );
  // The lists are refreshed as decisions land; a detail read once can lag them.
  const proposal = listed ?? detail;
  const tried = useLoadOnce(detail === undefined && !listed, proposalId, loadProposal);

  if (!proposal) {
    return tried || detail === null ? (
      <ReferenceGoneRow kind="proposal" label={label} />
    ) : (
      <ReferenceCardPlaceholder kind="proposal" />
    );
  }

  return (
    <ProposalCardFor
      showDecided
      proposal={proposal}
      onOpen={() => openReference(reference)}
    />
  );
}
