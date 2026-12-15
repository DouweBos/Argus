import {
  type ReactNode,
  type Ref,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import styles from "./DayDivider.module.css";

export interface DayDividerProps {
  /** "Today", "Yesterday", "Saturday, December 5". */
  label: string;
  /**
   * The day's rows. With them, the label sticks to the top of the scroller
   * while they scroll past, and the next day's section pushes it away.
   */
  children?: ReactNode;
  /** Fades the label out while it is pinned away from its own rule; in place it stays. */
  hidePinned?: boolean;
  ref?: Ref<HTMLElement>;
  className?: string;
}

/**
 * A transcript's day divider: a hairline with the day's label on it as a pill.
 * Sticky works because the label is confined to its own day's section.
 */
export function DayDivider({
  label,
  children,
  hidePinned = false,
  ref,
  className,
}: DayDividerProps) {
  const ruleRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const sticky = children !== undefined;

  useLayoutEffect(() => {
    if (!hidePinned || !sticky) {
      return;
    }
    // A sticky label sits on its rule until it pins; any offset means it's stuck to the top.
    const measure = () => {
      const rule = ruleRef.current;
      const head = headRef.current;
      if (rule && head) {
        setPinned(
          head.getBoundingClientRect().top - rule.getBoundingClientRect().top >
            1,
        );
      }
    };
    measure();
    document.addEventListener("scroll", measure, {
      capture: true,
      passive: true,
    });

    return () =>
      document.removeEventListener("scroll", measure, { capture: true });
  }, [hidePinned, sticky]);

  const hidden = hidePinned && pinned;
  const divider = (
    <>
      <div
        ref={ruleRef}
        className={styles.rule}
        role="separator"
        aria-label={label}
      />
      <div
        ref={headRef}
        className={[styles.head, hidden && styles.hidden]
          .filter(Boolean)
          .join(" ")}
        data-pinned-hidden={hidden || undefined}
      >
        <span className={styles.pill}>{label}</span>
      </div>
    </>
  );
  if (!sticky) {
    return (
      <div
        ref={ref as Ref<HTMLDivElement>}
        className={[styles.plain, className].filter(Boolean).join(" ")}
      >
        {divider}
      </div>
    );
  }

  return (
    <section
      ref={ref}
      aria-label={label}
      className={[styles.section, className].filter(Boolean).join(" ")}
    >
      {divider}
      {children}
    </section>
  );
}
