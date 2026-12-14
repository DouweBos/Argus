/**
 * A pull request body or comment as blocks a client can draw without an HTML
 * engine: HTML comments dropped, inline HTML turned into markdown, each
 * top-level `<details>` its own block, and `#123`, GitLab's `!123` and Linear
 * ids turned into `argus://` links, which every client draws as pills.
 */

import type { NumberRef, PullRequestTextBlock } from "./prTypes";

export interface TextContext {
  /** `owner/repo` (or a GitLab path), which PR pills are addressed by. */
  repo: string;
  /** `#123`: an issue or PR on GitHub, an issue on GitLab. */
  numbers: Map<number, NumberRef>;
  /** GitLab's `!123` merge requests; absent on GitHub. */
  mergeRequests?: Map<number, NumberRef>;
  /** Linear ids known to exist, with their title when Linear said. */
  linear: Map<string, string | null>;
}

const TOKEN = "\u0000";
const LINEAR_URL =
  /https?:\/\/linear\.app\/[^/\s)]+\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)[^\s)<>"']*/g;

/** Fenced blocks and code spans, swapped for tokens so nothing below rewrites them. */
function protect(text: string): {
  text: string;
  codes: string[];
  keep: (code: string) => string;
} {
  const codes: string[] = [];
  const keep = (code: string): string => {
    codes.push(code);

    return `${TOKEN}${codes.length - 1}${TOKEN}`;
  };
  const lines = text.split("\n");
  const out: string[] = [];
  let fence: string | null = null;
  let block: string[] = [];
  for (const line of lines) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence === null && marker) {
      fence = marker;
      block = [line];
    } else if (fence !== null) {
      block.push(line);
      if (line.trim().startsWith(fence)) {
        out.push(keep(block.join("\n")));
        fence = null;
      }
    } else {
      out.push(line);
    }
  }
  if (fence !== null) {
    out.push(keep(block.join("\n")));
  }

  return {
    text: out.join("\n").replace(/``[^\n]*?``|`[^`\n]+`/g, keep),
    codes,
    keep,
  };
}

/** Tokens can hold tokens (a code span inside a kept link), so it unwraps until none are left. */
function restore(text: string, codes: string[]): string {
  const token = new RegExp(`${TOKEN}(\\d+)${TOKEN}`, "g");
  let out = text;
  for (let pass = 0; pass < 4 && out.includes(TOKEN); pass += 1) {
    out = out.replace(token, (_, i: string) => codes[Number(i)] ?? "");
  }

  return out;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, "");
}

const STRIPPED =
  "div|span|sub|sup|picture|source|small|center|table|thead|tbody|tr|td|th|ins|u|font|section|article|blockquote|dl|dt|dd|pre|summary|details|g-emoji|samp|var|abbr|cite|mark";

/** The HTML GitHub allows in markdown, as the markdown it means. */
export function htmlToMarkdown(text: string): string {
  return text
    .replace(
      /<a\s[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      (_, href: string, inner: string) => {
        const label = stripTags(inner).replace(/\s+/g, " ").trim();

        return `[${label || href}](${href})`;
      },
    )
    .replace(/<img\s[^>]*>/gi, (tag) => {
      const src = /src\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
      const alt = /alt\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? "";

      return src ? `![${alt}](${src})` : "";
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<hr\s*\/?>/gi, "\n\n---\n\n")
    .replace(/<\/?p(\s[^>]*)?>/gi, "\n\n")
    .replace(/<\/?(b|strong)>/gi, "**")
    .replace(/<\/?(i|em)>/gi, "_")
    .replace(/<\/?(s|del|strike)>/gi, "~~")
    .replace(/<\/?(code|kbd|tt)>/gi, "`")
    .replace(
      /<h([1-6])(\s[^>]*)?>/gi,
      (_, n: string) => `\n\n${"#".repeat(Number(n))} `,
    )
    .replace(/<\/h[1-6]>/gi, "\n\n")
    .replace(/<li(\s[^>]*)?>/gi, "\n- ")
    .replace(/<\/li>/gi, "")
    .replace(/<\/?(ul|ol)(\s[^>]*)?>/gi, "\n")
    .replace(new RegExp(`</?(${STRIPPED})(\\s[^>]*)?>`, "gi"), "")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** What goes inside a link's `[…]`, so a title can't end it or start emphasis. */
function linkText(text: string): string {
  return text.replace(/([[\]\\*_`])/g, "\\$1");
}

function prState(ref: NumberRef): string {
  if (ref.state === "MERGED") {
    return "merged";
  }
  if (ref.state === "CLOSED") {
    return "closed";
  }

  return ref.isDraft ? "draft" : "open";
}

/** An issue has no screen in Argus: its pill opens the code host's page. */
export function externalIssueUrl(url: string, state: string): string {
  const open = state.toUpperCase() !== "CLOSED";

  return `argus://external/issue?url=${encodeURIComponent(url)}&state=${open ? "open" : "closed"}`;
}

function numberLink(
  n: number,
  ref: NumberRef,
  repo: string,
  sigil = "#",
): string {
  const label = linkText(`${sigil}${n} ${ref.title}`);
  const url =
    ref.kind === "pull_request"
      ? `argus://pull-requests/${repo}/${n}?state=${prState(ref)}`
      : externalIssueUrl(ref.url, ref.state);

  return `[${label}](${url})`;
}

function linearLink(id: string, title: string | null | undefined): string {
  return `[${linkText(title ? `${id} ${title}` : id)}](argus://issues/${id})`;
}

/** `#123`, `!123`, Linear ids and links to any of them, as pills; the rest stays. */
export function linkReferences(
  text: string,
  ctx: TextContext,
  keep: (done: string) => string = (done) => done,
): string {
  const escapedRepo = ctx.repo.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const ownUrl = new RegExp(
    `(^|[^(\\[<\\w/])https?://(?:www\\.)?(?:github\\.com|gitlab\\.[^/\\s]+)/${escapedRepo}/(?:-/)?(pull|merge_requests|issues)/(\\d+)(?![\\w/#])`,
    "gi",
  );
  const pill = (lead: string, link: string): string => `${lead}${keep(link)}`;

  return (
    text
      // A markdown link to a Linear issue opens it in Argus.
      .replace(
        /\]\(https?:\/\/linear\.app\/[^/\s)]+\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)[^\s)]*\)/g,
        (_, id: string) => `](argus://issues/${id.toUpperCase()})`,
      )
      // Links already written stay as they are.
      .replace(/!?\[[^\]\n]*\]\([^)\s]*\)/g, (link) => keep(link))
      .replace(
        new RegExp(`(^|[^(\\[<\\w])${LINEAR_URL.source}`, "g"),
        (_, lead: string, id: string) =>
          pill(
            lead,
            linearLink(id.toUpperCase(), ctx.linear.get(id.toUpperCase())),
          ),
      )
      .replace(ownUrl, (whole, lead: string, kind: string, n: string) => {
        const mr = kind === "merge_requests" && ctx.mergeRequests;
        const ref = (mr ? ctx.mergeRequests : ctx.numbers)?.get(Number(n));

        return ref
          ? pill(lead, numberLink(Number(n), ref, ctx.repo, mr ? "!" : "#"))
          : whole;
      })
      .replace(/https?:\/\/[^\s<>)]+/g, (url) => keep(url))
      .replace(/(^|[\s(])#(\d+)\b/g, (whole, lead: string, n: string) => {
        const ref = ctx.numbers.get(Number(n));

        return ref ? pill(lead, numberLink(Number(n), ref, ctx.repo)) : whole;
      })
      .replace(/(^|[\s(])!(\d+)\b/g, (whole, lead: string, n: string) => {
        const ref = ctx.mergeRequests?.get(Number(n));

        return ref
          ? pill(lead, numberLink(Number(n), ref, ctx.repo, "!"))
          : whole;
      })
      .replace(
        /(^|[\s(,;:])([A-Z][A-Z0-9]{1,9}-\d{1,7})\b(?![-/\]])/g,
        (whole, lead: string, id: string) =>
          ctx.linear.has(id)
            ? pill(lead, linearLink(id, ctx.linear.get(id)))
            : whole,
      )
  );
}

interface Section {
  details: boolean;
  summary: string | null;
  body: string;
}

/** Top-level `<details>` split out; a nested one stays inline as a bold summary line. */
function splitDetails(text: string): Section[] {
  const sections: Section[] = [];
  const tag = /<(\/?)details(\s[^>]*)?>/gi;
  let depth = 0;
  let start = 0;
  let open = 0;
  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    if (m[1] === "") {
      if (depth === 0) {
        sections.push({
          details: false,
          summary: null,
          body: text.slice(start, m.index),
        });
        open = m.index + m[0].length;
      }
      depth += 1;
    } else if (depth > 0) {
      depth -= 1;
      if (depth === 0) {
        sections.push(detailsSection(text.slice(open, m.index)));
        start = m.index + m[0].length;
      }
    }
  }
  if (depth > 0) {
    sections.push(detailsSection(text.slice(open)));
  } else {
    sections.push({ details: false, summary: null, body: text.slice(start) });
  }

  return sections;
}

function detailsSection(inner: string): Section {
  const summary = /<summary(\s[^>]*)?>([\s\S]*?)<\/summary>/i.exec(inner);
  const rest = summary
    ? inner.slice(0, summary.index) +
      inner.slice(summary.index + summary[0].length)
    : inner;
  const nested = rest
    .replace(/<summary(\s[^>]*)?>([\s\S]*?)<\/summary>/gi, "\n\n**$2**\n\n")
    .replace(/<\/?details(\s[^>]*)?>/gi, "\n");

  return { details: true, summary: summary?.[2] ?? null, body: nested };
}

function inline(text: string): string {
  return text.replace(/\s*\n\s*/g, " ").trim();
}

export function textBlocks(
  markdown: string,
  ctx: TextContext,
): PullRequestTextBlock[] {
  const { text, codes, keep } = protect(markdown.replace(/\r\n/g, "\n"));
  const uncommented = text.replace(/<!--[\s\S]*?(?:-->|$)/g, "");
  const blocks: PullRequestTextBlock[] = [];
  for (const section of splitDetails(uncommented)) {
    const body = restore(
      linkReferences(htmlToMarkdown(section.body), ctx, keep),
      codes,
    ).trim();
    if (section.details) {
      const summary = section.summary
        ? inline(
            restore(
              linkReferences(htmlToMarkdown(section.summary), ctx, keep),
              codes,
            ),
          )
        : null;
      blocks.push({
        kind: "details",
        summary: summary || "Details",
        markdown: body,
      });
    } else if (body) {
      blocks.push({ kind: "markdown", summary: null, markdown: body });
    }
  }

  return blocks;
}

/** Every `#123` (or, with `sigil` `!`, GitLab's `!123`) outside code, for the code host to resolve. */
export function referencedNumbers(texts: string[], sigil = "#"): number[] {
  const out = new Set<number>();
  const pattern = new RegExp(`(?:^|[\\s(])${sigil}(\\d{1,7})\\b`, "g");
  for (const raw of texts) {
    const { text } = protect(raw.replace(/<!--[\s\S]*?(?:-->|$)/g, ""));
    for (const m of text.matchAll(pattern)) {
      out.add(Number(m[1]));
    }
  }

  return [...out];
}

/** Linear ids from linear.app links. */
export function linearUrlIds(texts: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const text of texts) {
    for (const m of text.matchAll(LINEAR_URL)) {
      const id = m[1]!.toUpperCase();
      if (!out.has(id)) {
        out.set(id, m[0]);
      }
    }
  }

  return out;
}

/** Bare `ENG-123`s outside code, and one leading a branch name; only Linear can say which exist. */
export function linearIdCandidates(texts: string[], branch: string): string[] {
  const out = new Set<string>();
  for (const raw of texts) {
    const { text } = protect(raw);
    for (const m of text.matchAll(
      /(?:^|[\s(,;:])([A-Z][A-Z0-9]{1,9}-\d{1,7})\b/g,
    )) {
      out.add(m[1]!);
    }
  }
  const fromBranch = /(?:^|\/)([a-z][a-z0-9]{1,9}-\d{1,7})(?:-|$)/i.exec(
    branch,
  );
  if (fromBranch) {
    out.add(fromBranch[1]!.toUpperCase());
  }

  return [...out];
}
