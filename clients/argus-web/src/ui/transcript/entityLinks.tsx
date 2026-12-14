/** `argus://` links in chat as pills that open their screen in this tab. */

import {
  type EntityLink,
  entityReference,
  externalIssueState,
  externalIssueUrl,
  parseEntityLink,
  pullRequestPillState,
} from "@argus/client-core";
import { EntityPill, IssueState, PullRequestState } from "@argus/peacock";
import { appNavigate } from "../../routing/router";
import { screenFromPath, screenPattern } from "../../routing/screens";
import { useIssuesStore } from "../../stores/issues";
import { pullRequestKey, usePullRequestsStore } from "../../stores/pullRequests";
import { isFallback } from "../../telemetry/links";
import { capture } from "../../telemetry/telemetry";

function openEntityLink(path: string): void {
  const screen = screenFromPath(path);
  capture("web_link_opened", {
    screen: screenPattern(screen),
    via: "chat",
    fallback: isFallback(path),
  });
  appNavigate(screen);
}

/** A PR's or issue's title when the app already holds it and the label is just its number. */
function useKnownTitle(link: EntityLink, label: string): string | undefined {
  const ref = entityReference(link);
  const bare =
    (ref?.kind === "pullRequest" && label.trim() === `#${ref.number}`) ||
    (ref?.kind === "issue" &&
      label.trim().toUpperCase() === ref.identifier.toUpperCase());
  const prTitle = usePullRequestsStore((s) => {
    if (!bare || ref?.kind !== "pullRequest") {
      return undefined;
    }

    return (
      s.detailById[pullRequestKey(ref.repo, ref.number)]?.title ??
      s.pullRequests.find(
        (p) =>
          p.number === ref.number &&
          p.repo.toLowerCase() === ref.repo.toLowerCase(),
      )?.title
    );
  });
  const issueTitle = useIssuesStore((s) => {
    if (!bare || ref?.kind !== "issue") {
      return undefined;
    }

    return s.details[ref.identifier]?.title;
  });

  return prTitle ?? issueTitle;
}

/** A GitHub or GitLab issue: opens on the code host, in a new tab. */
function ExternalIssuePill({ link, label }: { link: EntityLink; label: string }) {
  const url = externalIssueUrl(link);
  const state = externalIssueState(link);

  return (
    <EntityPill
      kind="externalIssue"
      title={url ?? undefined}
      icon={state ? <IssueState state={state} size={11} /> : undefined}
      onOpen={() => {
        if (url) {
          capture("web_link_opened", {
            screen: "/external/issue",
            via: "chat",
            fallback: false,
          });
          window.open(url, "_blank", "noopener,noreferrer");
        }
      }}
    >
      {label}
    </EntityPill>
  );
}

function EntityLinkPill({ link, label }: { link: EntityLink; label: string }) {
  const title = useKnownTitle(link, label);
  const state = pullRequestPillState(link);
  const ref = state ? entityReference(link) : null;

  return (
    <EntityPill
      kind={link.kind}
      title={link.path}
      icon={
        state && ref?.kind === "pullRequest" ? (
          <PullRequestState number={ref.number} state={state} size={11} />
        ) : undefined
      }
      onOpen={() => openEntityLink(link.path)}
    >
      {title ? `${label} ${title}` : label}
    </EntityPill>
  );
}

export function renderEntityLink(
  kind: "image" | "link",
  url: string,
  label: string,
) {
  const link = kind === "link" ? parseEntityLink(url) : null;
  if (!link) {
    return null;
  }

  return link.kind === "externalIssue" ? (
    <ExternalIssuePill label={label} link={link} />
  ) : (
    <EntityLinkPill label={label} link={link} />
  );
}
