/**
 * What a pasted link points at, before anything is fetched: a Slack thread or
 * channel, a GitHub pull request, a Linear issue or project.
 */

import type { SignalFollowKind, SignalFollowRef } from "@argus/remote-protocol";

export interface ParsedFollowLink {
  kind: SignalFollowKind;
  url: string;
  ref: SignalFollowRef;
}

/** `p1700000000123456` → `1700000000.123456`. */
function slackTs(segment: string): string | null {
  const digits = /^p(\d{10})(\d{6})$/.exec(segment);

  return digits ? `${digits[1]}.${digits[2]}` : null;
}

export function parseFollowLink(raw: string): ParsedFollowLink {
  const text = raw.trim().replace(/^<|>$/g, "");
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw "That isn't a link. Paste a Slack thread or channel, a pull request, or a Linear issue or project.";
  }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  if (host.endsWith("slack.com")) {
    const at = parts.indexOf("archives");
    const channel = at >= 0 ? parts[at + 1] : undefined;
    if (!channel) {
      throw "That Slack link doesn't name a channel.";
    }
    // A reply's link names the thread in `thread_ts`; the parent's in its path.
    const threadTs =
      url.searchParams.get("thread_ts") ??
      (parts[at + 2] ? slackTs(parts[at + 2]) : null);

    return threadTs
      ? {
          kind: "slack_thread",
          url: text,
          ref: { channel, thread_ts: threadTs },
        }
      : { kind: "slack_channel", url: text, ref: { channel } };
  }

  if (host === "github.com" && parts[2] === "pull" && parts[3]) {
    const number = Number(parts[3]);
    if (Number.isInteger(number) && number > 0) {
      return {
        kind: "pull_request",
        url: `https://github.com/${parts[0]}/${parts[1]}/pull/${number}`,
        ref: { repo: `${parts[0]}/${parts[1]}`, number },
      };
    }
  }

  if (host === "linear.app") {
    if (parts[1] === "issue" && parts[2]) {
      const identifier = parts[2].toUpperCase();

      return {
        kind: "linear_issue",
        url: text,
        ref: { identifier },
      };
    }
    if (parts[1] === "project" && parts[2]) {
      // `checkout-redesign-1a2b3c4d5e6f`: the id is the trailing hex slug.
      const slug = parts[2];
      const id = /([0-9a-f]{12})$/.exec(slug)?.[1] ?? slug;

      return { kind: "linear_project", url: text, ref: { project_id: id } };
    }
  }

  throw "Argus can follow a Slack thread or channel, a GitHub pull request, or a Linear issue or project. That link is none of those.";
}

/** Linear keys a pull request names in its title, branch or body. */
export function linearKeysIn(...texts: string[]): string[] {
  const keys = new Set<string>();
  for (const text of texts) {
    for (const match of text.matchAll(/\b([A-Z][A-Z0-9]{1,9}-\d{1,6})\b/g)) {
      keys.add(match[1]!);
    }
    for (const match of text.matchAll(
      /linear\.app\/[^/\s]+\/issue\/([a-z][a-z0-9]{1,9}-\d{1,6})/gi,
    )) {
      keys.add(match[1]!.toUpperCase());
    }
  }

  return [...keys];
}
