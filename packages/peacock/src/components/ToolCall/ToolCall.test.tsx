// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ToolCall } from "./ToolCall";
import { ASK_TEAMMATE_TOOL } from "./helpers";

const asked = {
  id: "ask-1",
  name: ASK_TEAMMATE_TOOL,
  input: { handle: "reviewer", message: "Does the retry need a cap?" },
  result:
    "Cap it at five.\n\n[Conversation with @reviewer](argus://teammates/t1/threads/th1)",
};

describe("an Asked @handle card", () => {
  it("opens to the answer and a link to the teammate's conversation", () => {
    const onOpenConversation = vi.fn();
    render(
      <ToolCall
        resolveImageSrc={() => undefined}
        toolCall={asked}
        onOpenConversation={onOpenConversation}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Asked @reviewer/ }));

    expect(screen.getByText("Cap it at five.")).toBeTruthy();
    expect(screen.queryByText(/argus:\/\//)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Conversation" }));
    expect(onOpenConversation).toHaveBeenCalledWith(
      "/teammates/t1/threads/th1",
    );
  });

  it("still reads Asking while it waits on a permission prompt", () => {
    render(
      <ToolCall
        resolveImageSrc={() => undefined}
        toolCall={{ ...asked, result: undefined, pendingPermission: true }}
      />,
    );

    expect(screen.getByText("Asking @reviewer…")).toBeTruthy();
  });
});
