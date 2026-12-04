import { Markdown } from "@argus/peacock";
import { DocsShell } from "../docs/DocsShell";
import type { DocsManifest } from "../docs/markdown";
import docs from "../docs/Docs.module.css";
import {
  formatReleaseDate,
  type Release,
  releaseAnchor,
  releaseCadence,
} from "./releases";
import styles from "./Changelog.module.css";

/** argus.houwert.dev/changelog: every production release, inside the docs layout. */
export function ChangelogPage({
  manifest,
  releases,
  now,
}: {
  manifest: DocsManifest;
  releases: readonly Release[];
  now: Date;
}) {
  const { count, days } = releaseCadence(releases, now);

  return (
    <DocsShell manifest={manifest} active="changelog">
      <article className={docs.article}>
        <header className={docs.pageHeader}>
          <p className={docs.eyebrow}>Releases</p>
          <h1 className={docs.title}>Changelog</h1>
          <p className={docs.summary}>
            What changed in every Argus release, newest first.
            {count > 1 && ` ${count} releases in the last ${days} days.`}
          </p>
        </header>
        {releases.map((release) => {
          const anchor = releaseAnchor(release.version);

          return (
            <section key={release.version} className={styles.release}>
              <header className={styles.releaseHeader}>
                <h2 id={anchor} className={styles.version}>
                  <a href={`#${anchor}`}>v{release.version}</a>
                </h2>
                {release.date && (
                  <time className={styles.date} dateTime={release.date}>
                    {formatReleaseDate(release.date)}
                  </time>
                )}
              </header>
              <Markdown
                className={`${docs.prose} ${styles.notes}`}
                text={release.body}
                breaks={false}
              />
            </section>
          );
        })}
      </article>
    </DocsShell>
  );
}
