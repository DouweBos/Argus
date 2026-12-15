/**
 * A run's `trigger_reason` read for people: a short label, and the issue or
 * PR it was about when one event fired it. The reason strings stay as they
 * are, since older clients still show them verbatim.
 */

const EVENT_LABELS: Record<string, string> = {
  assigned: "Assigned",
  ci_failed: "CI failed",
  mentioned: "Mentioned",
  new_issue: "New issue",
  new_pr: "New pull request",
  review_requested: "Review requested",
};

export interface RunTriggerLabel {
  label: string;
  /** `owner/repo#12` or a Linear key, when a single event fired the run. */
  item: string | null;
}

export function runTriggerLabel(reason: string): RunTriggerLabel {
  const trimmed = reason.trim();
  const [head, ...rest] = trimmed.split(/\s+/);
  const tail = rest.join(" ");

  if (head === "manual") {
    return { label: "Run Now", item: null };
  }

  if (head === "schedule" || head === "once") {
    return { label: "Scheduled", item: null };
  }

  if (head === "catch-up") {
    return { label: "Catch-up", item: null };
  }

  if (head === "webhook") {
    return { label: "Webhook", item: null };
  }

  if (head === "slack") {
    return { label: tail ? `Slack ${tail}` : "Slack", item: null };
  }

  if (head in EVENT_LABELS) {
    return { label: EVENT_LABELS[head], item: tail || null };
  }

  if (/^\d+$/.test(head) && tail === "events") {
    return { label: trimmed, item: null };
  }

  return {
    label: trimmed ? trimmed[0].toUpperCase() + trimmed.slice(1) : "Run",
    item: null,
  };
}
