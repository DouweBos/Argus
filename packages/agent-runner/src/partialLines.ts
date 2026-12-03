/**
 * Claude Code's partial-message lines (`stream_event`), for runners that
 * stream their own way, so the host drafts every runner's reply the same.
 */

export type PartialKind = "text" | "thinking";

/** One block per `blockId`; a new id or kind starts the next block. */
export class PartialLines {
  private current: string | null = null;

  delta(blockId: string, kind: PartialKind, text: string): string[] {
    if (!text) {
      return [];
    }
    const out: string[] = [];
    const key = `${kind}:${blockId}`;
    if (this.current !== key) {
      this.current = key;
      out.push(
        line(blockId, {
          type: "content_block_start",
          index: 0,
          content_block:
            kind === "text"
              ? { type: "text", text: "" }
              : { type: "thinking", thinking: "" },
        }),
      );
    }
    out.push(
      line(blockId, {
        type: "content_block_delta",
        index: 0,
        delta:
          kind === "text"
            ? { type: "text_delta", text }
            : { type: "thinking_delta", thinking: text },
      }),
    );

    return out;
  }

  /** The block in flight is over; the whole message follows on its own. */
  reset(): void {
    this.current = null;
  }
}

function line(blockId: string, event: object): string {
  return JSON.stringify({
    type: "stream_event",
    event,
    parent_tool_use_id: null,
    api_message_id: blockId,
  });
}
