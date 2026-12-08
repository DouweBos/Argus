/**
 * Pause and Resume for one session, and the dialog that says why either
 * couldn't happen: every pause refusal, or the host's reason a resume failed.
 */

import { type ReactNode, useState } from "react";
import { describeError, sessionTitle } from "@argus/client-core";
import { Button, Dialog, DialogBody, DialogFooter } from "@argus/peacock";
import type { RemoteSession } from "../../lib/protocol";
import { useProjectsStore } from "../../stores/projects";
import styles from "./PauseDialogs.module.css";

interface Failure {
  action: "pause" | "resume";
  messages: string[];
}

export interface PauseActions {
  pause: () => void;
  resume: () => void;
  /** Asked and not yet answered; the host's `pause_transition` takes over after. */
  asking: boolean;
  overlay: ReactNode;
}

export function usePauseActions(session: RemoteSession): PauseActions {
  const pauseSession = useProjectsStore((s) => s.pauseSession);
  const resumeSession = useProjectsStore((s) => s.resumeSession);
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const run = (action: Failure["action"], call: () => Promise<string[]>) => {
    setAsking(true);
    call()
      .then((messages) => {
        if (messages.length > 0) {
          setFailure({ action, messages });
        }
      })
      .catch((err: unknown) =>
        setFailure({ action, messages: [describeError(err)] }),
      )
      .finally(() => setAsking(false));
  };

  return {
    asking,
    pause: () =>
      run("pause", async () => {
        const result = await pauseSession(session);
        if (result.accepted) {
          return [];
        }

        return result.refusals.length > 0
          ? result.refusals.map((r) => r.message)
          : ["The computer didn't say why."];
      }),
    resume: () =>
      run("resume", async () => {
        await resumeSession(session);

        return [];
      }),
    overlay: failure && (
      <FailureDialog
        failure={failure}
        name={sessionTitle(session)}
        onClose={() => setFailure(null)}
      />
    ),
  };
}

function FailureDialog({
  failure,
  name,
  onClose,
}: {
  failure: Failure;
  name: string;
  onClose: () => void;
}) {
  const pausing = failure.action === "pause";

  return (
    <Dialog
      title={`Can't ${failure.action} “${name}”`}
      titleId="aw-pause-failure"
      onClose={onClose}
    >
      <DialogBody>
        {pausing && (
          <p className={styles.lead}>
            Its folder is only removed once everything in it is on the remote.
          </p>
        )}
        {failure.messages.length === 1 && !pausing ? (
          <p className={styles.message}>{failure.messages[0]}</p>
        ) : (
          <ul className={styles.reasons}>
            {failure.messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="primary" onClick={onClose}>
          OK
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
