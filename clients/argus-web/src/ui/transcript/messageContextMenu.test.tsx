// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RemoteMessage } from "../../lib/protocol";
import { type MessageMenu, TranscriptMessage } from "./TranscriptMessage";

const msg = (role: "assistant" | "user", text: string[]): RemoteMessage => ({
  id: `${role}-1`,
  role,
  text_blocks: text,
  tool_calls: [],
  timestamp: Date.now(),
});

const menu = (canChange: boolean, canReply: boolean): MessageMenu => ({
  canChange,
  canReply,
  onCopy: vi.fn(),
  onReply: vi.fn(),
  onEdit: vi.fn(),
  onFork: vi.fn(),
});

const show = (message: RemoteMessage, wiring: MessageMenu | undefined) =>
  render(
    <TranscriptMessage
      agentId="a1"
      msg={message}
      imageScope={{ agentId: "a1" }}
      live
      menu={wiring}
    />,
  );

const rightClick = (text: string) =>
  fireEvent.contextMenu(screen.getByText(text));

const menuLabels = () =>
  [...document.querySelectorAll('[data-context-menu="true"] button')].map(
    (b) => b.textContent,
  );

afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
});

describe("message context menu", () => {
  it("offers reply, copy, edit and fork on your message in a live chat", () => {
    show(msg("user", ["Validate on blur"]), menu(true, true));
    rightClick("Validate on blur");
    expect(menuLabels()).toEqual([
      "Reply",
      "Copy Message",
      "Edit Message",
      "Fork from Here",
    ]);
  });

  it("leaves edit off the agent's message", () => {
    show(msg("assistant", ["Done"]), menu(true, true));
    rightClick("Done");
    expect(menuLabels()).toEqual(["Reply", "Copy Message", "Fork from Here"]);
  });

  it("only copies in a saved chat", () => {
    show(msg("assistant", ["Saved"]), menu(false, false));
    rightClick("Saved");
    expect(menuLabels()).toEqual(["Copy Message"]);
  });

  it("shows no hover buttons on the message", () => {
    show(msg("user", ["Hover me"]), menu(true, true));
    expect(screen.queryByLabelText("Copy message")).toBeNull();
    expect(screen.queryByLabelText("Fork workspace and chat from here")).toBeNull();
  });

  it("runs the action picked from the menu", () => {
    const wiring = menu(true, true);
    show(msg("user", ["Fork me"]), wiring);
    rightClick("Fork me");
    fireEvent.click(screen.getByText("Fork from Here"));
    expect(wiring.onFork).toHaveBeenCalledOnce();
  });

  it("adds copying the selected text after the message's actions", () => {
    show(msg("user", ["Select some of this"]), menu(true, true));
    const text = screen.getByText("Select some of this");
    const range = document.createRange();
    range.selectNodeContents(text);
    window.getSelection()?.addRange(range);
    rightClick("Select some of this");
    expect(menuLabels()).toEqual([
      "Reply",
      "Copy Message",
      "Edit Message",
      "Fork from Here",
      "Copy",
    ]);
  });

  it("keeps the browser's own menu without a menu to offer", () => {
    show(msg("user", ["No menu"]), undefined);
    rightClick("No menu");
    expect(menuLabels()).toEqual([]);
  });
});
