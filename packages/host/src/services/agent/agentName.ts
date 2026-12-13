import { appState } from "../../state";
import { conversationOf } from "./conversation/folded";

/** What people call a session: the name they gave it, else its branch. */
export function sessionName(
  session: { display_name?: string | null; branch: string } | undefined,
): string | null {
  return session ? session.display_name || session.branch : null;
}

/** What people call an agent: its chat's title, else its session's name. */
export function agentName(agentId: string, sessionId: string): string {
  return (
    conversationOf(agentId).title?.trim() ||
    sessionName(appState.sessions.get(sessionId)) ||
    "Agent"
  );
}
