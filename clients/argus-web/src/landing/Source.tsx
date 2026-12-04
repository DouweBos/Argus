import { CodeBlock, Icons } from "@argus/peacock";
import { REPO_URL } from "./links";
import styles from "./Landing.module.css";

const BUILD = `git clone https://github.com/DouweBos/Argus.git && cd Argus
mise install && pnpm install
pnpm dev:host`;

export function Source() {
  return (
    <section className={styles.section} id="source">
      <div className={styles.container}>
        <p className={styles.eyebrow}>Open source</p>
        <h2 className={styles.sectionTitle}>Free and MIT licensed</h2>
        <p className={styles.sectionBody}>
          The Mac app, the Node host, the iPhone, Android and web clients and the
          design system live in one public repository. Read the code, file an
          issue or build it yourself.
        </p>
        <div className={styles.snippet}>
          <CodeBlock code={BUILD} language="sh" tone="surface" />
        </div>
        <a className={styles.textLink} href={REPO_URL}>
          DouweBos/Argus on GitHub
          <Icons.ArrowForwardIcon size={12} />
        </a>
      </div>
    </section>
  );
}
