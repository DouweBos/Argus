/**
 * Inline activity row shown at the foot of the transcript while the agent is
 * working or blocked — mirrors the desktop's "Crystallizing…" status bubble
 * (pulsing dot + whimsical verb + animated dots), with the thinking it is
 * still writing streamed underneath.
 */

import { useEffect, useLayoutEffect, useState } from "react";
import { ActivityRow } from "@argus/peacock";
import { deriveActivity, randomSpinnerVerb } from "../lib/activity";
import { useAgentsStore } from "../stores/agents";
import { useDraftsStore } from "../stores/drafts";
import { usePromptsStore } from "../stores/prompts";
import { useTranscriptsStore } from "../stores/transcripts";

export function WorkingIndicator({
  agentId,
  onGrow,
}: {
  agentId: string;
  /** The row changed height; keeps the transcript pinned to the bottom. */
  onGrow?: () => void;
}) {
  const status = useAgentsStore((s) => s.statusByAgent[agentId]?.status);
  const pendingTool = useTranscriptsStore((s) => s.pendingToolByAgent[agentId] ?? null);
  const messages = useTranscriptsStore((s) => s.messagesByAgent[agentId]);
  const prompts = usePromptsStore((s) => s.prompts);
  const thinking = useDraftsStore((s) => {
    const draft = s.draftByAgent[agentId];

    return draft?.kind === "thinking" ? draft.text : undefined;
  });
  useLayoutEffect(() => onGrow?.(), [thinking, onGrow]);

  // A pending prompt this client can answer, or a tool call still awaiting one.
  const hasPendingPermission =
    Object.keys(prompts).some((k) => k.startsWith(`${agentId}:`)) ||
    (messages ?? []).some((m) =>
      m.tool_calls.some((tc) => tc.pending_permission || tc.status === "pending"),
    );

  // Input of the currently-running tool, for a richer verb ("Editing main.ts").
  const pendingToolInput =
    (messages ?? [])
      .flatMap((m) => m.tool_calls)
      .find((tc) => tc.status === "running" && tc.name === pendingTool)?.input ??
    null;

  const activity = deriveActivity(
    status,
    pendingTool,
    pendingToolInput,
    hasPendingPermission,
  );
  const isThinking = activity.description === "Thinking";

  // Hold one verb stable per thinking episode so it doesn't flicker per render.
  const [verb, setVerb] = useState(randomSpinnerVerb);
  const [wasThinking, setWasThinking] = useState(false);
  useEffect(() => {
    if (isThinking && !wasThinking) {
      setVerb(randomSpinnerVerb());
      setWasThinking(true);
    } else if (!isThinking && wasThinking) {
      setWasThinking(false);
    }
  }, [isThinking, wasThinking]);

  if (activity.state === "idle" || activity.state === "stopped") {
    return null;
  }

  return (
    <ActivityRow
      label={isThinking ? verb : activity.description}
      state={activity.state}
      thinking={activity.state === "working" ? thinking : undefined}
    />
  );
}
