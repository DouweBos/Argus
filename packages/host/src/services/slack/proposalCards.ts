/**
 * A teammate's proposals in its Slack thread: the card with Start, a project
 * picker and Dismiss, shown only to the asker, and after Start the teammate stays in charge — it hears
 * the session started and how each of its turns ended, and tells the thread.
 */

import type { SlackBlock } from "./api";
import type { SlackAction } from "./events";
import type { ProposalView } from "./proposalBlocks";
import type { SlackThread, WatchedSession } from "./threads";
import { warn } from "@argus/host/logger";
import {
  answerClicker,
  askerOf,
  postToAsker,
  replaceClicked,
} from "./askerOnly";
import { projectName, projectToken } from "./blocks";
import { memberName, type SlackBotDeps } from "./deps";
import { resultOfStreamLine } from "./progress";
import {
  ACTION_PROPOSAL_DISMISS,
  ACTION_PROPOSAL_PROJECT,
  ACTION_PROPOSAL_START,
  proposalCard,
  proposalDismissed,
  proposalStarted,
} from "./proposalBlocks";

const THREAD_RUN = "thread:";
const REPORT_LIMIT = 2000;
const AGENT_CHANNEL = /^agent:([a-z-]+):(.+)$/;

interface Where {
  channel: string;
  threadTs: string;
}

/** Hands Argus's own note to the thread's teammate, as a turn of its own. */
export type TellTeammate = (thread: SlackThread, text: string) => Promise<void>;

export function isProposalAction(actionId: string): boolean {
  return (
    actionId === ACTION_PROPOSAL_START ||
    actionId === ACTION_PROPOSAL_DISMISS ||
    actionId.startsWith(`${ACTION_PROPOSAL_PROJECT}:`)
  );
}

export class ProposalCards {
  /** The last result line of each watched agent's turn. */
  private results = new Map<string, { text: string; failed: boolean }>();

  constructor(
    private readonly deps: SlackBotDeps,
    private readonly tell: TellTeammate,
  ) {}

  /** A proposal was just created; a teammate thread bound to Slack shows it. */
  async proposalCreated(proposalId: string, runId: string): Promise<void> {
    if (!runId.startsWith(THREAD_RUN) || !this.deps.proposals) {
      return;
    }
    const thread = this.deps.threads.byTeammateThread(
      runId.slice(THREAD_RUN.length),
    );
    if (!thread) {
      return;
    }
    // The gate decides synchronously after creation; let it, then look again.
    await Promise.resolve();
    const proposal = this.deps.proposals.get(proposalId);
    if (!proposal?.startable) {
      return;
    }
    try {
      await postToAsker(
        this.deps,
        { channel: thread.channel, threadTs: thread.threadTs },
        askerOf(this.deps, thread),
        proposalCard({
          proposal,
          speaker: thread.teammate?.name ?? null,
          projects: this.deps.projects(),
        }),
      );
      this.deps.telemetry.proposalCard("shown");
    } catch (e) {
      warn(`[slack] couldn't post a proposal card: ${String(e)}`);
    }
  }

  async handleAction(action: SlackAction, clicked: Where): Promise<void> {
    const proposals = this.deps.proposals;
    if (!proposals) {
      return;
    }
    const proposalId = action.actionId.startsWith(`${ACTION_PROPOSAL_PROJECT}:`)
      ? action.actionId.slice(ACTION_PROPOSAL_PROJECT.length + 1)
      : action.value;
    const proposal = proposals.get(proposalId);
    // The card must be its teammate thread's. Slack may leave the thread out
    // of a click on an ephemeral card, so the channel has to do.
    const thread = proposal?.runId.startsWith(THREAD_RUN)
      ? this.deps.threads.byTeammateThread(
          proposal.runId.slice(THREAD_RUN.length),
        )
      : null;
    if (
      !proposal ||
      !thread?.teammate ||
      thread.channel !== clicked.channel ||
      (!action.ephemeral && thread.threadTs !== clicked.threadTs)
    ) {
      return;
    }
    const where = { channel: thread.channel, threadTs: thread.threadTs };
    if (!proposal.startable) {
      await this.reply(action, where, "That proposal was already handled.");

      return;
    }
    if (action.actionId === ACTION_PROPOSAL_DISMISS) {
      proposals.dismiss(proposal.id);
      this.deps.telemetry.proposalCard("dismissed");
      await this.updateCard(
        action,
        proposalDismissed({
          proposal,
          speaker: thread.teammate.name ?? null,
          by: await memberName(this.deps.api, action.user),
        }),
      );

      return;
    }
    if (action.actionId === ACTION_PROPOSAL_START) {
      await this.start(action, where, thread, proposal);

      return;
    }
    await this.changeProject(action, where, thread, proposal);
  }

  private async changeProject(
    action: SlackAction,
    where: Where,
    thread: SlackThread,
    proposal: ProposalView,
  ): Promise<void> {
    const repoRoot = this.deps
      .projects()
      .find((p) => projectToken(p) === action.value);
    if (!repoRoot) {
      await this.reply(action, where, "That project isn't in Argus any more.");

      return;
    }
    this.deps.proposals!.setProject(proposal.id, repoRoot);
    this.deps.telemetry.proposalCard("project_changed");
    await this.updateCard(
      action,
      proposalCard({
        proposal: { ...proposal, repoRoot },
        speaker: thread.teammate?.name ?? null,
        projects: this.deps.projects(),
      }),
    );
  }

  private async start(
    action: SlackAction,
    where: Where,
    thread: SlackThread,
    proposal: ProposalView,
  ): Promise<void> {
    const repoRoot = proposal.repoRoot;
    if (!repoRoot || !this.deps.projects().includes(repoRoot)) {
      await this.reply(action, where, "Pick a project on the card first.");

      return;
    }
    let started;
    try {
      started = await this.deps.proposals!.accept(proposal.id);
    } catch (e) {
      this.deps.telemetry.proposalCard("start_failed");
      await this.reply(
        action,
        where,
        `I couldn't start it: ${typeof e === "string" ? e : String(e)}`,
      );

      return;
    }
    this.deps.telemetry.proposalCard("started");
    const links = this.deps.links(started.sessionId, started.agentId);
    await this.updateCard(
      action,
      proposalStarted({
        proposal,
        speaker: thread.teammate?.name ?? null,
        by: await memberName(this.deps.api, action.user),
        repoRoot,
        links,
      }),
    );
    const watched: WatchedSession = {
      sessionId: started.sessionId,
      agentId: started.agentId,
      title: proposal.title,
      repoRoot,
    };
    const next = this.deps.threads.put(thread.channel, thread.threadTs, {
      watching: [...(thread.watching ?? []), watched],
    });
    const who = await this.deps.api.userName(action.user).catch(() => null);
    await this.tell(
      next,
      [
        `(From Argus, not the person in Slack.) ${who ?? "Someone"} pressed Start on your proposal "${proposal.title}".`,
        `It is running in ${projectName(repoRoot)} (\`${repoRoot}\`): session ${started.sessionId}, agent ${started.agentId}.`,
        `Link: ${links.web ?? links.app}`,
        "Tell the thread in one line that it started, with the link. Argus tells you when the session finishes; check on it or steer it with `agent_status`, `read_agent_transcript` and `send_agent_message` on that agent.",
      ].join("\n"),
    );
  }

  /** Agent events: a watched session's turn ending goes back to its teammate. */
  handleHostEvent(channel: string, payload: unknown): void {
    if (channel === "agent:started") {
      this.agentStarted(
        payload as {
          agent_id?: string;
          session_id?: string;
          parent_agent_id?: string | null;
        },
      );

      return;
    }
    const match = AGENT_CHANNEL.exec(channel);
    if (!match) {
      return;
    }
    const [, kind, agentId] = match as unknown as [string, string, string];
    if (kind === "event") {
      const result = resultOfStreamLine(payload as string);
      if (result && this.watched(agentId)) {
        this.results.set(agentId, result);
      }

      return;
    }
    if (kind !== "status") {
      return;
    }
    const status = payload as string;
    const result = this.results.get(agentId);
    if (
      (status === "idle" && result) ||
      status === "stopped" ||
      status === "error"
    ) {
      this.results.delete(agentId);
      const found = this.watched(agentId);
      if (found) {
        this.report(found.thread, found.session, status, result ?? null).catch(
          () => undefined,
        );
      }
    }
  }

  private watched(
    agentId: string,
  ): { thread: SlackThread; session: WatchedSession } | null {
    for (const thread of this.deps.threads.all()) {
      const session = thread.watching?.find((w) => w.agentId === agentId);
      if (session) {
        return { thread, session };
      }
    }

    return null;
  }

  /** A resumed or replaced agent in a watched session takes over the watch. */
  private agentStarted(info: {
    agent_id?: string;
    session_id?: string;
    parent_agent_id?: string | null;
  }): void {
    if (!info.agent_id || !info.session_id || info.parent_agent_id) {
      return;
    }
    const thread = this.deps.threads.byWatchedSession(info.session_id);
    if (!thread) {
      return;
    }
    this.deps.threads.put(thread.channel, thread.threadTs, {
      watching: thread.watching!.map((w) =>
        w.sessionId === info.session_id ? { ...w, agentId: info.agent_id! } : w,
      ),
    });
  }

  private async report(
    thread: SlackThread,
    session: WatchedSession,
    status: string,
    result: { text: string; failed: boolean } | null,
  ): Promise<void> {
    const success = status === "idle" && result !== null && !result.failed;
    const ENDED: Record<string, string> = {
      idle: result?.failed
        ? "finished its turn with an error"
        : "finished its turn",
      error: "crashed",
    };
    const ended = ENDED[status] ?? "was stopped";
    if (status !== "idle") {
      this.deps.threads.put(thread.channel, thread.threadTs, {
        watching: (thread.watching ?? []).filter(
          (w) => w.sessionId !== session.sessionId,
        ),
      });
    }
    const excerpt = result?.text.trim()
      ? result.text.trim().slice(0, REPORT_LIMIT)
      : "(no final message)";
    const links = this.deps.links(session.sessionId, session.agentId);
    this.deps.telemetry.sessionReported(success);
    await this.tell(
      thread,
      [
        `(From Argus, not the person in Slack.) The session for "${session.title}" in ${projectName(session.repoRoot)} ${ended}.`,
        `Session ${session.sessionId}, agent ${session.agentId}. Link: ${links.web ?? links.app}`,
        "Its last message:",
        "",
        excerpt,
        "",
        "Tell the thread how it went in two or three lines, with the link.",
      ].join("\n"),
    );
  }

  dispose(): void {
    this.results.clear();
  }

  private async updateCard(
    action: SlackAction,
    message: { text: string; blocks: SlackBlock[] },
  ): Promise<void> {
    try {
      await replaceClicked(this.deps, action, message);
    } catch (e) {
      warn(`[slack] couldn't update a proposal card: ${String(e)}`);
    }
  }

  private async reply(
    action: SlackAction,
    where: Where,
    text: string,
  ): Promise<void> {
    await answerClicker(this.deps, action, where, text);
  }
}
