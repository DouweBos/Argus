import type { Automation } from "../../automation/models";
import { describe, expect, it } from "vitest";
import { featureMentionEvents } from "./featureMentions";

function automation(
  on: string[],
  terms: string[],
  endedAt: number | null = null,
): Automation {
  return {
    id: "a1",
    enabled: true,
    trigger: {
      kind: "signal",
      on,
      labels: [],
      fire: "daily",
      max_runs_per_hour: 4,
    },
    follows: [
      {
        id: "f1",
        kind: "pull_request",
        url: "https://github.com/acme/app/pull/12",
        title: "Apple Pay",
        reason: "Added by you",
        feature_terms: terms,
        parent_id: null,
        via: null,
        added_at: 0,
        ends_at: null,
        ended_at: endedAt,
        unreachable: null,
        ref: {},
      },
    ],
  } as unknown as Automation;
}

const message = {
  teamId: "T",
  channel: "C",
  user: "U",
  text: "Apple Pay failed for me",
  ts: "1700000000.000100",
};

describe("feature mentions", () => {
  it("fires for a followed PR's terms when the trigger wants it", () => {
    const [hit] = featureMentionEvents(
      message,
      [automation(["feature_mentioned"], ["apple pay"])],
      1,
    );
    expect(hit).toMatchObject({
      automationId: "a1",
      event: { origin: "follow", kind: "feature_mentioned" },
    });
  });

  it("stays quiet without the event, the term or an active follow", () => {
    expect(
      featureMentionEvents(
        message,
        [automation(["pr_comment"], ["apple pay"])],
        1,
      ),
    ).toEqual([]);
    expect(
      featureMentionEvents(
        message,
        [automation(["feature_mentioned"], ["checkout"])],
        1,
      ),
    ).toEqual([]);
    expect(
      featureMentionEvents(
        message,
        [automation(["feature_mentioned"], ["apple pay"], 5)],
        1,
      ),
    ).toEqual([]);
  });
});
