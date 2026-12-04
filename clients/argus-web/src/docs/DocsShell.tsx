import { Icons } from "@argus/peacock";
import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "../landing/Chrome";
import { CHANGELOG_URL } from "../landing/links";
import landing from "../landing/Landing.module.css";
import { DOCS_ROOT, type DocsManifest, docPath } from "./markdown";
import styles from "./Docs.module.css";

function DocsNav({
  manifest,
  active,
}: {
  manifest: DocsManifest;
  /** A page's slug, `"changelog"`, or null for the overview. */
  active: string | null;
}) {
  const link = (href: string, label: string, isActive: boolean) => (
    <a
      className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}
      href={href}
      aria-current={isActive ? "page" : undefined}
    >
      {label}
    </a>
  );

  return (
    <nav aria-label="Docs">
      <div className={styles.navGroup}>
        {link(DOCS_ROOT, "Overview", active === null)}
        {link(CHANGELOG_URL, "Changelog", active === "changelog")}
      </div>
      {manifest.categories.map((category) => (
        <div key={category.id} className={styles.navGroup}>
          <p className={styles.navLabel}>{category.label}</p>
          <ul className={styles.navList}>
            {category.pages.map((page) => (
              <li key={page.slug}>
                {link(docPath(page.slug), page.title, page.slug === active)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** A docs page: the site's header and footer around the docs menu and the page. */
export function DocsShell({
  manifest,
  active,
  children,
}: {
  manifest: DocsManifest;
  active: string | null;
  children: ReactNode;
}) {
  return (
    <div className={landing.page}>
      <SiteHeader />
      <div className={styles.shell}>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarInner}>
            <DocsNav manifest={manifest} active={active} />
          </div>
        </aside>
        <main className={styles.main}>
          {/* No script needed: phones get the menu as a disclosure. */}
          <details className={styles.menu}>
            <summary>
              Docs menu
              <Icons.ChevronRightIcon size={10} className={styles.menuChevron} />
            </summary>
            <div className={styles.menuBody}>
              <DocsNav manifest={manifest} active={active} />
            </div>
          </details>
          {children}
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}
