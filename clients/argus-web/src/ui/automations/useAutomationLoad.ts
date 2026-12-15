/** What an automation's screen loads on open, and whether it turned out to be gone. */

import type { RemoteAutomationDetail } from "@argus/remote-protocol";
import { useEffect, useRef, useState } from "react";
import { useAutomationsStore } from "../../stores/automations";
import { useClaudeAccountsStore } from "../../stores/claudeAccounts";
import { useProjectsStore } from "../../stores/projects";
import { useTeammatesStore } from "../../stores/teammates";

export function useAutomationLoad(
  ready: boolean,
  automationId: string,
  runCount: number,
  onDetail: (detail: RemoteAutomationDetail) => void,
): boolean {
  const [missing, setMissing] = useState(false);
  const hasProjects = useProjectsStore((s) => s.projects.length > 0);
  const teammatesLoaded = useTeammatesStore((s) => s.load.loaded);
  const onDetailRef = useRef(onDetail);
  onDetailRef.current = onDetail;

  useEffect(() => {
    if (!ready) {
      return;
    }
    const store = useAutomationsStore.getState();
    setMissing(false);
    store
      .loadDetail(automationId)
      .then((detail) => detail && onDetailRef.current(detail))
      .catch(() => setMissing(true));
    void store.loadMemories(automationId).catch(() => {});
    void store.loadEditorOptions();
    if (useClaudeAccountsStore.getState().accounts === null) {
      void useClaudeAccountsStore
        .getState()
        .refresh({ background: true })
        .catch(() => {});
    }
    if (!hasProjects) {
      void useProjectsStore
        .getState()
        .refreshProjects({ background: true })
        .catch(() => {});
    }
  }, [ready, automationId, hasProjects]);

  // Move to teammate lists them, and a duty shows its teammate's face.
  useEffect(() => {
    if (ready && !teammatesLoaded) {
      void useTeammatesStore
        .getState()
        .refresh({ background: true })
        .catch(() => {});
    }
  }, [ready, teammatesLoaded]);

  // The track record follows the run history.
  useEffect(() => {
    if (ready) {
      void useAutomationsStore
        .getState()
        .loadCalibration(automationId)
        .catch(() => {});
    }
  }, [ready, automationId, runCount]);

  return missing;
}
