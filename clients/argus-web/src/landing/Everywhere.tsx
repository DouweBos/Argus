import type { ReactNode } from "react";
import { Icons } from "@argus/peacock";
import { APP_URL, DOWNLOAD_URL } from "./links";
import styles from "./Landing.module.css";

interface Place {
  icon: ReactNode;
  title: string;
  body: string;
  link?: { label: string; href: string };
}

const PLACES: Place[] = [
  {
    icon: <Icons.LaptopIcon size={18} />,
    title: "Argus for Mac",
    body: "Where the agents run. Every session gets a worktree, terminals, a port and a device of its own, with a full git client to review what they made.",
    link: { label: "Download for Mac", href: DOWNLOAD_URL },
  },
  {
    icon: <Icons.SimulatorIcon size={18} />,
    title: "iPhone and Android",
    body: "Check in from your phone: follow an agent, answer its question, approve a prompt or start the next one. Notifications tell you when one needs you.",
  },
  {
    icon: <Icons.WebIcon size={18} />,
    title: "Any browser",
    body: "Chrome, Edge, Firefox or Safari, nothing to install. Sign in with your Argus account and open any computer on it through its tunnel.",
    link: { label: "Open Argus in your browser", href: APP_URL },
  },
];

export function Everywhere() {
  return (
    <section className={styles.section} id="everywhere">
      <div className={styles.container}>
        <p className={styles.eyebrow}>Everywhere you are</p>
        <h2 className={styles.sectionTitle}>
          Your agents keep working. You don&apos;t have to sit with them.
        </h2>
        <ul className={styles.places}>
          {PLACES.map((place) => (
            <li key={place.title} className={styles.place}>
              <span className={styles.placeIcon}>{place.icon}</span>
              <h3 className={styles.placeTitle}>{place.title}</h3>
              <p className={styles.placeBody}>{place.body}</p>
              {place.link && (
                <a className={styles.textLink} href={place.link.href}>
                  {place.link.label}
                  <Icons.ArrowForwardIcon size={12} />
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
