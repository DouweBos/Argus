/**
 * At the end of a turn, links what the agent mentioned but didn't link
 * (`linkReferences`), against the agents, sessions, remotes, Linear teams and
 * commits this host knows.
 */

import type { AgentConversation } from "@argus/conversation/types";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { argusLink } from "../../../lib/argusLink";
import { appState } from "../../../state";
import { automationOwningSession } from "../../automation/ownedSessions";
import { getGithubSlugs } from "../../github/pullRequests";
import { linearApi, listLinearTeams } from "../../integrations/service";
import { git } from "../../session/git";
import { teammateThreadForSession } from "../../teammate/threadSessions";
import { capture as telemetryCapture } from "../../telemetry/telemetry";
import { agentName, sessionName } from "../agentName";
import { conversationOf, type Tracked, trackedEntry, update } from "./folded";
import {
  agentLinkCount,
  commitCandidates,
  type LinkContext,
  type LinkedKind,
  type LinkTarget,
  linkReferences,
  pullRequestCandidates,
} from "./linkReferences";

const execFileAsync = promisify(execFile);

const TEAMS_TTL_MS = 10 * 60_000;
const MAX_COMMITS = 20;
const MAX_PULL_REQUESTS = 10;

let teams: { keys: Set<string>; at: number } | null = null;
let projectRepos: { slugs: string[]; at: number } | null = null;
/** `owner/repo#n` → whether it is a pull request; numbers never change kind. */
const pullRequestKinds = new Map<string, boolean>();

/** Link the assistant messages of the turn that just ended. */
export function linkTurnReferences(agentId: string, entry: Tracked): void {
  const messages = turnMessages(conversationOf(agentId));
  if (messages.length === 0) {
    return;
  }
  const original = new Map(messages.map((m) => [m.id, m.textBlocks]));
  const text = messages.flatMap((m) => m.textBlocks).join("\n");
  const prompt = promptBefore(conversationOf(agentId));
  contextFor(entry.sessionId, text, `${prompt}\n${text}`)
    .then((ctx) => {
      if (trackedEntry(agentId) !== entry) {
        return;
      }
      const linked: LinkedKind[] = [];
      update(agentId, entry, (c) => {
        let changed = false;
        const next = c.messages.map((m) => {
          const before = original.get(m.id);
          // Untouched since it was read, so nothing newer is overwritten.
          if (!before || before !== m.textBlocks) {
            return m;
          }
          const blocks = m.textBlocks.map((block) => {
            const result = linkReferences(block, ctx);
            linked.push(...result.linked);

            return result.text;
          });
          if (blocks.every((b, i) => b === m.textBlocks[i])) {
            return m;
          }
          changed = true;

          return { ...m, textBlocks: blocks };
        });

        return changed ? { ...c, messages: next } : null;
      });
      const byAgent = agentLinkCount(text);
      if (byAgent + linked.length > 0) {
        telemetryCapture("chat_references_linked", {
          surface: surfaceOf(entry.sessionId),
          by_agent: byAgent,
          by_host: linked.length,
          kinds: [...new Set(linked)].sort(),
        });
      }
    })
    .catch(() => undefined);
}

/** The agent's messages since the user's last one. */
function turnMessages(conv: AgentConversation): AgentConversation["messages"] {
  const out: AgentConversation["messages"] = [];
  for (let i = conv.messages.length - 1; i >= 0; i--) {
    const m = conv.messages[i]!;
    if (m.role === "user") {
      break;
    }
    if (m.role === "assistant" && m.textBlocks.length > 0) {
      out.unshift(m);
    }
  }

  return out;
}

/** The user's message the turn answers, whose numbered list `#n` may point into. */
function promptBefore(conv: AgentConversation): string {
  for (let i = conv.messages.length - 1; i >= 0; i--) {
    const m = conv.messages[i]!;
    if (m.role === "user") {
      return m.textBlocks.join("\n");
    }
  }

  return "";
}

function surfaceOf(
  sessionId: string,
): "assistant" | "automation" | "coding" | "teammate" {
  const session = appState.sessions.get(sessionId);
  if (session?.kind === "assistant") {
    return "assistant";
  }
  if (teammateThreadForSession(sessionId)) {
    return "teammate";
  }
  if (
    session?.kind === "automation_host" ||
    automationOwningSession(sessionId)
  ) {
    return "automation";
  }

  return "coding";
}

async function contextFor(
  sessionId: string,
  text: string,
  listContext: string,
): Promise<LinkContext> {
  const session = appState.sessions.get(sessionId);
  const reposOf = async (): Promise<{ repos: string[]; prs: Set<number> }> => {
    if (!session || !/#\d/.test(text)) {
      return { repos: [], prs: new Set() };
    }
    const repos = await getGithubSlugs(session.repo_root).catch(() => []);
    const prs =
      repos.length === 1
        ? await knownPullRequests(
            repos[0]!,
            pullRequestCandidates(text, listContext),
          )
        : new Set<number>();

    return { repos, prs };
  };
  const [{ repos, prs }, knownRepos, linearTeams, commits] = await Promise.all([
    reposOf(),
    /\w#\d/.test(text) ? allProjectRepos() : Promise.resolve([]),
    /[A-Z]-\d/.test(text)
      ? linearTeamKeys()
      : Promise.resolve(new Set<string>()),
    session
      ? knownCommits(sessionId, session.path, text)
      : Promise.resolve(new Map()),
  ]);

  return {
    entity: entityLookup,
    repos,
    knownRepos,
    linearTeams,
    commit: (sha) => commits.get(sha) ?? null,
    pullRequests: prs,
  };
}

/** The candidates that are pull requests of `repo`, not issues or nothing. */
async function knownPullRequests(
  repo: string,
  candidates: number[],
): Promise<Set<number>> {
  const checked = await Promise.all(
    candidates.slice(0, MAX_PULL_REQUESTS).map(async (n) => {
      const key = `${repo}#${n}`;
      let isPr = pullRequestKinds.get(key);
      if (isPr === undefined) {
        isPr = await execFileAsync("gh", [
          "api",
          `repos/${repo}/pulls/${n}`,
          "--jq",
          ".number",
        ]).then(
          () => true,
          (e: { stderr?: string }) =>
            // Only a 404 is an answer; offline or signed out says nothing.
            /HTTP 404/.test(e.stderr ?? "") ? false : undefined,
        );
        if (isPr !== undefined) {
          pullRequestKinds.set(key, isPr);
        }
      }

      return isPr ? n : null;
    }),
  );

  return new Set(checked.filter((n) => n !== null));
}

/** A live agent or session whose id is, or starts with, what was written. */
function entityLookup(idOrPrefix: string): LinkTarget | null {
  const agents = [...appState.agents.values()].filter((a) =>
    a.agentId.startsWith(idOrPrefix),
  );
  const sessions = [...appState.sessions.values()].filter((s) =>
    s.id.startsWith(idOrPrefix),
  );
  if (agents.length + sessions.length !== 1) {
    return null;
  }
  const agent = agents[0];
  if (agent) {
    return {
      kind: "agent",
      label: agentName(agent.agentId, agent.sessionId),
      link: argusLink.agent(agent.sessionId, agent.agentId),
    };
  }
  const session = sessions[0]!;

  return {
    kind: "session",
    label: sessionName(session) ?? session.id,
    link: argusLink.session(session.id),
  };
}

/** GitHub `owner/repo` of every project on this host. */
async function allProjectRepos(): Promise<string[]> {
  if (projectRepos && Date.now() - projectRepos.at < TEAMS_TTL_MS) {
    return projectRepos.slugs;
  }
  const lists = await Promise.all(
    [...appState.repoRoots].map((root) => getGithubSlugs(root).catch(() => [])),
  );
  projectRepos = { slugs: [...new Set(lists.flat())], at: Date.now() };

  return projectRepos.slugs;
}

async function linearTeamKeys(): Promise<Set<string>> {
  if (!linearApi()) {
    return new Set();
  }
  if (teams && Date.now() - teams.at < TEAMS_TTL_MS) {
    return teams.keys;
  }
  const keys = new Set(
    (await listLinearTeams().catch(() => [])).map((t) => t.key.toUpperCase()),
  );
  teams = { keys, at: Date.now() };

  return keys;
}

/** The candidates that name a commit in the worktree, by the SHA as written. */
async function knownCommits(
  sessionId: string,
  cwd: string,
  text: string,
): Promise<Map<string, LinkTarget>> {
  const candidates = commitCandidates(text).slice(0, MAX_COMMITS);
  const found = new Map<string, LinkTarget>();
  if (candidates.length === 0) {
    return found;
  }
  const out = await git(cwd, [
    "log",
    "--no-walk=unsorted",
    "--ignore-missing",
    "--format=%H",
    ...candidates,
  ]).catch(() => "");
  const shas = out.split("\n").filter(Boolean);
  for (const candidate of candidates) {
    const sha = shas.find((s) => s.startsWith(candidate));
    if (sha) {
      found.set(candidate, {
        kind: "commit",
        label: candidate.slice(0, 7),
        link: argusLink.commit(sessionId, sha),
      });
    }
  }

  return found;
}
