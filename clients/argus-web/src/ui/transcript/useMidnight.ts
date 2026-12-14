import { useEffect, useState } from "react";
import { nextLocalMidnight } from "@argus/client-core";

/** The time, refreshed at each local midnight so "Today" turns into "Yesterday" without a reload. */
export function useMidnight(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // A sleeping laptop fires the timer late; the label is right once it does.
    const id = setTimeout(() => setNow(Date.now()), nextLocalMidnight(now) - Date.now() + 1000);

    return () => clearTimeout(id);
  }, [now]);

  return now;
}
