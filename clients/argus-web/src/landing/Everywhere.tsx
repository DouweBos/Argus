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
    body: "A native SwiftUI app around a Node host. It runs the agents, worktrees, node-pty terminals, the embedded browser, simulators and emulators.",
    link: { label: "Download for Mac", href: DOWNLOAD_URL },
  },
  {
    icon: <Icons.SimulatorIcon size={18} />,
    title: "iPhone and Android",
    body: "Native clients. Follow a transcript, answer an agent's question, approve a tool call or start a session. Push notifications when an agent needs input.",
  },
  {
    icon: <Icons.WebIcon size={18} />,
    title: "Web",
    body: "Chrome, Edge, Firefox or Safari, nothing to install. Sign in with your Argus account and connect to any of your computers through its tunnel.",
    link: { label: "Open Argus in your browser", href: APP_URL },
  },
];

export function Everywhere() {
  return (
    <section className={styles.section} id="clients">
      <div className={styles.container}>
        <p className={styles.eyebrow}>Clients</p>
        <h2 className={styles.sectionTitle}>One host, four clients</h2>
        <p className={styles.sectionBody}>
          The host runs on your Mac. The iPhone, Android and web clients connect
          to it, so you can check on a session without sitting at your desk.
        </p>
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
