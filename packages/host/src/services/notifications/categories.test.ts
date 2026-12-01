import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const { capture } = vi.mocked(await import("../telemetry/telemetry"));
const {
  captureCategoryChanges,
  desktopNotificationPrefs,
  notificationCategory,
  wantsNotification,
} = await import("./categories");

describe("notification categories", () => {
  beforeEach(() => capture.mockClear());

  it("puts only finished turns under finished", () => {
    expect(notificationCategory({ kind: "finished" })).toBe("finished");
    expect(notificationCategory({ kind: "failed" })).toBe("needs_you");
    expect(notificationCategory({ kind: "permission" })).toBe("needs_you");
    expect(notificationCategory({ kind: "push" })).toBe("needs_you");
    expect(notificationCategory({ kind: "usage" })).toBe("needs_you");
  });

  it("puts a teammate's messages, failed or not, under teammate", () => {
    expect(notificationCategory({ kind: "finished", teammate_id: "m1" })).toBe(
      "teammate",
    );
    expect(notificationCategory({ kind: "failed", teammate_id: "m1" })).toBe(
      "teammate",
    );
  });

  it("lets everything through without a choice", () => {
    expect(wantsNotification(undefined, { kind: "finished" })).toBe(true);
    expect(
      wantsNotification(
        { needs_you: true, finished: false },
        { kind: "finished" },
      ),
    ).toBe(false);
  });

  it("sends teammate messages to an older device that never chose", () => {
    const old = { needs_you: true, finished: false };
    expect(
      wantsNotification(old, { kind: "finished", teammate_id: "m1" }),
    ).toBe(true);
    expect(
      wantsNotification(
        { ...old, teammate: false },
        { kind: "finished", teammate_id: "m1" },
      ),
    ).toBe(false);
  });

  it("defaults the desktop's banners on", () => {
    expect(desktopNotificationPrefs({})).toEqual({
      needs_you: true,
      finished: true,
      teammate: true,
    });
    expect(
      desktopNotificationPrefs({
        notify_finished: false,
        notify_teammate_messages: false,
      }),
    ).toEqual({ needs_you: true, finished: false, teammate: false });
  });

  it("captures only the categories that flipped", () => {
    captureCategoryChanges("device", undefined, {
      needs_you: true,
      finished: false,
    });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("notification_category_changed", {
      category: "finished",
      on: false,
      surface: "device",
    });
  });
});
