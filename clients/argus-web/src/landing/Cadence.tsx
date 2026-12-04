import { Icons, StatusBulb } from "@argus/peacock";
import { formatReleaseDate } from "../changelog/releases";
import { CHANGELOG_URL } from "./links";
import styles from "./Cadence.module.css";

/** How often Argus ships, counted from the changelog when the site was built. */
export function Cadence() {
  const { count, days, latest } = __ARGUS_CADENCE__;
  if (!latest) {
    return null;
  }
  const summary =
    count > 1
      ? `${count} releases in the last ${days} days`
      : latest.date
        ? `v${latest.version} shipped ${formatReleaseDate(latest.date, "short")}`
        : `v${latest.version} is out`;

  return (
    <a className={styles.cadence} href={CHANGELOG_URL}>
      <StatusBulb tone="success" size="sm" aria-hidden />
      <span>{summary}</span>
      <span className={styles.link}>
        See the changelog
        <Icons.ArrowForwardIcon size={11} />
      </span>
    </a>
  );
}
