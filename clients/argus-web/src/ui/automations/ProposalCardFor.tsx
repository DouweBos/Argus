/**
 * Peacock's `ProposalCard`, wired to the gateway: start (with or without a
 * note), ask for a revision, mark done, dismiss, or follow the CTA. A
 * computer this browser only monitors shows the card read-only.
 */

import { type ReactNode, useState } from "react";
import type { RemoteProposal } from "@argus/remote-protocol";
import {
  decidedNote,
  proposalPrimary,
  proposalStartState,
} from "@argus/client-core";
import { Badge, ProposalCard, type ProposalCardAction } from "@argus/peacock";
import { openAgent } from "../../routing/open";
import { appNavigate } from "../../routing/router";
import { useConnectionStore } from "../../stores/connection";
import { useProposalsStore } from "../../stores/proposals";
import { capture } from "../../telemetry/telemetry";
import { cleanupNote } from "./cleanupNote";
import { DeletePathsConfirm } from "./DeletePathsConfirm";
import { proposalRunScreen } from "./runRoute";

function openExternal(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

/** Argus never runs it: you paste it into a terminal, then mark it done. */
function copyCommand(command: string): void {
  capture("web_proposal_handled", { action: "copy_command" });
  void navigator.clipboard.writeText(command).catch(() => undefined);
}

/** What happened to it; a cleanup that deleted files says what it freed. */
function decidedContent(proposal: RemoteProposal): ReactNode {
  const cleaned = proposal.cleanup_result;
  if (!cleaned || proposal.status === "pending") {
    return decidedNote(proposal, proposal.automation_name);
  }

  return cleanupNote(cleaned).map((line, i) => (
    <span key={line}>
      {i > 0 && <br />}
      {line}
    </span>
  ));
}

export function ProposalCardFor({
  afterDecide,
  onOpen,
  proposal,
  showDecided = false,
}: {
  /** Where to go once a dismissal or "done" lands (the proposal's own page leaves). */
  afterDecide?: () => void;
  /** Makes the title open the proposal's own screen. */
  onOpen?: () => void;
  proposal: RemoteProposal;
  /** Read what happened to a decided one, rather than hiding it. */
  showDecided?: boolean;
}) {
  const hasControl = useConnectionStore((s) => s.hasControl());
  const busy = useProposalsStore((s) => s.busy.includes(proposal.id));
  const requesting = useProposalsStore((s) =>
    s.requesting.includes(proposal.id),
  );
  const refusal = useProposalsStore((s) => s.requestErrors[proposal.id]);
  const store = useProposalsStore.getState;
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const pending = proposal.status === "pending";
  const decided = showDecided ? decidedContent(proposal) : null;
  const readOnly = !hasControl && pending;
  const { error, progress } = proposalStartState(proposal, {
    refusal,
    requesting,
  });

  const start = async (note?: string) => {
    const started = await store().accept(proposal.id, note);
    if (started) {
      openAgent({ agent_id: started.agentId, session_id: started.sessionId });
    }
  };

  const primarySpec = proposalPrimary(
    proposal.cta,
    Boolean(proposal.start_error ?? refusal),
  );
  let primary: ProposalCardAction | undefined;
  if (primarySpec?.kind === "start") {
    primary = {
      kind: "start",
      label: primarySpec.label,
      onClick: () => void start(),
    };
  } else if (primarySpec?.kind === "destroy") {
    primary = {
      kind: "destroy",
      label: primarySpec.label,
      confirm: primarySpec.confirm,
      onClick: () => void store().performCleanup(proposal.id),
    };
  } else if (primarySpec?.kind === "delete_paths") {
    primary = {
      kind: "destroy",
      label: primarySpec.label,
      confirmsItself: true,
      onClick: () => setConfirmingDelete(true),
    };
  } else if (primarySpec?.kind === "copy_command") {
    const command = primarySpec.command;
    primary = {
      kind: "copy",
      label: primarySpec.label,
      onClick: () => copyCommand(command),
    };
  } else if (primarySpec?.kind === "open") {
    const url = primarySpec.url;
    primary = {
      kind: "open",
      label: primarySpec.label,
      onClick: () => openExternal(url),
    };
  }
  const canAct = hasControl && pending && !decided;

  return (
    <>
      {confirmingDelete && primarySpec && (
        <DeletePathsConfirm
          confirmLabel={primarySpec.label}
          proposalId={proposal.id}
          onClose={() => setConfirmingDelete(false)}
        />
      )}
      <ProposalCard
      busy={busy}
      command={
        primarySpec?.kind === "copy_command" ? primarySpec.command : undefined
      }
      confidence={proposal.confidence}
      decided={
        decided ??
        (readOnly
          ? "Deciding needs control of this computer. Pair with control to start or dismiss it."
          : undefined)
      }
      error={error}
      meta={
        <>
          {proposal.project && <Badge tone="neutral">{proposal.project}</Badge>}
          <Badge tone="neutral">{proposal.automation_name}</Badge>
        </>
      }
      primary={canAct ? primary : undefined}
      progress={progress}
      rationale={proposal.rationale || undefined}
      revisionRequest={proposal.revision_request || undefined}
      sourceLabel={proposal.source_label ?? undefined}
      summary={proposal.summary}
      title={proposal.title}
      onDismiss={(reason) => {
        void store()
          .dismiss(proposal.id, reason)
          .then((ok) => ok && afterDecide?.());
      }}
      onOpen={onOpen}
      onOpenRun={
        proposal.run_id
          ? () => {
              capture("web_proposal_opened");
              appNavigate(
                proposalRunScreen({
                  automation_id: proposal.automation_id,
                  run_id: proposal.run_id as string,
                }),
              );
            }
          : undefined
      }
      onOpenSource={
        proposal.source_url
          ? () => openExternal(proposal.source_url as string)
          : undefined
      }
      onRequestRevision={
        canAct
          ? (note) => void store().requestRevision(proposal.id, note)
          : undefined
      }
      onResolve={
        canAct
          ? (note) => {
              void store()
                .resolve(proposal.id, note)
                .then((ok) => ok && afterDecide?.());
            }
          : undefined
      }
      onStartWithNote={
        canAct && proposal.cta?.kind === "start_session"
          ? (note) => void start(note)
          : undefined
      }
    />
    </>
  );
}
