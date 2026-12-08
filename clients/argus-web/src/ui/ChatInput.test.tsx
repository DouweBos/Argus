// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgentsStore } from "../stores/agents";
import { useConnectionStore } from "../stores/connection";
import { useTranscriptsStore } from "../stores/transcripts";
import { ChatInput } from "./ChatInput";

afterEach(cleanup);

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
