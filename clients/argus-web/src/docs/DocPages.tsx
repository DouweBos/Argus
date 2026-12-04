import { Icons } from "@argus/peacock";
import { DocsShell } from "./DocsShell";
import { type DocsManifest, docPath, type TocEntry } from "./markdown";
import styles from "./Docs.module.css";

type ManifestPage = DocsManifest["categories"][number]["pages"][number];

export function DocsIndex({ manifest }: { manifest: DocsManifest }) {
  return (
    <DocsShell manifest={manifest} active={null}>
      <header className={styles.pageHeader}>
        <p className={styles.eyebrow}>Documentation</p>
        <h1 className={styles.title}>Argus docs</h1>
        <p className={styles.summary}>
          How to set Argus up and what it supports: sessions and worktrees,
          agents, devices, remote control, automations, every setting and the
          full telemetry catalog. Generated from the docs in the Argus
          repository, so they ship with the code they describe.
        </p>
      </header>
      {manifest.categories.map((category) => (
        <section key={category.id} className={styles.category}>
          <h2 className={styles.categoryTitle}>{category.label}</h2>
          <ul className={styles.cards}>
            {category.pages.map((page) => (
              <li key={page.slug}>
                <a className={styles.card} href={docPath(page.slug)}>
                  <span className={styles.cardTitle}>
                    {page.title}
                    <Icons.ArrowForwardIcon size={11} />
                  </span>
                  <span className={styles.cardSummary}>{page.summary}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </DocsShell>
  );
}

export function DocArticle({
  manifest,
  page,
  category,
  bodyHtml,
  toc,
}: {
  manifest: DocsManifest;
  page: ManifestPage;
  category: string;
  bodyHtml: string;
  toc: TocEntry[];
}) {
  const flat = manifest.categories.flatMap((c) => c.pages);
  const at = flat.findIndex((p) => p.slug === page.slug);
  const prev = flat[at - 1];
  const next = flat[at + 1];

  return (
    <DocsShell manifest={manifest} active={page.slug}>
      <div className={styles.columns}>
        <article className={styles.article}>
          <header className={styles.pageHeader}>
            <p className={styles.eyebrow}>{category}</p>
            <h1 className={styles.title}>{page.title}</h1>
            <p className={styles.summary}>{page.summary}</p>
          </header>
          {/* Rendered from the repo's own markdown by Peacock's Markdown at build time. */}
          <div dangerouslySetInnerHTML={{ __html: bodyHtml }} />
          <nav className={styles.pager} aria-label="More docs">
            {prev && (
              <a className={styles.pagerLink} href={docPath(prev.slug)}>
                <span className={styles.pagerHint}>
                  <Icons.ArrowBackIcon size={11} />
                  Previous
                </span>
                {prev.title}
              </a>
            )}
            {next && (
              <a
                className={`${styles.pagerLink} ${styles.pagerNext}`}
                href={docPath(next.slug)}
              >
                <span className={styles.pagerHint}>
                  Next
                  <Icons.ArrowForwardIcon size={11} />
                </span>
                {next.title}
              </a>
            )}
          </nav>
        </article>
        {toc.length > 1 && (
          <aside className={styles.toc}>
            <div className={styles.tocInner}>
              <p className={styles.navLabel}>On this page</p>
              <ul className={styles.tocList}>
                {toc.map((entry) => (
                  <li key={entry.id}>
                    <a href={`#${entry.id}`}>{entry.title}</a>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </DocsShell>
  );
}
