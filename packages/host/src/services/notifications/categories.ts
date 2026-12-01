/** The kinds of agent alert a device can choose between. */

import type { NotificationPrefs } from "@argus/remote-protocol";
import { capture } from "../telemetry/telemetry";

export type NotificationCategory = "finished" | "needs_you" | "teammate";

/** The part of `RemoteNotificationPayload` that decides its category, spelled out to keep this module a leaf. */
export interface CategorizedNotification {
  kind: "failed" | "finished" | "permission" | "push" | "usage";
  teammate_id?: string | null;
}

/** A teammate's message is "teammate"; a finished turn "finished"; prompts, failures, nudges and usage warnings wait on you. */
export function notificationCategory(
  n: CategorizedNotification,
): NotificationCategory {
  if (n.teammate_id) {
    return "teammate";
  }

  return n.kind === "finished" ? "finished" : "needs_you";
}

/** Whether `prefs` (absent: everything; a category absent: on) let `n` through. */
export function wantsNotification(
  prefs: NotificationPrefs | undefined,
  n: CategorizedNotification,
): boolean {
  return prefs?.[notificationCategory(n)] ?? true;
}

/** This computer's own banner choice, from app settings; all default on. */
export function desktopNotificationPrefs(settings: {
  notify_needs_you?: boolean;
  notify_finished?: boolean;
  notify_teammate_messages?: boolean;
}): NotificationPrefs {
  return {
    needs_you: settings.notify_needs_you !== false,
    finished: settings.notify_finished !== false,
    teammate: settings.notify_teammate_messages !== false,
  };
}

/** One event per category that flipped; `before` absent, or a category absent, counts as on. */
export function captureCategoryChanges(
  surface: "desktop" | "device",
  before: NotificationPrefs | undefined,
  after: NotificationPrefs,
): void {
  for (const category of ["needs_you", "finished", "teammate"] as const) {
    const was = before?.[category] ?? true;
    const now = after[category] ?? true;
    if (was !== now) {
      capture("notification_category_changed", {
        category,
        on: now,
        surface,
      });
    }
  }
}
