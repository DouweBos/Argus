/**
 * Wire tool calls and messages in the shapes Peacock draws. Pure, so the
 * live chat and a saved one read the same.
 */

import type { ChatImageRef } from "@argus/client-core";
import type { ToolCallData, ToolResultBlockData } from "@argus/peacock";
import type { RemoteMessage, RemoteToolCall } from "../../lib/protocol";

export type ImageBlock = Extract<ToolResultBlockData, { type: "image" }>;

export function toToolCallData(tc: RemoteToolCall): ToolCallData {
  const pending = tc.status === "pending" || !!tc.pending_permission;
  const running = tc.status === "running";
  const result: ToolCallData["result"] =
    pending || running
      ? undefined
      : tc.result_blocks.map(
          (b): ToolResultBlockData =>
            b.type === "image"
              ? {
                  type: "image",
                  mediaType: b.media_type,
                  imageId: b.image_id,
                  sha256: b.sha256,
                  bytes: b.bytes,
                  width: b.width,
                  height: b.height,
                }
              : { type: "text", text: b.text },
        );

  return {
    id: tc.id,
    name: tc.name,
    input: tc.input,
    isError: tc.is_error ?? tc.status === "error",
    pendingPermission: pending,
    result,
    children: tc.children?.map((c) =>
      c.kind === "text"
        ? { kind: "text" as const, text: c.text }
        : { kind: "tool_use" as const, toolCall: toToolCallData(c.tool_call) },
    ),
  };
}

/** A Peacock image block back as the ref the image cache fetches by. */
export function blockImageRef(block: ImageBlock): ChatImageRef {
  return {
    image_id: block.imageId ?? "",
    media_type: block.mediaType,
    sha256: block.sha256,
    bytes: block.bytes,
    width: block.width,
    height: block.height,
  };
}

/** An MCP push's label, "parent → tool" when another agent sent it. */
export function mcpLabel(msg: RemoteMessage): { label: string } | undefined {
  if (msg.role !== "system" || msg.source?.kind !== "mcp") {
    return undefined;
  }

  if (msg.source.tool === "parent_callback") {
    return { label: "Argus · Child agents" };
  }

  return {
    label: msg.source.parent_label?.trim()
      ? `${msg.source.parent_label} → ${msg.source.tool}`
      : `MCP · ${msg.source.tool}`,
  };
}
