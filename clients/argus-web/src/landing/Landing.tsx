import { Icons } from "@argus/peacock";
import { SiteFooter, SiteHeader } from "./Chrome";
import { Everywhere } from "./Everywhere";
import { Features } from "./Features";
import { Hero } from "./Hero";
import { Huddles } from "./Huddles";
import { APP_URL, DOWNLOAD_URL } from "./links";
import { Privacy } from "./Privacy";
import { Runners } from "./Runners";
import { Source } from "./Source";
import { Steps } from "./Steps";
import { TrustedBy } from "./TrustedBy";
import styles from "./Landing.module.css";

/** argus.houwert.dev before the app: what Argus is, how to get it, the way into the web app. */
export function Landing() {
  return (
    <div className={styles.page}>
      <SiteHeader />

      <main>
        <Hero />
        <TrustedBy />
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

      <SiteFooter />
    </div>
  );
}
