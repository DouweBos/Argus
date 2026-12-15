// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteMessage } from "../../lib/protocol";
import { useAgentsStore } from "../../stores/agents";
import { useTranscriptsStore } from "../../stores/transcripts";
import { AgentTranscript } from "./AgentTranscript";

// Local times, so the days hold in whatever zone the suite runs in.
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime();
const msg = (
  id: string,
  role: "assistant" | "user",
  timestamp: number,
): RemoteMessage => ({ id, role, text_blocks: [id], tool_calls: [], timestamp });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(at(14, 23, 50));
  Element.prototype.scrollIntoView = () => {};
  useTranscriptsStore.setState({
    messagesByAgent: {
      a1: [
        msg("asked yesterday", "user", at(13, 9)),
        msg("answered yesterday", "assistant", at(13, 9, 1)),
        msg("asked today", "user", at(14, 10)),
        msg("first reply", "assistant", at(14, 10, 1)),
        msg("second reply", "assistant", at(14, 10, 4)),
        msg("late reply", "assistant", at(14, 10, 10)),
      ],
    },
  });
  useAgentsStore.setState({ statusByAgent: { a1: { status: "idle" } as never } });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const dividers = () => screen.getAllByRole("separator").map((d) => d.getAttribute("aria-label"));
const headerOf = (text: string) =>
  screen.getByText(text).closest("[data-message-id]")?.querySelector("time")?.parentElement;

describe("transcript time", () => {
  it("puts a day divider before the first message of each day", () => {
    render(<AgentTranscript agentId="a1" agentName="Disk Janitor" messageMenu={false} />);
    expect(dividers()).toEqual(["Yesterday", "Today"]);
  });

  it("heads each run with its time alone between you and the agent", () => {
    render(<AgentTranscript agentId="a1" agentName="Disk Janitor" messageMenu={false} />);
    expect(headerOf("asked today")?.textContent).toMatch(/^10:00/);
    expect(headerOf("first reply")?.textContent).toMatch(/^10:01/);
    expect(screen.queryAllByText("Disk Janitor")).toHaveLength(0);
    expect(screen.queryAllByText("You")).toHaveLength(0);
  });

  it("names each run's sender once a guest has written", () => {
    const messages = useTranscriptsStore.getState().messagesByAgent.a1 ?? [];
    useTranscriptsStore.setState({
      messagesByAgent: {
        a1: [...messages, { ...msg("guest note", "user", at(14, 10, 20)), author: "Sam" }],
      },
    });
    render(<AgentTranscript agentId="a1" agentName="Disk Janitor" messageMenu={false} />);
    expect(headerOf("asked today")?.textContent).toMatch(/^You/);
    expect(headerOf("first reply")?.textContent).toMatch(/^Disk Janitor/);
    // A continuation's only time is the gutter's, not inside a header.
    expect(screen.getAllByText("Disk Janitor")).toHaveLength(3);
    expect(headerOf("late reply")?.textContent).toMatch(/^Disk Janitor/);
    expect(headerOf("guest note")?.textContent).toMatch(/^Sam/);
  });

  it("turns Today into Yesterday at midnight without a reload", () => {
    render(<AgentTranscript agentId="a1" agentName="Disk Janitor" messageMenu={false} />);
    act(() => {
      vi.advanceTimersByTime(15 * 60_000);
    });
    expect(dividers()).toEqual(["Sunday, December 13", "Yesterday"]);
  });

  it("shows the pinned day label only while the user scrolls", () => {
    // Yesterday's rule is scrolled above the top, so its label is pinned there.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const top = this.getAttribute("aria-label") === "Yesterday" && this.role === "separator" ? -200 : 0;

      return { top } as DOMRect;
    });
    const { container } = render(
      <div style={{ overflowY: "auto" }}>
        <AgentTranscript agentId="a1" agentName="Disk Janitor" messageMenu={false} />
      </div>,
    );
    const scroller = container.firstElementChild as HTMLElement;
    const hidden = () =>
      screen
        .getAllByRole("separator")
        .filter((d) => d.nextElementSibling?.hasAttribute("data-pinned-hidden"))
        .map((d) => d.getAttribute("aria-label"));

    expect(hidden()).toEqual(["Yesterday"]);
    fireEvent.wheel(scroller);
    expect(hidden()).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(hidden()).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(hidden()).toEqual(["Yesterday"]);
    // Following a reply scrolls without the user: the label stays hidden.
    fireEvent.scroll(scroller);
    expect(hidden()).toEqual(["Yesterday"]);
    vi.restoreAllMocks();
  });
});
