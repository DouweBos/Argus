import { Icons } from "@argus/peacock";
import styles from "./Landing.module.css";

const POINTS = [
  {
    title: "Keys that stay in this browser",
    body: "The browser's keys are made so the page can use them but never read them out, and they live in storage that belongs to argus.houwert.dev alone.",
  },
  {
    title: "Only ciphertext in between",
    body: "The browser talks to your computer over an end-to-end encrypted channel. The account service and the tunnel never see what you send.",
  },
  {
    title: "A browser can only take trust away",
    body: "It can rename and remove devices, but never approve a new one or start an account. Every computer checks that for itself.",
  },
];

export function Privacy() {
  return (
    <section className={styles.section} id="privacy">
      <div className={styles.container}>
        <p className={styles.eyebrow}>Privacy</p>
        <h2 className={styles.sectionTitle}>Your machines, your keys</h2>
        <ul className={styles.places}>
          {POINTS.map((point) => (
            <li key={point.title} className={styles.place}>
              <span className={styles.placeIcon}>
                <Icons.LockIcon size={16} />
              </span>
              <h3 className={styles.placeTitle}>{point.title}</h3>
              <p className={styles.placeBody}>{point.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
