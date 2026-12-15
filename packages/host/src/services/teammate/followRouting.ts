/**
 * Which teammates a follow request belongs with: those already following
 * something related to what was asked. Decided here, not by the front desk's
 * prompt, which only routes.
 */

import type { Teammate } from "./models";
import type { Automation, SignalFollow } from "../automation/models";
import type { SignalFollowKind, SignalFollowRef } from "@argus/remote-protocol";
import { activeFollows } from "../automation/followList";
import { mentionsTerms } from "../signals/follows/pullRequest";

/** What the request asks to follow: a link in the message, else the Slack thread itself. */
export interface FollowTarget {
  kind: SignalFollowKind;
  url: string;
  ref: SignalFollowRef;
}

/** A pull request's linked Linear issues (keys) and their projects (ids). */
export interface TargetLinks {
  issues: string[];
  projects: string[];
}

export const NO_LINKS: TargetLinks = { issues: [], projects: [] };

export interface FollowCandidate {
  id: string;
  name: string;
  handle: string;
  related: boolean;
}

function sameChannel(a: SignalFollowRef, b: SignalFollowRef): boolean {
  return Boolean(a.channel) && a.channel === b.channel;
}

/** Whether one of a teammate's follows is about the same thing as the target. */
export function followIsRelated(
  follow: SignalFollow,
  target: FollowTarget,
  links: TargetLinks,
  /** The request and its Slack thread, for a followed PR's feature terms. */
  text: string,
): boolean {
  const { ref } = follow;
  switch (target.kind) {
    case "slack_thread":
    case "slack_channel":
      if (
        (follow.kind === "slack_thread" || follow.kind === "slack_channel") &&
        sameChannel(ref, target.ref)
      ) {
        return true;
      }

      return (
        follow.feature_terms.length > 0 &&
        mentionsTerms(text, follow.feature_terms) !== null
      );
    case "pull_request":
      if (
        follow.kind === "pull_request" &&
        ref.repo?.toLowerCase() === target.ref.repo?.toLowerCase() &&
        ref.number === target.ref.number
      ) {
        return true;
      }
      if (follow.kind === "linear_issue") {
        return links.issues.includes(ref.identifier ?? "");
      }

      return (
        follow.kind === "linear_project" &&
        links.projects.includes(ref.project_id ?? "")
      );
    case "linear_issue":
      return (
        follow.kind === "linear_issue" &&
        ref.identifier === target.ref.identifier
      );
    case "linear_project":
      return (
        follow.kind === "linear_project" &&
        ref.project_id === target.ref.project_id
      );
  }
}

/**
 * Every teammate with a signal duty, related ones first: a request can only
 * go to a teammate that has somewhere to follow it.
 */
export function followCandidates(
  teammates: { teammate: Teammate; duties: Automation[] }[],
  target: FollowTarget,
  links: TargetLinks,
  text: string,
): FollowCandidate[] {
  return teammates
    .flatMap(({ teammate, duties }) => {
      const signal = duties.filter((d) => d.trigger.kind === "signal");
      if (signal.length === 0) {
        return [];
      }
      const related = signal.some((d) =>
        activeFollows(d).some((f) => followIsRelated(f, target, links, text)),
      );

      return [
        {
          id: teammate.id,
          name: teammate.name,
          handle: teammate.handle,
          related,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.related) - Number(a.related) || a.name.localeCompare(b.name),
    );
}
