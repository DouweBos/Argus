import { describe, expect, it } from "vitest";
import {
  agentStopNotice,
  CANNOT_RESUME_DETAIL,
  DISK_FULL_CANNOT_RESUME_DETAIL,
} from "./agentStop";

describe("agentStopNotice", () => {
  it("is null while the agent is alive", () => {
    for (const status of ["running", "idle", "requires_action"] as const) {
      expect(agentStopNotice({ status, runner_session_id: "r" })).toBeNull();
    }
  });

  it("explains a known reason and offers resume", () => {
    expect(
      agentStopNotice({
        status: "error",
        stop_reason: "disk_full",
        runner_session_id: "r",
      }),
    ).toEqual({
      reason: "disk_full",
      title: "The disk is full",
      detail:
        "The agent stopped because this computer ran out of disk space. Free up some space, then resume.",
      canResume: true,
    });
  });

  it("still says to free up space when a full disk can't be resumed", () => {
    expect(
      agentStopNotice({ status: "error", stop_reason: "disk_full" }),
    ).toMatchObject({
      detail: DISK_FULL_CANNOT_RESUME_DETAIL,
      canResume: false,
    });
  });

  it("falls back on the status when the host gave no reason", () => {
    expect(
      agentStopNotice({ status: "error", runner_session_id: "r" }),
    ).toMatchObject({ title: "The agent stopped with an error", detail: null });
    expect(
      agentStopNotice({ status: "stopped", runner_session_id: "r" }),
    ).toMatchObject({ title: "The agent stopped", detail: null, reason: null });
  });

  it("can't resume before the conversation started", () => {
    expect(
      agentStopNotice({ status: "error", stop_reason: "crashed" }),
    ).toEqual({
      reason: "crashed",
      title: "The agent crashed",
      detail: CANNOT_RESUME_DETAIL,
      canResume: false,
    });
  });
});
