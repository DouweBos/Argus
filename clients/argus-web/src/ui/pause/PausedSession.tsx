/**
 * What a paused session shows in place of anything that needs its folder:
 * why the folder is gone, and Resume.
 */

import type { ReactNode } from "react";
import {
  canResumeSession,
  isSessionPaused,
  PAUSED_EXPLANATION,
  pauseLabel,
} from "@argus/client-core";
import { Banner, Button, EmptyState, Icons, Spinner } from "@argus/peacock";
import type { RemoteSession } from "../../lib/protocol";
import { useConnectionStore } from "../../stores/connection";
import { useSession } from "../shell/SessionHeader";
import { usePauseActions } from "./usePauseActions";

export function PausedSessionPanel({ session }: { session: RemoteSession }) {
  const hasControl = useConnectionStore((s) => s.hasControl());
  const { asking, overlay, resume } = usePauseActions(session);
  const resuming = asking || session.pause_transition === "resuming";

  return (
    <>
      {session.pause_error && (
        <Banner tone="error">{session.pause_error}</Banner>
      )}
      <EmptyState
        action={
          hasControl && (
            <Button
              disabled={resuming || !canResumeSession(session)}
              leading={
                resuming ? <Spinner size="sm" /> : <Icons.PlayIcon size={11} />
              }
              variant="primary"
              onClick={resume}
            >
              {resuming ? "Resuming…" : "Resume"}
            </Button>
          )
        }
        body={`${PAUSED_EXPLANATION} Resume checks its branch out again and runs the project's setup.`}
        icon={<Icons.PauseIcon size={22} />}
        title={pauseLabel(session) ?? "Paused"}
      />
      {overlay}
    </>
  );
}

/** A screen that reads the session's folder, unless it's paused. */
export function PausedGate({
  children,
  sessionId,
}: {
  children: ReactNode;
  sessionId: string;
}) {
  const session = useSession(sessionId);
  if (session && isSessionPaused(session)) {
    return <PausedSessionPanel session={session} />;
  }

  return children;
}
