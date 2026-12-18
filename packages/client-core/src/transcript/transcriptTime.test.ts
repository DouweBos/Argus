import type { RemoteMessage } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  dayLabel,
  hasThirdParty,
  localDayOf,
  messageSenderName,
  messageTimeLabel,
  messageTimeTooltip,
  type TimelineItem,
  timelineItemOf,
  transcriptTimeline,
} from "./transcriptTime";

// Same cases as ArgusCore's TranscriptTimeTests and the Android twin (plan/transcript-time.md).
const zone = "America/New_York";
const fmt = { locale: "en-US", timeZone: zone };
const min = 60_000;
// 2026-12-14 10:00 in New York.
const base = Date.UTC(2026, 11, 14, 15, 0);

const agent = (id: string, timestamp?: number): TimelineItem => ({
  kind: "message",
  id,
  sender: "agent",
  timestamp,
});
const user = (id: string, timestamp?: number): TimelineItem => ({
  kind: "message",
  id,
  sender: "user:",
  timestamp,
});
const marks = (items: TimelineItem[]) => transcriptTimeline(items, zone).marks;
// Intl puts a narrow no-break space before AM/PM.
const plain = (s: string) => s.replace(/\s/g, " ");

describe("transcriptTimeline", () => {
  it("puts a divider before the first message of each day only", () => {
    const m = marks([
      user("a", base - 24 * 60 * min),
      agent("b", base - 24 * 60 * min + min),
      user("c", base),
      agent("d", base + min),
    ]);
    expect(m.get("a")?.day).toEqual({ year: 2026, month: 12, day: 13 });
    expect(m.get("b")?.day).toBeUndefined();
    expect(m.get("c")?.day).toEqual({ year: 2026, month: 12, day: 14 });
    expect(m.get("d")?.day).toBeUndefined();
  });

  it("continues a run for a reply 3 minutes after the one before it", () => {
    const m = marks([agent("a", base), agent("b", base + 3 * min)]);
    expect(m.get("a")?.header).toBe(true);
    expect(m.get("b")?.header).toBe(false);
  });

  it("starts a run for a reply 5 minutes or more after the one before it", () => {
    const m = marks([agent("a", base), agent("b", base + 5 * min)]);
    expect(m.get("b")?.header).toBe(true);
  });

  it("starts a run for a different sender within a minute", () => {
    const m = marks([user("a", base), agent("b", base + 30_000)]);
    expect(m.get("b")?.header).toBe(true);
  });

  it("lets an undated message join the run before it", () => {
    const m = marks([agent("a", base), agent("b"), agent("c", base + 4 * min)]);
    expect(m.get("b")).toEqual({ header: false });
    expect(m.get("c")?.header).toBe(false);
  });

  it("ignores activity between two messages", () => {
    const m = marks([
      agent("a", base),
      { kind: "activity", id: "tools" },
      agent("b", base + 2 * min),
    ]);
    expect(m.has("tools")).toBe(false);
    expect(m.get("b")?.header).toBe(false);
  });

  it("ends a run at a day divider", () => {
    // 23:59:30 and 00:00:30 in New York.
    const late = Date.UTC(2026, 11, 15, 4, 59, 30);
    const m = marks([agent("a", late), agent("b", late + min)]);
    expect(m.get("b")).toEqual({
      day: { year: 2026, month: 12, day: 15 },
      header: true,
    });
  });

  it("starts a day at a dated marker, never a run", () => {
    const m = marks([
      agent("a", base - 24 * 60 * min),
      { kind: "marker", id: "wake", timestamp: base },
      agent("b", base + min),
    ]);
    expect(m.get("wake")).toEqual({
      day: { year: 2026, month: 12, day: 14 },
      header: false,
    });
    expect(m.get("b")).toEqual({ header: true });
  });
});

describe("labels", () => {
  const now = base;

  it("names today, yesterday, this year's and last year's days", () => {
    expect(dayLabel(localDayOf(now, zone), now, fmt)).toBe("Today");
    expect(dayLabel({ year: 2026, month: 12, day: 13 }, now, fmt)).toBe(
      "Yesterday",
    );
    expect(dayLabel({ year: 2026, month: 12, day: 5 }, now, fmt)).toBe(
      "Saturday, December 5",
    );
    expect(dayLabel({ year: 2025, month: 10, day: 22 }, now, fmt)).toBe(
      "Wednesday, October 22, 2025",
    );
  });

  it("turns Today into Yesterday when now moves a day on", () => {
    const day = localDayOf(base, zone);
    expect(dayLabel(day, base, fmt)).toBe("Today");
    expect(dayLabel(day, base + 24 * 60 * min, fmt)).toBe("Yesterday");
  });

  it("formats a message's time and its tooltip", () => {
    const at = Date.UTC(2026, 11, 5, 11, 15); // 6:15 AM in New York
    expect(plain(messageTimeLabel(at, fmt))).toBe("6:15 AM");
    expect(plain(messageTimeTooltip(at, fmt))).toBe(
      "Saturday, December 5, 2026 at 6:15 AM",
    );
    expect(messageTimeLabel(at, { locale: "en-GB", timeZone: zone })).toBe(
      "06:15",
    );
  });
});

describe("timelineItemOf", () => {
  const msg = (over: Partial<RemoteMessage>): RemoteMessage => ({
    id: "m",
    role: "assistant",
    text_blocks: ["hi"],
    tool_calls: [],
    timestamp: 1,
    ...over,
  });

  it("classifies messages, markers and activity", () => {
    expect(timelineItemOf(msg({}))).toEqual({
      kind: "message",
      id: "m",
      sender: "agent",
      timestamp: 1,
    });
    expect(timelineItemOf(msg({ role: "user", author: "Sam" }))).toMatchObject({
      sender: "user:Sam",
    });
    expect(timelineItemOf(msg({ wake: { reason: "agent" } })).kind).toBe(
      "marker",
    );
    expect(timelineItemOf(msg({ role: "system" })).kind).toBe("marker");
    expect(timelineItemOf(msg({ text_blocks: [] })).kind).toBe("activity");
  });

  it("names the sender", () => {
    expect(messageSenderName(msg({ role: "user" }), "Disk Janitor")).toBe(
      "You",
    );
    expect(
      messageSenderName(msg({ role: "user", author: "Sam" }), "Disk Janitor"),
    ).toBe("Sam");
    expect(messageSenderName(msg({}), "Disk Janitor")).toBe("Disk Janitor");
  });

  it("hides names with only the engineer and the agent", () => {
    expect(hasThirdParty([msg({ role: "user" }), msg({})])).toBe(false);
    // Argus's own prompts, like a blueprint's, aren't someone else.
    expect(
      hasThirdParty([msg({ role: "user", author: "Blueprint" }), msg({})]),
    ).toBe(false);
    // A spawn prompt or an MCP send with no known agent behind it isn't someone else.
    expect(
      hasThirdParty([
        msg({
          role: "system",
          source: { kind: "mcp", tool: "spawn_agent", parent_agent_id: "p" },
        }),
        msg({
          role: "system",
          source: { kind: "mcp", tool: "send_agent_message" },
        }),
      ]),
    ).toBe(false);
  });

  it("shows names once a guest or another agent has written", () => {
    expect(hasThirdParty([msg({}), msg({ role: "user", author: "Sam" })])).toBe(
      true,
    );
    expect(
      hasThirdParty([
        msg({
          role: "system",
          source: {
            kind: "mcp",
            tool: "send_agent_message",
            parent_label: "Fix login",
          },
        }),
      ]),
    ).toBe(true);
  });
});
