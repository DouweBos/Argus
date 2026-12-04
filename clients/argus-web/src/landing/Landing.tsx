import { Icons } from "@argus/peacock";
import { Everywhere } from "./Everywhere";
import { Features } from "./Features";
import { Hero } from "./Hero";
import { Huddles } from "./Huddles";
import {
  APP_URL,
  DOCS_URL,
  DOWNLOAD_URL,
  HOUWERT_URL,
  PRODUCT_URL,
  REPO_URL,
} from "./links";
import { Privacy } from "./Privacy";
import { Runners } from "./Runners";
import { Source } from "./Source";
import { Steps } from "./Steps";
import styles from "./Landing.module.css";

const NAV = [
  { href: "#clients", label: "Remote control" },
  { href: "#huddles", label: "Huddles" },
  { href: "#runners", label: "Runners" },
  { href: "#privacy", label: "Security" },
  { href: DOCS_URL, label: "Docs" },
  { href: REPO_URL, label: "GitHub" },
];

/** argus.houwert.dev before the app: what Argus is, how to get it, the way into the web app. */
export function Landing() {
  return (
    <div className={styles.page}>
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

      <main>
        <Hero />
        <Everywhere />
        <Features />
        <Huddles />
        <Runners />
        <Steps />
        <Privacy />
        <Source />
        <section className={styles.closing}>
          <div className={styles.container}>
            <h2 className={styles.closingTitle}>Get Argus</h2>
            <p className={styles.closingBody}>
              Free and MIT licensed. Runs on your own Claude Code, Codex or
              other agent subscription.
            </p>
            <div className={styles.ctas}>
              <a className={styles.ctaPrimary} href={DOWNLOAD_URL}>
                <Icons.DownloadIcon size={16} />
                Download for Mac
              </a>
              <a className={styles.ctaSecondary} href={APP_URL}>
                <Icons.WebIcon size={16} />
                Open Argus in your browser
              </a>
            </div>
          </div>
        </section>
      </main>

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
            <a href={PRODUCT_URL}>About</a>
            <a href={DOCS_URL}>Docs</a>
            <a href={REPO_URL}>GitHub</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
