/** A transcript's rows grouped by day, each day under its sticky divider. */

import { Fragment, type ReactNode } from "react";
import {
  dayKey,
  dayLabel,
  type LocalDay,
  type TimelineItem,
} from "@argus/client-core";
import { DayDivider } from "@argus/peacock";
import type { RemoteMessage } from "../../lib/protocol";
import { useMidnight } from "./useMidnight";

export interface DayRow {
  key: string;
  /** Set on the first row of a day. */
  day?: LocalDay;
  node: ReactNode;
}

interface Group {
  key: string;
  day?: LocalDay;
  rows: DayRow[];
}

function groupByDay(rows: DayRow[]): Group[] {
  const groups: Group[] = [];
  const seen = new Map<string, number>();
  for (const row of rows) {
    if (row.day) {
      const key = dayKey(row.day);
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      groups.push({ key: n === 0 ? key : `${key}#${n}`, day: row.day, rows: [row] });
    } else if (groups.length > 0) {
      groups[groups.length - 1].rows.push(row);
    } else {
      groups.push({ key: "undated", rows: [row] });
    }
  }

  return groups;
}

export function DayRows({ rows }: { rows: DayRow[] }) {
  const now = useMidnight();

  return (
    <>
      {groupByDay(rows).map((group) => {
        const children = group.rows.map((r) => <Fragment key={r.key}>{r.node}</Fragment>);

        return group.day ? (
          <DayDivider key={group.key} label={dayLabel(group.day, now)}>
            {children}
          </DayDivider>
        ) : (
          <Fragment key={group.key}>{children}</Fragment>
        );
      })}
    </>
  );
}

/** What a row is to the timeline: its message's own part, unless the transcript says otherwise. */
export type TimelineItemOf = (msg: RemoteMessage) => TimelineItem;
