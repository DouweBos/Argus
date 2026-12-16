import type { TeammateSummary, TeammateThread } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  teammateLastActivityAt,
  teammatePreview,
  teammatePreviewSurface,
} from "./teammateRowText";

const summary = {
  teammate: { tagline: "Fixes CI" },
  duty_count: 2,
  last_run_at: null,
  has_unread_report: false,
} as unknown as TeammateSummary;

const thread = (title: string, opened: number) =>
  ({ title, last_opened_at: opened }) as TeammateThread;

describe("teammatePreview", () => {
  it("prefers work, then the latest conversation, then the tagline", () => {
    const talked = { ...summary, latest_thread: thread("Flaky login", 5) };
    expect(teammatePreview({ ...talked, working: true })).toBe("Working on a duty");
    expect(teammatePreview({ ...talked, working: true, working_duty: "Nightly sweep" })).toBe(
      "Working on Nightly sweep",
    );
    expect(teammatePreview(talked)).toBe("Flaky login");
    expect(
      teammatePreview({
        ...summary,
        latest_thread: { ...thread("Flaky login", 5), last_message: "Fixed it, retry passes" },
      }),
    ).toBe("Fixed it, retry passes");
    expect(teammatePreview({ ...summary, latest_thread: thread(" ", 5) })).toBe("Fixes CI");
    expect(
      teammatePreview({ ...summary, teammate: { ...summary.teammate, tagline: "" } }),
    ).toBe("No conversations yet");
  });
});

describe("teammateLastActivityAt", () => {
  it("is the later of a run and a conversation", () => {
    expect(teammateLastActivityAt(summary)).toBeNull();
    expect(teammateLastActivityAt({ ...summary, last_run_at: 9, latest_thread: thread("x", 5) })).toBe(9);
    expect(teammateLastActivityAt({ ...summary, last_run_at: 9, latest_thread: thread("x", 12) })).toBe(12);
    const replied = { ...thread("x", 5), last_message_at: 20 };
    expect(teammateLastActivityAt({ ...summary, last_run_at: 9, latest_thread: replied })).toBe(20);
  });
});

describe("teammatePreviewSurface", () => {
  const withThread = (patch: Partial<TeammateThread>) => ({
    ...summary,
    latest_thread: { ...thread("Deploy alert", 5), surface: "slack", ...patch } as TeammateThread,
  });

  it("is the side thread's surface the preview quotes", () => {
    expect(teammatePreviewSurface(withThread({}))).toBe("slack");
    expect(teammatePreviewSurface(withThread({ surface: "linear" }))).toBe("linear");
  });

  it("is null for the main chat, a direct chat, an untitled thread or while working", () => {
    expect(teammatePreviewSurface(withThread({ main: true }))).toBeNull();
    expect(teammatePreviewSurface(withThread({ surface: "direct" }))).toBeNull();
    expect(teammatePreviewSurface(withThread({ title: "" }))).toBeNull();
    expect(teammatePreviewSurface({ ...withThread({}), working: true })).toBeNull();
    expect(teammatePreviewSurface(summary)).toBeNull();
  });
});
