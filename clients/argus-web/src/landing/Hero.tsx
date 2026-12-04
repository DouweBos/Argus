import { Icons } from "@argus/peacock";
import { APP_URL, DOWNLOAD_URL } from "./links";
import { Shot } from "./Shot";
import { SHOTS } from "./shots";
import styles from "./Landing.module.css";

export function Hero() {
  return (
    <section className={styles.hero}>
      <div className={styles.container}>
        <div className={styles.heroCopy}>
          <span className={styles.pill}>
            <Icons.SparklesIcon size={13} />
            Open source · Mac, iPhone, Android and the web
          </span>
          <h1 className={styles.headline}>
            Run a flock of agents.{" "}
            <span className={styles.headlineAccent}>Watch every one.</span>
          </h1>
          <p className={styles.lede}>
            Argus gives every Claude Code agent its own git worktree and its own
            browser, iOS simulator or Android emulator, then lets it click, tap
            and type through the app it just built. Run five at once, watch them
            work, review the diffs and merge what survives. From your Mac, your
            phone, or any browser.
          </p>
          <div className={styles.ctas}>
            <a className={styles.ctaPrimary} href={APP_URL}>
              <Icons.WebIcon size={16} />
              Open Argus in your browser
            </a>
            <a className={styles.ctaSecondary} href={DOWNLOAD_URL}>
              <Icons.DownloadIcon size={16} />
              Download for Mac
            </a>
          </div>
          <p className={styles.note}>
            Free and MIT licensed. The Mac app runs your agents on Apple
            silicon with your own Claude Code subscription or API key; the
            browser opens the computers on your Argus account.
          </p>
        </div>
        <Shot
          shot={SHOTS.agent}
          alt="Argus for Mac: an agent reads code, edits it and runs the tests, live in its own tab"
          eager
        />
      </div>
    </section>
  );
}
