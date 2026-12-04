/**
 * Build-time entry for argus.houwert.dev/docs (`vite.docs.config.ts`, run by
 * `scripts/build-docs.mjs`): every page pre-rendered to static HTML, so
 * search engines and readers get the content without running a script.
 */

import "@argus/peacock/tokens.css";

import { Markdown } from "@argus/peacock";
import { renderToStaticMarkup } from "react-dom/server";
import { ChangelogPage } from "../changelog/ChangelogPage";
import { CHANGELOG_URL } from "../landing/links";
import { DocArticle, DocsIndex } from "./DocPages";
import {
  DOCS_ROOT,
  type DocsManifest,
  docPath,
  rehypeDocs,
  SITE_ORIGIN,
  stripFirstH1,
  type TocEntry,
} from "./markdown";
import styles from "./Docs.module.css";

export { type DocsManifest } from "./markdown";

export interface DocsAssets {
  /** Root-relative URL and SRI hash of the stylesheet and the theme script. */
  css: { href: string; integrity: string };
  theme: { href: string; integrity: string };
}

export interface RenderedDoc {
  /** Output path under the site root, e.g. `docs/cli.html`. */
  file: string;
  url: string;
  html: string;
}

interface Head {
  title: string;
  description: string;
  url: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function documentHtml(head: Head, body: string, assets: DocsAssets): string {
  const title = escapeHtml(head.title);
  const description = escapeHtml(head.description);
  const url = escapeHtml(head.url);

  return `<!doctype html>
<html lang="en" data-theme="dark" data-color-theme="amber">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="referrer" content="no-referrer" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${url}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Argus" />
    <meta property="og:url" content="${url}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${SITE_ORIGIN}/og.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${SITE_ORIGIN}/og.png" />
    <script type="module" src="${assets.theme.href}" integrity="${assets.theme.integrity}"></script>
    <link rel="stylesheet" href="${assets.css.href}" integrity="${assets.css.integrity}" />
  </head>
  <body>
    <div id="root">${body}</div>
  </body>
</html>
`;
}

/** Every docs page, from the manifest and a reader for `docs/<file>`. */
export function renderDocs(
  manifest: DocsManifest,
  read: (file: string) => string,
  assets: DocsAssets,
): RenderedDoc[] {
  const slugByFile = new Map(
    manifest.categories.flatMap((c) => c.pages.map((p) => [p.file, p.slug])),
  );
  const out: RenderedDoc[] = [
    {
      file: "docs/index.html",
      url: `${SITE_ORIGIN}${DOCS_ROOT}`,
      html: documentHtml(
        {
          title: "Argus docs",
          description:
            "How to set up Argus, the open-source IDE for parallel coding agents, and everything it supports: sessions, agents, devices, remote control, automations, settings and telemetry.",
          url: `${SITE_ORIGIN}${DOCS_ROOT}`,
        },
        renderToStaticMarkup(<DocsIndex manifest={manifest} />),
        assets,
      ),
    },
  ];

  for (const category of manifest.categories) {
    for (const page of category.pages) {
      const toc: TocEntry[] = [];
      const bodyHtml = renderToStaticMarkup(
        <Markdown
          className={styles.prose}
          text={stripFirstH1(read(page.file))}
          breaks={false}
          rehypePlugins={[rehypeDocs({ file: page.file, slugByFile, toc })]}
        />,
      );
      const url = `${SITE_ORIGIN}${docPath(page.slug)}`;
      out.push({
        file: `docs/${page.slug}.html`,
        url,
        html: documentHtml(
          { title: `${page.title} · Argus docs`, description: page.summary, url },
          renderToStaticMarkup(
            <DocArticle
              manifest={manifest}
              page={page}
              category={category.label}
              bodyHtml={bodyHtml}
              toc={toc}
            />,
          ),
          assets,
        ),
      });
    }
  }

  out.push({
    file: "changelog.html",
    url: `${SITE_ORIGIN}${CHANGELOG_URL}`,
    html: documentHtml(
      {
        title: "Changelog · Argus",
        description:
          "Every Argus release, newest first: what's new and what's fixed in the Mac app, the iPhone and Android apps and the web client.",
        url: `${SITE_ORIGIN}${CHANGELOG_URL}`,
      },
      renderToStaticMarkup(
        <ChangelogPage
          manifest={manifest}
          releases={__ARGUS_RELEASES__}
          now={new Date()}
        />,
      ),
      assets,
    ),
  });

  return out;
}
