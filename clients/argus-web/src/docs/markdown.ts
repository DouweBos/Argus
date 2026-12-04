/**
 * How Argus's `docs/*.md` become argus.houwert.dev/docs: the manifest that
 * picks and orders the pages, GitHub-style heading anchors (the docs link to
 * each other's headings that way), and links rewritten to the site or GitHub.
 */

export interface DocsManifest {
  categories: {
    id: string;
    label: string;
    pages: { slug: string; file: string; title: string; summary: string }[];
  }[];
}

export interface TocEntry {
  id: string;
  title: string;
}

export const SITE_ORIGIN = "https://argus.houwert.dev";
export const DOCS_ROOT = "/docs/";
const REPO_BLOB = "https://github.com/DouweBos/Argus/blob/main/";
const OLD_DOCS =
  /^(?:https:\/\/houwert\.dev)?\/argus\/docs(?:\/([\w-]+))?\/?(#.*)?$/;

export function docPath(slug: string): string {
  return `${DOCS_ROOT}${slug}`;
}

/** github-slugger's rules: lower case, punctuation dropped, spaces to hyphens, repeats numbered. */
export function headingSlugger(): (text: string) => string {
  const seen = new Map<string, number>();

  return (text) => {
    const base = text
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replace(/ /g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);

    return count === 0 ? base : `${base}-${count}`;
  };
}

/** The page renders its own title, so the markdown's leading H1 goes. */
export function stripFirstH1(md: string): string {
  return md.replace(/^\s*# [^\n]*\n+/, "");
}

/**
 * A link in `docs/<fromFile>`: another published doc becomes its page here,
 * any other repo path its file on GitHub, and old houwert.dev doc links move
 * to this site. Absolute URLs and anchors stay as they are.
 */
export function rewriteHref(
  href: string,
  fromFile: string,
  slugByFile: ReadonlyMap<string, string>,
): string {
  const old = OLD_DOCS.exec(href);
  if (old) {
    return `${old[1] ? docPath(old[1]) : DOCS_ROOT}${old[2] ?? ""}`;
  }
  if (/^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(href)) {
    return href;
  }
  const hashAt = href.indexOf("#");
  const path = hashAt === -1 ? href : href.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : href.slice(hashAt);
  const resolved = resolveRepoPath(`docs/${fromFile}`, path);
  const slug = resolved.startsWith("docs/")
    ? slugByFile.get(resolved.slice("docs/".length))
    : undefined;

  return slug ? `${docPath(slug)}${hash}` : `${REPO_BLOB}${resolved}${hash}`;
}

function resolveRepoPath(from: string, relative: string): string {
  const parts = from.split("/").slice(0, -1);
  for (const part of relative.split("/")) {
    if (part === "..") {
      parts.pop();
    } else if (part !== "." && part !== "") {
      parts.push(part);
    }
  }

  return parts.join("/");
}

/** The slice of hast this plugin reads; react-markdown hands it the full tree. */
interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function textOf(node: HastNode): string {
  return node.type === "text"
    ? (node.value ?? "")
    : (node.children ?? []).map(textOf).join("");
}

function walk(node: HastNode, visit: (node: HastNode) => void): void {
  visit(node);
  for (const child of node.children ?? []) {
    walk(child, visit);
  }
}

/**
 * Rehype plugin: anchors on h2–h4, the h2s collected into `toc`, and links
 * rewritten with `rewriteHref`.
 */
export function rehypeDocs(options: {
  file: string;
  slugByFile: ReadonlyMap<string, string>;
  toc: TocEntry[];
}) {
  return () => (tree: HastNode) => {
    const slug = headingSlugger();
    walk(tree, (node) => {
      if (node.type !== "element") {
        return;
      }
      if (node.tagName === "h2" || node.tagName === "h3" || node.tagName === "h4") {
        const title = textOf(node).trim();
        const id = slug(title);
        node.properties = { ...node.properties, id };
        if (node.tagName === "h2") {
          options.toc.push({ id, title });
        }
      }
      const href = node.properties?.href;
      if (node.tagName === "a" && typeof href === "string") {
        node.properties = {
          ...node.properties,
          href: rewriteHref(href, options.file, options.slugByFile),
        };
      }
    });
  };
}
