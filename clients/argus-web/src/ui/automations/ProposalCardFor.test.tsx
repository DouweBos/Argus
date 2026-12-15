// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { RemoteProposal } from "@argus/remote-protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProposalsStore } from "../../stores/proposals";
import { ProposalCardFor } from "./ProposalCardFor";

const capture = vi.fn();
const request = vi.fn();

vi.mock("../../stores/connection", () => ({
  currentTransport: () => ({ request }),
  useConnectionStore: (select: (s: unknown) => unknown) =>
    select({ hasControl: () => true }),
}));
vi.mock("../../telemetry/telemetry", () => ({
  capture: (...args: unknown[]) => capture(...args),
}));

const COMMAND = "xcrun simctl delete unavailable";

const proposal: RemoteProposal = {
  id: "p1",
  automation_id: "a1",
  automation_name: "Janitor",
  title: "Three unused simulators hold 18.2 GB",
  summary: "None booted in 60 days.",
  rationale: "Argus does not delete simulators.",
  confidence: 0.85,
  cta: {
    kind: "copy_command",
    label: "Copy Command",
    url: null,
    branch: null,
    force: false,
    session_id: null,
    command: COMMAND,
  },
  status: "pending",
  project: null,
  source_label: null,
  source_url: null,
  session_id: null,
  agent_id: null,
  start_stage: null,
  start_error: null,
  created_at: 0,
};

const writeText = vi.fn(async (_text: string) => undefined);

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  capture.mockClear();
  request.mockClear();
  writeText.mockClear();
});

describe("a copy command proposal", () => {
  it("shows the command", () => {
    render(<ProposalCardFor proposal={proposal} />);
    expect(screen.getByText(COMMAND)).toBeTruthy();
  });

  it("copies the command and reads Copied for two seconds", () => {
    render(<ProposalCardFor proposal={proposal} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy Command" }));

    expect(writeText).toHaveBeenCalledWith(COMMAND);
    expect(capture).toHaveBeenCalledWith("web_proposal_handled", {
      action: "copy_command",
    });
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();

    act(() => vi.advanceTimersByTime(1999));
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("button", { name: "Copy Command" })).toBeTruthy();
  });

  it("leaves the proposal pending", () => {
    render(<ProposalCardFor proposal={proposal} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy Command" }));

    expect(request).not.toHaveBeenCalled();
    expect(useProposalsStore.getState().busy).toEqual([]);
    expect(screen.queryByText("This cannot be undone.")).toBeNull();
    expect(screen.getByRole("button", { name: "Mark as done" })).toBeTruthy();
  });
});
