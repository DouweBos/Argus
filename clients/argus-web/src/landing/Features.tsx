import { Shot, type ShotPair } from "./Shot";
import { SHOTS } from "./shots";
import styles from "./Landing.module.css";

interface Feature {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  shot: ShotPair;
  alt: string;
}

const FEATURES: Feature[] = [
  {
    id: "parallel",
    eyebrow: "Parallel",
    title: "Five ideas at once, none waiting their turn",
    body: "Each agent gets a fresh worktree and a device of its own the moment it starts. No stashing, no branch juggling, and the slow one never holds up the rest.",
    shot: SHOTS.flock,
    alt: "Five agents in Argus, each on its own branch and session, three running and one waiting for input",
  },
  {
    id: "review",
    eyebrow: "Review",
    title: "Review it like you wrote it",
    body: "A full git client per session: file list, unified or split diff, hunk-level staging. Accept what works, discard the rest, commit without leaving the app.",
    shot: SHOTS.review,
    alt: "A session's changes in Argus: three changed files and a diff with hunks to stage or discard",
  },
  {
    id: "remote",
    eyebrow: "Remote",
    title: "Reach your Mac from anywhere, end to end encrypted",
    body: "Your local network, Tailscale and a managed tunnel run side by side. Every connection is encrypted between your device and your computer, so a tunnel only ever carries ciphertext.",
    shot: SHOTS.remote,
    alt: "Argus's remote access settings: the local network, Tailscale and managed tunnel routes",
  },
];

export function Features() {
  return (
    <>
      {FEATURES.map((feature) => (
        <section key={feature.id} className={styles.section} id={feature.id}>
          <div className={styles.container}>
            <p className={styles.eyebrow}>{feature.eyebrow}</p>
            <h2 className={styles.sectionTitle}>{feature.title}</h2>
            <p className={styles.sectionBody}>{feature.body}</p>
            <Shot shot={feature.shot} alt={feature.alt} />
          </div>
        </section>
      ))}
    </>
  );
}
