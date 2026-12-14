/** Small pieces the pull request tabs share: markdown with pills, reactions, copying. */

import type { RemotePullRequestReaction } from "@argus/remote-protocol";
import { useEffect, useState } from "react";
import {
  isReactionContent,
  REACTION_CONTENTS,
  type ReactionContent,
  reactionEmoji,
  reactionName,
  toggledReactions,
} from "@argus/client-core";
import { Markdown, PullRequestReactions } from "@argus/peacock";
import { renderEntityLink } from "../../transcript/entityLinks";

/** `#123` and Linear ids arrive as `argus://` links; they draw as pills. */
export function renderPrMarkdown(markdown: string) {
  return <Markdown text={markdown} breaks={false} renderEmbed={renderEntityLink} />;
}

export function copyText(text: string): void {
  void navigator.clipboard?.writeText(text).catch(() => {});
}

const CHOICES = REACTION_CONTENTS.map((content) => ({
  content,
  emoji: reactionEmoji(content),
  label: reactionName(content),
}));

/** Toggling shows at once; the host's answer replaces it on the next read. */
export function PrReactions({
  reactions,
  onToggle,
}: {
  reactions: RemotePullRequestReaction[];
  onToggle?: (content: ReactionContent, reacted: boolean) => void;
}) {
  const [local, setLocal] = useState<RemotePullRequestReaction[] | null>(null);
  useEffect(() => setLocal(null), [reactions]);
  const shown = local ?? reactions;

  return (
    <PullRequestReactions
      choices={CHOICES}
      reactions={shown.map((r) => ({
        content: r.content,
        emoji: reactionEmoji(r.content),
        count: r.count,
        mine: r.viewer_has_reacted,
      }))}
      onToggle={
        onToggle
          ? (raw) => {
              if (!isReactionContent(raw)) {
                return;
              }
              const content = raw;
              const reacted = shown.some(
                (r) => r.content === content && r.viewer_has_reacted,
              );
              setLocal(toggledReactions(shown, content));
              onToggle(content, reacted);
            }
          : undefined
      }
    />
  );
}
