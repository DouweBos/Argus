import { describe, expect, it } from "vitest";
import { standaloneAutomations } from "./backgroundAutomations";

describe("standaloneAutomations", () => {
  it("leaves out teammates' duties", () => {
    expect(
      standaloneAutomations([{ teammate_id: "t1" }, { teammate_id: null }]),
    ).toEqual([{ teammate_id: null }]);
  });
});
