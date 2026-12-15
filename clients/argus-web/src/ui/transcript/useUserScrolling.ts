/**
 * Whether the user is scrolling `scroller`: wheel, touch, keys or a
 * scrollbar drag, until `idleMs` pass without one. Scrolls the app makes itself
 * (following a reply, jumping to the bottom) don't count.
 */

import { useEffect, useState } from "react";

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

/** The nearest ancestor that scrolls vertically. */
export function scrollerOf(node: HTMLElement): HTMLElement | null {
  for (let el = node.parentElement; el; el = el.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY)) {
      return el;
    }
  }

  return null;
}

export function useUserScrolling(scroller: HTMLElement | null, idleMs = 2000): boolean {
  const [scrolling, setScrolling] = useState(false);

  useEffect(() => {
    if (!scroller) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const touch = () => {
      setScrolling(true);
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        setScrolling(false);
      }, idleMs);
    };
    // Momentum and smooth scrolls keep going after the input that started them.
    const onScroll = () => {
      if (timer !== undefined) {
        touch();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key)) {
        touch();
      }
    };
    // A press on the scroller itself, not its content, is its scrollbar.
    const onPointer = (e: PointerEvent) => {
      if (e.target === scroller) {
        touch();
      }
    };
    const opts = { passive: true };
    scroller.addEventListener("wheel", touch, opts);
    scroller.addEventListener("touchmove", touch, opts);
    scroller.addEventListener("keydown", onKey);
    scroller.addEventListener("pointerdown", onPointer);
    scroller.addEventListener("scroll", onScroll, opts);

    return () => {
      clearTimeout(timer);
      scroller.removeEventListener("wheel", touch);
      scroller.removeEventListener("touchmove", touch);
      scroller.removeEventListener("keydown", onKey);
      scroller.removeEventListener("pointerdown", onPointer);
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [scroller, idleMs]);

  return scrolling;
}
