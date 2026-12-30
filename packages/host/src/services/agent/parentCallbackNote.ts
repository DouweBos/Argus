/** The text of a callback note: who stopped, why, and where its branch stands. Never the child's output. */

import { argusLink } from "../../lib/argusLink";
import { appState } from "../../state";
import { git } from "../session/git";

export type CallbackReason = "error" | "idle" | "needs_answer" | "stopped";
export type AnswerKind = "permission" | "plan" | "question" | "secret";

export interface CallbackChild {
  agentId: string;
  sessionId: string;
  name: string;
  reason: CallbackReason;
  answer?: AnswerKind;
  git: string;
}

const ANSWERS: Record<AnswerKind, string> = {
  permission: "a permission prompt",
  question: "a question",
  secret: "a secret",
  plan: "plan approval",
};

function why(child: CallbackChild): string {
  switch (child.reason) {
    case "idle":
      return "is idle (its turn ended)";
    case "needs_answer":
      return `needs an answer: ${ANSWERS[child.answer ?? "permission"]}`;
    case "error":
      return "stopped on an error";
    case "stopped":
      return "stopped (its process exited)";
  }
}

export function callbackNoteText(children: readonly CallbackChild[]): string {
  const head =
    children.length === 1
      ? "An agent you started stopped."
      : `${children.length} agents you started stopped.`;
  const lines = children.map((c) => {
    const name = c.name.replace(/[[\]]/g, "");

    return `- [${name}](${argusLink.agent(c.sessionId, c.agentId)}) (\`${c.agentId}\`) ${why(c)}. Git: ${c.git}.`;
  });

  return [
    head,
    ...lines,
    "Read what they did with `get_agent_result` or `read_agent_transcript`; answer or redirect them with `send_agent_message`.",
  ].join("\n");
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** One line on the child's branch: commits ahead of and behind its base, and uncommitted changes. */
export async function gitStateLine(sessionId: string): Promise<string> {
  const ws = appState.sessions.get(sessionId);
  if (!ws?.path) {
    return "git state unknown";
  }
  try {
    const status = await git(ws.path, ["status", "--porcelain=v1"]);
    const dirty = status.split("\n").filter(Boolean).length;
    const changes =
      dirty === 0
        ? "no uncommitted changes"
        : plural(dirty, "uncommitted change");
    const base = ws.base_branch;
    if (!base) {
      return `on ${ws.branch}, ${changes}`;
    }
    const counts = await git(ws.path, [
      "rev-list",
      "--left-right",
      "--count",
      `${base}...HEAD`,
    ]);
    const [behind = 0, ahead = 0] = counts
      .trim()
      .split(/\s+/)
      .map((n) => Number.parseInt(n, 10) || 0);

    return `${plural(ahead, "commit")} ahead of ${base}, ${behind} behind, ${changes}`;
  } catch {
    return "git state unknown";
  }
}
