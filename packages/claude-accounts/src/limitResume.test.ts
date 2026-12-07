import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { configureClaudeAccounts } from "./config";
import { fakeAgentHost } from "./fakeAgentHost";
import {
  cancelLimitResume,
  dismissLimitResume,
  endLimitStall,
  forgetLimitResume,
  isLimitStalled,
  limitResumeAt,
  noteLimitHit,
  noteRateLimitLine,
  onTurnResult,
} from "./limitResume";
import { continueNoteText } from "./notes";

const emitted: [string, unknown][] = [];
const project = { enabled: true };
const host = fakeAgentHost();

const rejected = (resetsAtSec: number) =>
  JSON.stringify({
    type: "rate_limit_event",
    rate_limit_info: { status: "rejected", resetsAt: resetsAtSec },
  });

function addAgent(status = "idle"): void {
  host.add({ agentId: "a1", status });
}

function hitLimit(resetsInMs: number): void {
  noteRateLimitLine(
    "a1",
    rejected(Math.floor((Date.now() + resetsInMs) / 1000)),
  );
  noteLimitHit("a1");
}

describe("auto-continue after a plan limit", () => {
  beforeAll(() => {
    configureClaudeAccounts({
      emit: (channel, payload) => {
        emitted.push([channel, payload]);
      },
      agents: {
        ...host,
        limitPolicy: () => ({
          autoContinue: project.enabled,
          autoSwitchAccount: false,
        }),
      },
    });
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-03T12:00:00Z"));
    project.enabled = true;
    emitted.length = 0;
    addAgent();
  });

  afterEach(() => {
    forgetLimitResume("a1");
    host.agentMap.clear();
    vi.useRealTimers();
  });

  it("sends continue once the reported reset has passed", () => {
    const send = vi.fn();
    hitLimit(30 * 60_000);
    onTurnResult("a1", send);

    vi.advanceTimersByTime(30 * 60_000);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(send).toHaveBeenCalledWith("continue");
    expect(emitted).toContainEqual([
      "agent:remote-message:a1",
      { message: "continue", author: "Argus" },
    ]);
  });

  it("announces the pending continue and clears it on cancel", () => {
    hitLimit(30 * 60_000);
    onTurnResult("a1", vi.fn());
    const due = limitResumeAt("a1");
    expect(due).toBe(Date.now() + 31 * 60_000);

    expect(emitted).toContainEqual([
      "agent:note:a1",
      { text: continueNoteText(due!), kind: "limit" },
    ]);

    cancelLimitResume("a1");
    expect(limitResumeAt("a1")).toBeNull();
    expect(
      emitted.filter(([c]) => c === "agent:limit-resume:a1").map(([, p]) => p),
    ).toEqual([due, null]);
  });

  it("stays dismissed through refused sends until a turn gets through", () => {
    const send = vi.fn();
    hitLimit(60_000);
    onTurnResult("a1", send);
    dismissLimitResume("a1");
    expect(limitResumeAt("a1")).toBeNull();

    // A message sent while still limited is refused again.
    hitLimit(60_000);
    onTurnResult("a1", send);
    expect(limitResumeAt("a1")).toBeNull();

    // One that gets through re-enables it for the next stall.
    onTurnResult("a1", send);
    hitLimit(60_000);
    onTurnResult("a1", send);
    expect(limitResumeAt("a1")).not.toBeNull();
    vi.advanceTimersByTime(3 * 60_000);
    expect(send).toHaveBeenCalledOnce();
  });

  it("does nothing when the project hasn't opted in", () => {
    project.enabled = false;
    const send = vi.fn();
    hitLimit(60_000);
    onTurnResult("a1", send);
    vi.advanceTimersByTime(60 * 60_000);
    expect(send).not.toHaveBeenCalled();
  });

  it("ignores turns that didn't hit the limit", () => {
    const send = vi.fn();
    onTurnResult("a1", send);
    vi.advanceTimersByTime(2 * 60 * 60_000);
    expect(send).not.toHaveBeenCalled();
  });

  it("is cancelled by any other send", () => {
    const send = vi.fn();
    hitLimit(60_000);
    onTurnResult("a1", send);
    cancelLimitResume("a1");
    vi.advanceTimersByTime(60 * 60_000);
    expect(send).not.toHaveBeenCalled();
  });

  it("skips the continue when the agent is already busy", () => {
    const send = vi.fn();
    hitLimit(60_000);
    onTurnResult("a1", send);
    addAgent("running");
    vi.advanceTimersByTime(5 * 60_000);
    expect(send).not.toHaveBeenCalled();
  });

  it("falls back to an hour when no reset time was reported", () => {
    const send = vi.fn();
    noteLimitHit("a1");
    onTurnResult("a1", send);
    vi.advanceTimersByTime(59 * 60_000);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(send).toHaveBeenCalledOnce();
  });

  it("gives up after repeated continues that hit the limit again", () => {
    const send = vi.fn();
    for (let i = 0; i < 6; i++) {
      hitLimit(60_000);
      onTurnResult("a1", send);
      vi.advanceTimersByTime(3 * 60_000);
    }
    expect(send).toHaveBeenCalledTimes(5);
  });

  it("marks the agent stalled until a turn gets through", () => {
    project.enabled = false;
    const stalls = () =>
      emitted.filter(([c]) => c === "agent:limit-stall:a1").map(([, p]) => p);

    noteLimitHit("a1");
    expect(onTurnResult("a1", vi.fn())).toBe(true);
    expect(isLimitStalled("a1")).toBe(true);
    // A second refused turn is the same stall.
    noteLimitHit("a1");
    expect(onTurnResult("a1", vi.fn())).toBe(false);
    onTurnResult("a1", vi.fn());
    expect(isLimitStalled("a1")).toBe(false);
    expect(stalls()).toEqual([true, false]);
  });

  it("ends the stall once the reported reset passes", () => {
    project.enabled = false;
    hitLimit(30 * 60_000);
    onTurnResult("a1", vi.fn());

    vi.advanceTimersByTime(30 * 60_000 - 1_000);
    expect(isLimitStalled("a1")).toBe(true);
    vi.advanceTimersByTime(1_000);
    expect(isLimitStalled("a1")).toBe(false);
    expect(emitted).toContainEqual(["agent:limit-stall:a1", false]);
  });

  it("ends the stall when told the plan has room again", () => {
    noteLimitHit("a1");
    onTurnResult("a1", vi.fn());
    endLimitStall("a1");
    expect(isLimitStalled("a1")).toBe(false);
  });

  it("ends the stall when the agent is forgotten", () => {
    noteLimitHit("a1");
    onTurnResult("a1", vi.fn());
    forgetLimitResume("a1");
    expect(isLimitStalled("a1")).toBe(false);
    expect(emitted).toContainEqual(["agent:limit-stall:a1", false]);
  });
});

describe("continueNoteText", () => {
  it("names the weekday when the continue isn't today", () => {
    const now = new Date(2026, 9, 3, 12, 0).getTime();
    const today = new Date(2026, 9, 3, 14, 0);
    expect(continueNoteText(today.getTime(), now)).toBe(
      `Continuing at ${today.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
    );
    expect(continueNoteText(new Date(2026, 9, 4, 9, 0).getTime(), now)).toMatch(
      /^Continuing Sunday at /,
    );
  });
});
