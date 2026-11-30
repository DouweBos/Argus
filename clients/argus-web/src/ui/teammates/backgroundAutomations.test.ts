import type { RemoteAutomation } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  backgroundAutomationsSubtitle,
  standaloneAutomations,
} from "./backgroundAutomations";

const scheduled = { trigger_kind: "schedule" } as RemoteAutomation;
const manual = { trigger_kind: "manual" } as RemoteAutomation;

describe("backgroundAutomationsSubtitle", () => {
  it("words each mix of scheduled and other automations", () => {
    expect(backgroundAutomationsSubtitle([])).toBe(
      "Playbooks on a clock, no teammate needed",
    );
    expect(
      backgroundAutomationsSubtitle([scheduled, scheduled, scheduled]),
    ).toBe("3 on a schedule");
    expect(
      backgroundAutomationsSubtitle([scheduled, manual, manual, manual]),
    ).toBe("4 automations, 1 on a schedule");
    expect(backgroundAutomationsSubtitle([manual, manual])).toBe(
      "2 automations",
    );
    expect(backgroundAutomationsSubtitle([manual])).toBe("1 automation");
  });
});

describe("standaloneAutomations", () => {
  it("leaves out teammates' duties", () => {
    expect(
      standaloneAutomations([{ teammate_id: "t1" }, { teammate_id: null }]),
    ).toEqual([{ teammate_id: null }]);
  });
});
