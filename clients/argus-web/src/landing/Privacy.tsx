import { Icons } from "@argus/peacock";
import styles from "./Landing.module.css";

const POINTS = [
  {
    title: "Non-extractable keys",
    body: "The browser's device keys are non-extractable WebCrypto keys in IndexedDB, scoped to argus.houwert.dev. Page scripts can use them but never read them.",
  },
  {
    title: "Ciphertext in transit",
    body: "Clients talk to the host over Noise. The account service and the tunnel relay bytes they can't decrypt.",
  },
  {
    title: "Browsers can only revoke",
    body: "A browser can rename and remove devices, but never approve one or create an account. Each computer verifies that itself.",
  },
];

export function Privacy() {
  return (
    <section className={styles.section} id="privacy">
      <div className={styles.container}>
        <p className={styles.eyebrow}>Security</p>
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
