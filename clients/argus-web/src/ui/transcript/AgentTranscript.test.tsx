// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RemoteMessage } from "../../lib/protocol";
import { useAgentsStore } from "../../stores/agents";
import { useTranscriptsStore } from "../../stores/transcripts";
import { AgentTranscript } from "./AgentTranscript";

afterEach(cleanup);

const messages: RemoteMessage[] = [
  { id: "u1", role: "user", text_blocks: ["Make Roll orange"], tool_calls: [], timestamp: 1000 },
  {
    id: "a1",
    role: "assistant",
    text_blocks: [],
    tool_calls: [
      { id: "c1", name: "Edit", input: { file_path: "app/index.tsx" }, result_blocks: [], status: "done" },
      {
        id: "c2",
        name: "Bash",
        input: { command: "conductor tap-on --device emulator-5554 Roll" },
        result_blocks: [],
        status: "done",
      },
    ],
    timestamp: 2000,
  },
  { id: "a2", role: "assistant", text_blocks: ["Roll is orange now."], tool_calls: [], timestamp: 3000 },
];

beforeEach(() => {
  // Jsdom has no layout; the scroll hook only needs the calls to exist.
  Element.prototype.scrollIntoView = () => {};
  useTranscriptsStore.setState({ messagesByAgent: { a1: messages } });
  useAgentsStore.setState({ statusByAgent: { a1: { status: "idle" } as never } });
});

describe("AgentTranscript", () => {
  it("folds a turn's work into how long it took by default", () => {
    render(<AgentTranscript agentId="a1" messageMenu={false} />);
    expect(screen.getByText(/^Worked for/)).toBeTruthy();
    expect(screen.queryByText("Updated your app · Tried it on Android")).toBeNull();
  });

  it("says what happened in plain words when simple", () => {
    render(<AgentTranscript agentId="a1" messageMenu={false} simple />);
    expect(screen.getByText("Updated your app · Tried it on Android")).toBeTruthy();
    expect(screen.getByText("Roll is orange now.")).toBeTruthy();
    expect(screen.queryByText(/Worked for/)).toBeNull();
    expect(screen.queryByText(/conductor/)).toBeNull();
  });
});
