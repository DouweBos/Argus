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
    body: "Native apps. Start and steer agents, answer their questions and approve tool prompts, straight from a notification. Open a simulator or emulator to watch it live and tap through it.",
  },
  {
    icon: <Icons.WebIcon size={18} />,
    title: "Web",
    body: "Chrome, Edge, Firefox or Safari, nothing to install. The same agents and live devices, driven with mouse and keyboard, through your computer's tunnel.",
    link: { label: "Open Argus in your browser", href: APP_URL },
  },
];

export function Everywhere() {
  return (
    <section className={styles.section} id="clients">
      <div className={styles.container}>
        <p className={styles.eyebrow}>Remote control</p>
        <h2 className={styles.sectionTitle}>
          Agents and devices, from your phone or a browser
        </h2>
        <p className={styles.sectionBody}>
          The host runs on your Mac; the iPhone, Android and web apps connect to
          it. Give one the Control grant and it can start agents, message them,
          answer their questions, approve tool prompts and interrupt them.
          Simulators and emulators stream live, and your taps, swipes and
          keystrokes go straight to the device.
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
