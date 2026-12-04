import styles from "./TrustedBy.module.css";

const TEAMS = [
  { name: "Plex", className: styles.plex },
  { name: "Reelgood", className: styles.reelgood },
];

/** Teams shipping with Argus, as monochrome wordmarks so they sit on either theme. */
export function TrustedBy() {
  return (
    <section className={styles.band} aria-label="Trusted by">
      <p className={styles.label}>Trusted by</p>
      <ul className={styles.logos}>
        {TEAMS.map((team) => (
          <li key={team.name}>
            <span
              role="img"
              aria-label={team.name}
              className={`${styles.logo} ${team.className}`}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
