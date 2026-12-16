/**
 * Turns a pasted link into what the Following list shows: a title, whether
 * Argus can see it, and for a pull request the Linear issues and projects it
 * brings along.
 */

import type { ParsedFollowLink } from "./links";
import type { SlackApi } from "../../slack/api";
import type { SignalFollow, SignalFollowRef } from "@argus/remote-protocol";
import { freshLinearApi } from "../../integrations/service";
import { SlackApiError } from "../../slack/api";
import { renderSlackEmoji } from "../../slack/emoji";
import { listSlackWorkspaces } from "../../slack/store";
import {
  deriveFeatureTerms,
  linkedLinearKeys,
  pullRequestFacts,
} from "./pullRequest";

/** A follow before it has an id, dates or a reason. */
export type ResolvedFollow = Pick<
  SignalFollow,
  "feature_terms" | "kind" | "ref" | "title" | "unreachable" | "url"
>;

export interface ResolvedFollowTree {
  follow: ResolvedFollow;
  /** A PR's linked issues and their projects, listed under it. */
  derived: ResolvedFollow[];
}

export const LINEAR_NOT_CONNECTED = "Linear not connected";

const firstLine = (text: string, max = 80) => {
  const line =
    text
      .split("\n")
      .find((l) => l.trim())
      ?.trim() ?? "";

  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/** The connected workspaces' bots, the link's own workspace first when known. */
async function slackApis(
  teamId?: string,
): Promise<{ teamId: string; botName: string; api: SlackApi }[]> {
  // Lazy: the Slack service reaches back into automations.
  const { slackApiFor } = await import("../../slack/service");

  return listSlackWorkspaces()
    .flatMap(({ identity }) => {
      const api = slackApiFor(identity.teamId);

      return api
        ? [{ teamId: identity.teamId, botName: identity.botName, api }]
        : [];
    })
    .sort((a, b) => Number(b.teamId === teamId) - Number(a.teamId === teamId));
}

/** Which workspace a channel is in and whether the bot can read it. */
export async function slackChannelReach(ref: SignalFollowRef): Promise<{
  ref: SignalFollowRef;
  api: SlackApi | null;
  unreachable: string | null;
}> {
  const apis = await slackApis(ref.team_id);
  if (apis.length === 0) {
    return { ref, api: null, unreachable: "Slack not connected" };
  }
  for (const { teamId, botName, api } of apis) {
    try {
      const info = await api.channelInfo(ref.channel ?? "");
      const next = { ...ref, team_id: teamId, channel_name: info.name };

      return info.isMember
        ? { ref: next, api, unreachable: null }
        : {
            ref: next,
            api,
            unreachable: `Argus isn't in #${info.name}. Invite @${botName} to it.`,
          };
    } catch (e) {
      if (e instanceof SlackApiError && e.code === "channel_not_found") {
        continue;
      }

      return { ref, api, unreachable: "Slack didn't answer" };
    }
  }

  return { ref, api: null, unreachable: "Channel not found" };
}

async function resolveSlack(link: ParsedFollowLink): Promise<ResolvedFollow> {
  const reach = await slackChannelReach(link.ref);
  const channel = reach.ref.channel_name
    ? `#${reach.ref.channel_name}`
    : "Slack channel";
  if (link.kind === "slack_channel") {
    return {
      ...link,
      ref: reach.ref,
      title: channel,
      feature_terms: [],
      unreachable: reach.unreachable,
    };
  }
  let title = `Thread in ${channel}`;
  if (reach.api && !reach.unreachable) {
    const [parent] = await reach.api
      .threadReplies(reach.ref.channel ?? "", reach.ref.thread_ts ?? "", 1)
      .catch(() => []);
    const text = parent?.text ? firstLine(renderSlackEmoji(parent.text)) : "";
    title = text || title;
  }

  return {
    ...link,
    ref: reach.ref,
    title,
    feature_terms: [],
    unreachable: reach.unreachable,
  };
}

async function resolveLinearIssue(
  identifier: string,
  url: string,
): Promise<ResolvedFollowTree> {
  const api = await freshLinearApi();
  const base: ResolvedFollow = {
    kind: "linear_issue",
    url,
    ref: { identifier },
    title: identifier,
    feature_terms: [],
    unreachable: api ? null : LINEAR_NOT_CONNECTED,
  };
  if (!api) {
    return { follow: base, derived: [] };
  }
  const issue = await api.issue(identifier).catch(() => null);
  if (!issue) {
    return { follow: { ...base, unreachable: "Issue not found" }, derived: [] };
  }
  const follow = {
    ...base,
    url: issue.url,
    title: `${issue.identifier} ${issue.title}`,
  };
  const project = issue.project;
  const projectUrl = project
    ? ((
        await api
          .projectIssuesSince(project.id, new Date().toISOString())
          .catch(() => null)
      )?.url ?? issue.url)
    : "";

  return {
    follow,
    derived: project
      ? [
          {
            kind: "linear_project",
            url: projectUrl,
            ref: { project_id: project.id },
            title: project.name,
            feature_terms: [],
            unreachable: null,
          },
        ]
      : [],
  };
}

async function resolveLinearProject(
  link: ParsedFollowLink,
): Promise<ResolvedFollow> {
  const api = await freshLinearApi();
  if (!api) {
    return {
      ...link,
      title: "Linear project",
      feature_terms: [],
      unreachable: LINEAR_NOT_CONNECTED,
    };
  }
  const project = await api
    .projectIssuesSince(link.ref.project_id ?? "", new Date().toISOString())
    .catch(() => null);

  return project
    ? {
        ...link,
        url: project.url,
        title: project.name,
        feature_terms: [],
        unreachable: null,
      }
    : {
        ...link,
        title: "Linear project",
        feature_terms: [],
        unreachable: "Project not found",
      };
}

async function resolvePullRequest(
  link: ParsedFollowLink,
  terms: string[] | null,
): Promise<ResolvedFollowTree> {
  const { repo = "", number = 0 } = link.ref;
  const facts = await pullRequestFacts(repo, number);
  if (!facts) {
    return {
      follow: {
        ...link,
        title: `${repo}#${number}`,
        feature_terms: terms ?? [],
        unreachable: "PR not found",
      },
      derived: [],
    };
  }
  const issues = await Promise.all(
    linkedLinearKeys(facts).map((key) =>
      resolveLinearIssue(key, `https://linear.app/issue/${key}`),
    ),
  );
  const found = issues.filter((i) => i.follow.unreachable === null);
  const derived: ResolvedFollow[] = [];
  for (const tree of found) {
    derived.push(tree.follow);
    for (const child of tree.derived) {
      if (
        !derived.some(
          (d) =>
            d.kind === child.kind && d.ref.project_id === child.ref.project_id,
        )
      ) {
        derived.push(child);
      }
    }
  }
  const featureTerms =
    terms && terms.length > 0
      ? terms
      : await deriveFeatureTerms(
          facts,
          found.map((i) => i.follow.title),
        );

  return {
    follow: {
      ...link,
      url: facts.url,
      title: facts.title,
      feature_terms: featureTerms,
      unreachable: null,
    },
    derived,
  };
}

/** `terms`: a PR's feature terms when the caller (a teammate) already derived them. */
export async function resolveFollowLink(
  link: ParsedFollowLink,
  terms: string[] | null = null,
): Promise<ResolvedFollowTree> {
  switch (link.kind) {
    case "slack_channel":
    case "slack_thread":
      return { follow: await resolveSlack(link), derived: [] };
    case "pull_request":
      return resolvePullRequest(link, terms);
    case "linear_issue": {
      // A pasted issue brings no project along; only a PR's links do.
      const tree = await resolveLinearIssue(
        link.ref.identifier ?? "",
        link.url,
      );

      return { follow: tree.follow, derived: [] };
    }
    case "linear_project":
      return { follow: await resolveLinearProject(link), derived: [] };
  }
}

/**
 * A pull request's linked Linear issues and their projects, without deriving
 * feature terms: what the front desk matches teammates' follows against.
 */
export async function pullRequestLinks(
  ref: SignalFollowRef,
): Promise<{ issues: string[]; projects: string[] }> {
  const facts = await pullRequestFacts(ref.repo ?? "", ref.number ?? 0);
  const issues = facts ? linkedLinearKeys(facts) : [];
  const trees = await Promise.all(
    issues.map((key) =>
      resolveLinearIssue(key, `https://linear.app/issue/${key}`),
    ),
  );

  return {
    issues,
    projects: trees.flatMap((t) =>
      t.derived.flatMap((d) => (d.ref.project_id ? [d.ref.project_id] : [])),
    ),
  };
}
