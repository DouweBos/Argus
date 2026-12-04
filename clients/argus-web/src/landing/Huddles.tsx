import { Icons } from "@argus/peacock";
import { Shot } from "./Shot";
import { SHOTS } from "./shots";
import styles from "./Landing.module.css";

const POINTS = [
  {
    title: "Scoped to one agent and one device",
    body: "The guest's grant covers the agent and device you shared and ends with the huddle. Your other projects, sessions and automations stay out of view.",
  },
  {
    title: "Who is typing, who is driving",
    body: "Everyone sees who is typing to the agent, who is driving the device and whose taps it is refusing.",
  },
  {
    title: "A side chat the agent never sees",
    body: "For the people in the room. It isn't in the transcript or the agent's context, and it lives in memory until the huddle ends.",
  },
];

export function Huddles() {
  return (
    <section className={styles.section} id="huddles">
      <div className={styles.container}>
        <p className={styles.eyebrow}>Huddles</p>
        <h2 className={styles.sectionTitle}>
          Share one agent and one device with a link
        </h2>
        <p className={styles.sectionBody}>
          Start a huddle on a session and send the link. Guests open it in a
          browser and, once you allow them in, read the whole conversation,
          message the agent, answer its tool prompts and drive the shared
          simulator alongside you. They connect to your Mac over the same
          end-to-end encrypted channel as your own devices.
        </p>
        <Shot
          shot={SHOTS.huddle}
          alt="Argus for Mac asking whether Nadia may join a huddle, with Allow and Deny, above the shared agent's transcript and the iPhone simulator"
        />
        <ul className={`${styles.places} ${styles.afterShot}`}>
          {POINTS.map((point) => (
            <li key={point.title} className={styles.place}>
              <span className={styles.placeIcon}>
                <Icons.GuestsIcon size={16} />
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
