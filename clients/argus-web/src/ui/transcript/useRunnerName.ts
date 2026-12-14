import { useEffect } from "react";
import { useConnectionStore } from "../../stores/connection";
import { useStartStore } from "../../stores/start";

/** What a transcript's header calls a coding agent: its runner's name ("Claude Code", "Codex"). */
export function useRunnerName(runnerId: string | null | undefined): string {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const loadRunners = useStartStore((s) => s.loadRunners);
  // An agent with no runner id runs on the default one.
  const name = useStartStore(
    (s) => s.runners.find((r) => r.id === (runnerId ?? "claude-code"))?.display_name,
  );
  useEffect(() => {
    if (ready && name === undefined) {
      loadRunners().catch(() => {});
    }
  }, [ready, name, loadRunners]);

  return name ?? "Agent";
}
