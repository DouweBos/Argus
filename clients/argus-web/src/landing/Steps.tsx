import { Icons } from "@argus/peacock";
import { APP_URL, BROWSER_DOCS_URL } from "./links";
import styles from "./Landing.module.css";

const STEPS = [
  {
    title: "Sign in",
    body: "With the Argus account you use in the Mac or iPhone app.",
  },
  {
    title: "Approve this browser",
    body: "From your iPhone or the Mac app, after checking both screens show the same six-digit code.",
  },
  {
    title: "Pick a computer",
    body: "The browser connects through that computer's tunnel and shows its projects, agents and devices.",
  },
];

export function Steps() {
  return (
    <section className={styles.section} id="browser">
      <div className={styles.container}>
        <p className={styles.eyebrow}>In the browser</p>
        <h2 className={styles.sectionTitle}>Three steps to your computers</h2>
        <ol className={styles.steps}>
          {STEPS.map((step, i) => (
            <li key={step.title} className={styles.step}>
              <span className={styles.stepNumber}>{i + 1}</span>
              <div>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p className={styles.stepBody}>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className={styles.sectionNote}>
          A browser can&apos;t start an account: sign in on the iPhone or Mac
          app first. <a href={BROWSER_DOCS_URL}>How the browser works</a>
        </p>
        <div className={styles.ctas}>
          <a className={styles.ctaPrimary} href={APP_URL}>
            <Icons.WebIcon size={16} />
            Open Argus in your browser
          </a>
        </div>
      </div>
    </section>
  );
}
