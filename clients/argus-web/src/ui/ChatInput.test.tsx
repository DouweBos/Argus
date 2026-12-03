// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useAgentsStore } from "../stores/agents";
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
});
