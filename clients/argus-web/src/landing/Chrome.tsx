import { Icons } from "@argus/peacock";
import {
  APP_URL,
  CHANGELOG_URL,
  DOCS_URL,
  HOUWERT_URL,
  REPO_URL,
} from "./links";
import styles from "./Landing.module.css";

// Root-relative anchors, so the same header works on the docs pages.
const NAV = [
  { href: "/#clients", label: "Remote control" },
  { href: "/#huddles", label: "Huddles" },
  { href: "/#runners", label: "Runners" },
  { href: "/#privacy", label: "Security" },
  { href: DOCS_URL, label: "Docs" },
  { href: CHANGELOG_URL, label: "Changelog" },
  { href: REPO_URL, label: "GitHub" },
];

/** argus.houwert.dev's header, shared by the landing page and the docs. */
export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <a className={styles.brand} href="/" aria-label="Argus">
          <Icons.ArgusMark size={24} />
          <span className={styles.wordmark}>Argus</span>
        </a>
        <nav className={styles.nav}>
          {NAV.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </nav>
        <a className={styles.headerCta} href={APP_URL}>
          Open Argus
        </a>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <span className={styles.footerBrand}>
          <Icons.ArgusMark size={18} />
          Argus
        </span>
        <span>
          MIT licensed · Built by Douwe Bos ·{" "}
          <a href={HOUWERT_URL}>houwert.dev</a>
        </span>
        <span className={styles.footerLinks}>
          <a href={DOCS_URL}>Docs</a>
          <a href={CHANGELOG_URL}>Changelog</a>
          <a href={REPO_URL}>GitHub</a>
        </span>
      </div>
    </footer>
  );
}
