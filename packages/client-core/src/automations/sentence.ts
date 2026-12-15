/**
 * The Overview header's one sentence of what an automation does, built from
 * its settings. The trigger, projects, sources and autonomy link to their
 * page. Port of ArgusCore's `AutomationSentence`; the tests share its strings.
 */

import type { AutomationSection } from "../routes/route";
import type {
  RemoteAutomationDetail,
  RemoteSignalEventKind,
} from "@argus/remote-protocol";
import { cronLabel } from "./cronLabel";
import { localTimezone } from "./format";
import { onceInstant } from "./once";

export interface AutomationSentencePart {
  text: string;
  /** The settings page this part opens; null for the words between them. */
  page: AutomationSection | null;
}

/** `present`: the header. `firstRun`: the never-run card, "Its first run will …". */
export type AutomationSentenceTense = "firstRun" | "present";

type SentenceDetail = Pick<
  RemoteAutomationDetail,
  | "autonomy"
  | "cron"
  | "repo_roots"
  | "run_at"
  | "signal"
  | "slack_channel"
  | "source_ids"
  | "timezone"
  | "trigger_kind"
>;

export interface AutomationSentenceOptions {
  tense?: AutomationSentenceTense;
  projectName?: (repoRoot: string) => string;
  sourceLabel?: (sourceId: string) => string;
}

function lastPathComponent(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}

function part(
  text: string,
  page: AutomationSection | null = null,
): AutomationSentencePart {
  return { text, page };
}

export function automationSentence(
  detail: SentenceDetail,
  {
    tense = "present",
    projectName = lastPathComponent,
    sourceLabel = (id) => id,
  }: AutomationSentenceOptions = {},
): AutomationSentencePart[] {
  const base = tense === "firstRun";
  const projects = projectsPhrase(detail.repo_roots.map(projectName));
  const reads = readsPhrase(detail.source_ids.map(sourceLabel), base);
  const autonomy = autonomyPhrase(detail.autonomy, base);
  if (base) {
    return [
      part("Its first run will "),
      part(reads, "scope"),
      part(" "),
      part(projects, "scope"),
      part(" and "),
      part(autonomy, "behaviour"),
      part("."),
    ];
  }

  return [
    part(automationTrigger(detail), "schedule"),
    part(", "),
    part(projects, "scope"),
    part(", "),
    part(reads, "scope"),
    part(" and "),
    part(autonomy, "behaviour"),
    part("."),
  ];
}

export function sentenceText(parts: AutomationSentencePart[]): string {
  return parts.map((p) => p.text).join("");
}

/** "At 9:00 on weekdays", "When an issue is assigned to you", "When you run it". */
export function automationTrigger(
  detail: Pick<
    SentenceDetail,
    "cron" | "run_at" | "signal" | "slack_channel" | "timezone" | "trigger_kind"
  >,
): string {
  switch (detail.trigger_kind) {
    case "schedule":
      return detail.cron ? cronPhrase(detail.cron) : "On a schedule";
    case "once": {
      const instant = detail.run_at
        ? onceInstant(detail.run_at, detail.timezone || localTimezone())
        : null;

      return instant === null
        ? "Once"
        : `Once, on ${new Date(instant).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })}`;
    }
    case "manual":
      return "When you run it";
    case "webhook":
      return "When its webhook is called";
    case "slack":
      return detail.slack_channel
        ? `When a message arrives in #${detail.slack_channel.name}`
        : "When a Slack message arrives";
    case "signal": {
      const on = events(detail.signal?.on ?? []);
      const at =
        detail.signal?.fire === "daily" ? detail.signal.daily_at : null;

      return at
        ? `At ${at.replace(/^0(?=\d:)/, "")} every day, after ${on}`
        : `When ${on}`;
    }
  }
}

/** "or wait for an issue assigned to you" under the first-run card; null for a manual trigger. */
export function automationWaitFor(
  detail: Parameters<typeof automationTrigger>[0],
): string | null {
  switch (detail.trigger_kind) {
    case "manual":
      return null;
    case "schedule":
    case "once":
      return "or wait for its first scheduled run";
    default: {
      // A daily signal run reads "At 9:00 every day, after …": it waits for that time.
      const trigger = automationTrigger(detail);

      return trigger.startsWith("When ")
        ? `or wait until ${lowercasedFirst(trigger.slice("When ".length))}`
        : "or wait for its first scheduled run";
    }
  }
}

/** "Runs when an issue is assigned to you": the status line of an automation with no next time. */
export function automationRunsWhen(
  detail: Parameters<typeof automationTrigger>[0],
): string {
  return detail.trigger_kind === "manual"
    ? "Runs only when you press Run Now"
    : `Runs ${lowercasedFirst(automationTrigger(detail))}`;
}

function events(on: RemoteSignalEventKind[]): string {
  switch (on.length) {
    case 0:
      return "an event arrives";
    case 1:
      return event(on[0]);
    case 2:
      return `${event(on[0])} or ${event(on[1])}`;
    default:
      return `any of ${on.length} events happens`;
  }
}

const EVENT_PHRASES: Record<RemoteSignalEventKind, string> = {
  new_issue: "a new issue is opened",
  new_pr: "a pull request is opened",
  assigned: "an issue is assigned to you",
  review_requested: "your review is requested",
  ci_failed: "your CI fails",
  mentioned: "you're mentioned",
  thread_reply: "a followed thread gets a reply",
  channel_message: "a followed channel gets a message",
  feature_mentioned: "a followed feature is mentioned",
  pr_comment: "a followed pull request gets a comment",
  project_issue: "an issue is opened in a followed project",
  issue_comment: "a followed issue gets a comment",
};

function event(kind: RemoteSignalEventKind): string {
  return EVENT_PHRASES[kind];
}

/** `cronLabel` read as the start of a sentence: "09:00 weekdays" → "At 9:00 on weekdays". */
export function cronPhrase(cron: string): string {
  const label = cronLabel(cron);
  if (label === cron) {
    return `On the schedule ${cron}`;
  }
  const space = label.indexOf(" ");
  const first = space < 0 ? label : label.slice(0, space);
  if (space < 0 || first.length !== 5 || first[2] !== ":") {
    return label.charAt(0).toUpperCase() + label.slice(1);
  }
  const time = first.startsWith("0") ? first.slice(1) : first;
  const rest = label.slice(space + 1);
  if (rest === "daily") {
    return `At ${time} every day`;
  }
  const monthly = "monthly on the ";
  if (rest.startsWith(monthly)) {
    return `At ${time} on the ${rest.slice(monthly.length)} of each month`;
  }

  return `At ${time} on ${rest}`;
}

function projectsPhrase(names: string[]): string {
  return names.length === 0 ? "with no project" : `in ${list(names)}`;
}

function readsPhrase(sources: string[], base: boolean): string {
  if (sources.length === 0) {
    return base ? "follow its playbook" : "follows its playbook";
  }

  return `${base ? "read" : "reads"} ${list(sources)}`;
}

const AUTONOMY_PHRASES: Record<string, [present: string, base: string]> = {
  propose: ["proposes what's worth doing", "propose what's worth doing"],
  draft: ["drafts the changes on a branch", "draft the changes on a branch"],
  pr: ["opens draft pull requests", "open draft pull requests"],
  auto_merge: [
    "merges its pull requests once CI is green",
    "merge its pull requests once CI is green",
  ],
  inherit: ["acts at your default autonomy", "act at your default autonomy"],
};

function autonomyPhrase(
  rung: RemoteAutomationDetail["autonomy"],
  base: boolean,
): string {
  const [present, bare] = AUTONOMY_PHRASES[rung ?? "inherit"];

  return base ? bare : present;
}

/** "A", "A and B", "A, B and C", "A, B and 3 more". */
function list(names: string[]): string {
  if (names.length === 1) {
    return names[0];
  }
  if (names.length <= 3) {
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }

  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

function lowercasedFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
