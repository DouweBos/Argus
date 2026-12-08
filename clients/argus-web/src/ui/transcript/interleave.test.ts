import { describe, expect, it } from "vitest";
import type { RemoteMessage } from "../../lib/protocol";
import { interleaveByTime } from "./interleave";

const msg = (id: string, timestamp?: number): RemoteMessage => ({
  id,
  role: "assistant",
  text_blocks: [id],
  tool_calls: [],
  timestamp,
});

describe("interleaveByTime", () => {
  const anchors = [
    { ...msg("a5"), timestamp: 5 },
    { ...msg("a25"), timestamp: 25 },
    { ...msg("a99"), timestamp: 99 },
  ];

  it("slots anchors in by time", () => {
    const merged = interleaveByTime([msg("m10", 10), msg("m20", 20), msg("m30", 30)], anchors, true);
    expect(merged.map((m) => m.id)).toEqual(["a5", "m10", "m20", "a25", "m30", "a99"]);
  });

  it("holds anchors older than the loaded page back while older pages remain", () => {
    const merged = interleaveByTime([msg("m10", 10), msg("m30", 30)], anchors, false);
    expect(merged.map((m) => m.id)).toEqual(["m10", "a25", "m30", "a99"]);
  });

  it("is just the anchors in an empty chat", () => {
    expect(interleaveByTime([], anchors, false).map((m) => m.id)).toEqual(["a5", "a25", "a99"]);
  });

  it("goes after a message from the same moment", () => {
    const merged = interleaveByTime([msg("m25", 25)], [anchors[1]], true);
    expect(merged.map((m) => m.id)).toEqual(["m25", "a25"]);
  });

  it("keeps an untimed message where it is", () => {
    const merged = interleaveByTime([msg("m10", 10), msg("pending"), msg("m30", 30)], anchors, true);
    expect(merged.map((m) => m.id)).toEqual(["a5", "m10", "pending", "a25", "m30", "a99"]);
  });
});
