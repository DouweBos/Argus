import styles from "./Landing.module.css";

export interface ShotPair {
  dark: string;
  light: string;
  width: number;
  height: number;
}

/** A real screenshot in both themes; CSS shows the one matching the page. */
export function Shot({
  shot,
  alt,
  eager = false,
}: {
  shot: ShotPair;
  alt: string;
  eager?: boolean;
}) {
  const loading = eager ? "eager" : "lazy";

  return (
    <figure className={styles.shot}>
      <img
        className={styles.shotDark}
        src={shot.dark}
        width={shot.width}
        height={shot.height}
        alt={alt}
        loading={loading}
      />
      <img
        className={styles.shotLight}
        src={shot.light}
        width={shot.width}
        height={shot.height}
        alt={alt}
        loading={loading}
      />
    </figure>
  );
}
