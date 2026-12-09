import {
  initialWorkspace,
  type StartContext,
  type StartWorkspace,
} from "@argus/client-core";
import type { RemoteSession } from "../../lib/protocol";

/** A project's home opens where the project's (or the app's) setting says. */
export function defaultWorkspace(
  session: Pick<RemoteSession, "kind" | "new_agent_workspace">,
  context: StartContext,
): StartWorkspace {
  return initialWorkspace(
    context,
    session.kind === "project_root"
      ? (session.new_agent_workspace ?? "current")
      : "current",
  );
}

/** A changed default moves the pill, unless the user already picked a workspace. */
export function followDefault(
  workspace: StartWorkspace,
  pickedByHand: boolean,
  nextDefault: StartWorkspace,
): StartWorkspace {
  return pickedByHand ? workspace : nextDefault;
}
