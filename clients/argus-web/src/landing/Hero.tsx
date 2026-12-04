import { Icons } from "@argus/peacock";
import { Cadence } from "./Cadence";
import { APP_URL, DOWNLOAD_URL, REPO_URL } from "./links";
import { Shot } from "./Shot";
import { SHOTS } from "./shots";
import styles from "./Landing.module.css";

export function Hero() {
  return (
    <section className={styles.hero}>
      <div className={styles.container}>
        <div className={styles.heroCopy}>
          <a className={styles.pill} href={REPO_URL}>
            <Icons.CodeIcon size={13} />
            MIT licensed · Source on GitHub
          </a>
          <h1 className={styles.headline}>
            The open-source IDE for{" "}
            <span className={styles.headlineAccent}>
              parallel coding agents.
            </span>
          </h1>
          <p className={styles.lede}>
            Argus runs Claude Code, Codex and other agent CLIs side by side,
            each in its own git worktree with its own terminals, browser, iOS
            simulator or Android emulator. Steer the agents and tap through
            their devices from the iPhone, Android or web app. Free and MIT
            licensed, on your own subscription.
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
          <p className={styles.note}>
            macOS 15 or later on Apple silicon. The browser, iPhone and Android
            apps connect to a Mac running Argus.
          </p>
          <p className={styles.note}>
            Or with Homebrew:{" "}
            <code className={styles.brew}>
              brew install --cask douwebos/tap/argus
            </code>
          </p>
          <Cadence />
        </div>
        <Shot
          shot={SHOTS.agent}
          alt="Argus for Mac: an agent's transcript with a grep, a read, an edit and a passing xcodebuild test run, next to the iPhone simulator it is testing on"
          eager
        />
      </div>
    </section>
  );
}
