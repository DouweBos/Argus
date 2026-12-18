/** `argus://` links in chat as pills that open their screen in this tab. */

import {
  ciRunGitHubUrl,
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
import { runCardKey, useCiCardsStore } from "../../stores/ciCards";
import { useIssuesStore } from "../../stores/issues";
import { pullRequestKey, usePullRequestsStore } from "../../stores/pullRequests";
import { isFallback } from "../../telemetry/links";
import { capture } from "../../telemetry/telemetry";

/** Opens an app path (`/teammates/t1`) from chat in this tab. */
export function openEntityLink(path: string): void {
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

/** An Actions run: no Actions view on the web, so it opens on GitHub once the run's repository is known. */
function CiRunPill({ link, label }: { link: EntityLink; label: string }) {
  const ref = entityReference(link);
  const run = ref?.kind === "ciRun" ? ref : null;
  const read = useCiCardsStore((s) =>
    run
      ? s.runs[
          runCardKey({
            repo: run.repo,
            runId: run.runId,
            sessionId: run.sessionId,
            source: "message",
          })
        ]?.card
      : undefined,
  );
  const url = run
    ? ciRunGitHubUrl(read?.repo ?? run.repo, run.runId, read?.run)
    : null;

  return (
    <EntityPill
      kind="ciRun"
      title={url ?? link.path}
      onOpen={() => {
        if (!run) {
          return;
        }
        capture("web_link_opened", {
          screen: "/external/actions-run",
          via: "chat",
          fallback: false,
        });
        if (url) {
          window.open(url, "_blank", "noopener,noreferrer");

          return;
        }
        // A session route names no repository until its run is read; open the tab now so it isn't blocked.
        const tab = window.open("", "_blank");
        const params = {
          repo: run.repo,
          runId: run.runId,
          sessionId: run.sessionId,
          source: "message" as const,
        };
        void useCiCardsStore
          .getState()
          .readRun(params)
          .then(() => {
            const card = useCiCardsStore.getState().runs[runCardKey(params)]?.card;
            const found = card?.repo
              ? ciRunGitHubUrl(card.repo, run.runId, card.run)
              : null;
            if (tab && found) {
              tab.opener = null;
              tab.location.href = found;
            } else {
              tab?.close();
            }
          });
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

  if (link.kind === "ciRun") {
    return <CiRunPill label={label} link={link} />;
  }

  return link.kind === "externalIssue" ? (
    <ExternalIssuePill label={label} link={link} />
  ) : (
    <EntityLinkPill label={label} link={link} />
  );
}
