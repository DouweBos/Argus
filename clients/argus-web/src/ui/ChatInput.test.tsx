// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { Transport } from "@argus/remote-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgentsStore } from "../stores/agents";
import {
  receiveComposerDraft,
  resetComposerDrafts,
} from "../stores/composerDrafts";
import { useConnectionStore } from "../stores/connection";
import { useTranscriptsStore } from "../stores/transcripts";
import { ChatInput } from "./ChatInput";

afterEach(() => {
  cleanup();
  resetComposerDrafts();
  localStorage.clear();
  useConnectionStore.setState({ identity: null, transport: null });
});

beforeEach(() => {
  useAgentsStore.setState({
    loadCapabilities: async () => {},
    loadAgentStatus: async () => {},
    statusByAgent: { a1: { status: "idle", model: "opus" } as never },
  });
});

describe("ChatInput", () => {
  it("offers the model and permission pickers by default", () => {
    render(<ChatInput agentId="a1" />);
    expect(screen.getByTitle("Switch model")).toBeTruthy();
    expect(screen.getByTitle("Link other projects")).toBeTruthy();
  });

  it("keeps only text, images and send when simple", () => {
    render(<ChatInput agentId="a1" simple placeholder="Describe a change" />);
    expect(screen.queryByTitle("Switch model")).toBeNull();
    expect(screen.queryByTitle("Link other projects")).toBeNull();
    expect(screen.getByPlaceholderText("Describe a change")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Attach image" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send message" })).toBeTruthy();
  });

  describe("a stopped agent", () => {
    function stopped(extra: object) {
      useConnectionStore.setState({ capabilities: ["monitor", "control"] });
      useAgentsStore.setState({
        statusByAgent: {
          a1: { status: "error", stop_reason: "crashed", ...extra } as never,
        },
      });
    }

    it("resumes before sending, and keeps the text when it can't", async () => {
      stopped({ runner_session_id: "r1" });
      const resumeAgent = vi
        .fn()
        .mockRejectedValueOnce("The disk is still full.")
        .mockResolvedValueOnce(undefined);
      const sendMessage = vi.fn(async () => {});
      useAgentsStore.setState({ resumeAgent });
      useTranscriptsStore.setState({ sendMessage });
      render(<ChatInput agentId="a1" />);
      expect(screen.getByText("The agent crashed")).toBeTruthy();
      const input = screen.getByPlaceholderText(
        "Message to resume the agent",
      ) as HTMLTextAreaElement;
      input.value = "keep going";
      fireEvent.input(input);

      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
      await screen.findByText("The disk is still full.");
      expect(resumeAgent).toHaveBeenCalledWith("a1", "send");
      expect(sendMessage).not.toHaveBeenCalled();
      expect(input.value).toBe("keep going");

      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
      await waitFor(() => expect(sendMessage).toHaveBeenCalled());
      expect(input.value).toBe("");
    });

    it("offers a new agent when it can't resume", () => {
      stopped({});
      render(<ChatInput agentId="a1" />);
      expect(
        (screen.getByPlaceholderText("Agent is not running") as HTMLTextAreaElement)
          .disabled,
      ).toBe(true);
      expect(screen.getByRole("button", { name: "Start New Agent" })).toBeTruthy();
    });
  });
});

describe("the shared draft", () => {
  /** A paired host holding `text` as the agent's draft; records what it's asked. */
  function pairedHost(text: string) {
    const methods: string[] = [];
    const draft = (t: string, rev: number) => ({
      draft: {
        agent_id: "a1",
        text: t,
        text_rev: rev,
        updated_at: 1,
        images: [],
        picked_elements: [],
      },
    });
    const transport = {
      request: vi.fn(async (method: string, params: { text?: string }) => {
        if (!method.startsWith("agents.draft_")) {
          throw new Error(`unknown method ${method}`);
        }
        methods.push(method);

        return method === "agents.draft_set_text"
          ? draft(params.text ?? "", 2)
          : draft(text, 1);
      }),
      disconnect: vi.fn(),
    };
    useConnectionStore.setState({
      transport: transport as unknown as Transport,
      connection: "ready",
      identity: { deviceId: "d" } as never,
      capabilities: ["monitor", "control"],
    });

    return methods;
  }

  const remoteText = (text: string, rev: number) =>
    act(() =>
      receiveComposerDraft({
        agent_id: "a1",
        kind: "text",
        origin: "mac-1",
        updated_at: 2,
        text,
        text_rev: rev,
      }),
    );

  it("opens on the draft another device saved", async () => {
    pairedHost("written on the mac");
    render(<ChatInput agentId="a1" />);
    const input = screen.getByLabelText("Message the agent") as HTMLTextAreaElement;
    await waitFor(() => expect(input.value).toBe("written on the mac"));
  });

  it("applies another device's text in place, keeping the caret", async () => {
    pairedHost("hello world");
    render(<ChatInput agentId="a1" />);
    const input = screen.getByLabelText("Message the agent") as HTMLTextAreaElement;
    await waitFor(() => expect(input.value).toBe("hello world"));
    input.focus();
    input.setSelectionRange(5, 5);
    remoteText("hello there, world", 5);
    expect(input.value).toBe("hello there, world");
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([5, 5]);
    remoteText("hey", 6);
    expect([input.selectionStart, input.selectionEnd]).toEqual([3, 3]);
  });

  it("never focuses the composer for another device's text", async () => {
    pairedHost("");
    render(<ChatInput agentId="a1" />);
    const input = screen.getByLabelText("Message the agent") as HTMLTextAreaElement;
    const send = screen.getByRole("button", { name: "Send message" });
    await waitFor(() => expect(document.activeElement).toBe(input));
    send.focus();
    remoteText("from the phone", 3);
    expect(input.value).toBe("from the phone");
    expect(document.activeElement).toBe(send);
  });

  it("clears on send and leaves clearing the shared copy to the host", async () => {
    const methods = pairedHost("");
    const sendMessage = vi.fn(async () => {});
    useTranscriptsStore.setState({ sendMessage });
    render(<ChatInput agentId="a1" />);
    const input = screen.getByLabelText("Message the agent") as HTMLTextAreaElement;
    await waitFor(() => expect(methods).toEqual(["agents.draft_get"]));
    input.value = "ship it";
    fireEvent.input(input);
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(sendMessage).toHaveBeenCalled());
    expect(input.value).toBe("");
    await new Promise((r) => setTimeout(r, 400));
    expect(methods).toEqual(["agents.draft_get"]);
  });
});
