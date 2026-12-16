import type { TeammateSummary, TeammateThread } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  backgroundRows,
  backgroundRowTime,
  lastRunTone,
  nowParts,
  teammateFooter,
  teammateMessage,
  teammateNextRunAt,
} from "./teammatesList";

const NOW = new Date(2026, 11, 15, 14, 0);
const at = (days: number, hour: number) =>
  new Date(2026, 11, 15 + days, hour, 0).getTime();
const time = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const weekday = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: "short" });

function summary(
  id: string,
  over: Partial<TeammateSummary> = {},
  teammate: Partial<TeammateSummary["teammate"]> = {},
): TeammateSummary {
  return {
    teammate: { id, name: id, handle: id, tagline: "", enabled: true, ...teammate },
    duty_count: 0,
    last_run_at: null,
    has_unread_report: false,
    ...over,
  } as TeammateSummary;
}

const thread = (over: Partial<TeammateThread>) =>
  ({
    title: "Flaky login test",
    surface: "direct",
    main: true,
    last_opened_at: 1,
    failure: null,
    ...over,
  }) as TeammateThread;

const duty = (
  teammate_id: string | null,
  next_run_at: number | null,
  enabled = true,
) => ({ teammate_id, next_run_at, enabled });

describe("teammateFooter", () => {
  const duties = [duty("t1", at(1, 9)), duty("t1", at(2, 9)), duty("t1", at(0, 15), false)];

  it("names the next run of an enabled duty", () => {
    expect(teammateNextRunAt("t1", duties)).toBe(at(1, 9));
    expect(teammateFooter(summary("t1", { duty_count: 3 }), duties, NOW)).toBe(
      `3 duties · next ${weekday(at(1, 9))} at ${time(at(1, 9))}`,
    );
  });

  it("says on a trigger, no duties or paused", () => {
    expect(
      teammateFooter(summary("t2", { duty_count: 1 }), [duty("t2", null)], NOW),
    ).toBe("1 duty · on a trigger");
    expect(teammateFooter(summary("t3"), [], NOW)).toBe("No duties");
    expect(
      teammateFooter(summary("t1", { duty_count: 3 }, { enabled: false }), duties, NOW),
    ).toBe("3 duties · paused");
  });
});

describe("teammateMessage", () => {
  it("says which duty it is working on, or a duty on older hosts", () => {
    expect(
      teammateMessage(summary("t", { working: true, working_duty: "Nightly sweep" })),
    ).toEqual({ text: "Working on Nightly sweep", tone: "working", surface: null });
    expect(teammateMessage(summary("t", { working: true }))?.text).toBe(
      "Working on a duty",
    );
  });

  it("shows a failed turn's reason in warning tone", () => {
    const failure = { kind: "error", reason: "The runner crashed.", at: 1, resets_at: null } as const;
    expect(
      teammateMessage(summary("t", { latest_thread: thread({ failure }) })),
    ).toEqual({ text: "Couldn't finish: The runner crashed.", tone: "warning", surface: null });
  });

  it("shows the last conversation with its surface, none for the app", () => {
    expect(teammateMessage(summary("t", { latest_thread: thread({}) }))).toEqual({
      text: "Flaky login test",
      tone: "plain",
      surface: null,
    });
    expect(
      teammateMessage(
        summary("t", { latest_thread: thread({ main: false, surface: "slack" }) }),
      )?.surface,
    ).toBe("slack");
  });

  it("shows the last message said, either side, not the first", () => {
    expect(
      teammateMessage(
        summary("t", {
          latest_thread: thread({ last_message: "Following #details now; I'll flag regressions." }),
        }),
      )?.text,
    ).toBe("Following #details now; I'll flag regressions.");
  });

  it("leaves the line to the tagline, else says there's no conversation", () => {
    expect(teammateMessage(summary("t", {}, { tagline: "Keeps main green" }))).toBeNull();
    expect(teammateMessage(summary("t"))).toEqual({
      text: "No conversations yet",
      tone: "muted",
      surface: null,
    });
  });
});

describe("nowParts", () => {
  it("is empty when nothing is working, unread or scheduled", () => {
    expect(nowParts([summary("a"), summary("b")], [duty("a", null)], NOW)).toEqual([]);
  });

  it("counts working and unread, and names the next duty of an enabled teammate", () => {
    const parts = nowParts(
      [
        summary("a", { working: true }),
        summary("b", { working: true, has_unread_report: true }),
        summary("c", { has_unread_report: true }, { enabled: false }),
      ],
      [duty("c", at(0, 15)), duty("a", at(1, 9)), duty(null, at(0, 16))],
      NOW,
    );
    expect(parts).toEqual([
      { kind: "working", label: "2 working now", teammateId: "a" },
      { kind: "reports", label: "2 new reports" },
      { kind: "upcoming", label: `next duty ${weekday(at(1, 9))} at ${time(at(1, 9))}` },
    ]);
  });
});

describe("backgroundRows", () => {
  const row = (id: string, next: number | null, last: number | null, enabled = true) => ({
    id,
    enabled,
    next_run_at: next,
    last_run_at: last,
    running: false,
  });

  it("puts the soonest next run first, then the most recently run, at most five", () => {
    const rows = backgroundRows([
      row("ran-old", null, 1),
      row("later", at(2, 9), null),
      row("paused", at(0, 15), 5, false),
      row("soon", at(0, 16), null),
      row("ran-new", null, 9),
      row("extra", null, null),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["soon", "later", "ran-new", "paused", "ran-old"]);
  });

  it("says it is running, else how soon it runs next, else when it last ran", () => {
    expect(backgroundRowTime({ ...row("r", at(0, 16), 1), running: true }, NOW)).toBe("Running");
    expect(backgroundRowTime(row("a", at(0, 16), null), NOW)).toBe("Next in 2h");
    expect(backgroundRowTime(row("b", null, NOW.getTime() - 7_200_000), NOW)).toBe("Ran 2h ago");
    expect(backgroundRowTime(row("c", null, null), NOW)).toBeNull();
  });
});

describe("lastRunTone", () => {
  it("colours the dot by the newest run, idle when it never ran", () => {
    const runs = [
      { automation_id: "a", status: "failed" as const },
      { automation_id: "a", status: "succeeded" as const },
      { automation_id: "b", status: "cancelled" as const },
    ];
    expect(lastRunTone("a", runs)).toBe("error");
    expect(lastRunTone("b", runs)).toBe("idle");
    expect(lastRunTone("c", runs)).toBe("idle");
  });
});
