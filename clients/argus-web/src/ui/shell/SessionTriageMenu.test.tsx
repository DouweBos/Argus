import { describe, expect, it, vi } from "vitest";
import { muteItem } from "./SessionTriageMenu";

describe("muteItem", () => {
  it("is hidden on a host that can't mute", () => {
    expect(muteItem(undefined, () => {})).toEqual([]);
  });

  it("mutes an unmuted row and unmutes a muted one", () => {
    const setMuted = vi.fn();
    const [mute] = muteItem(false, setMuted);
    const [unmute] = muteItem(true, setMuted);
    expect(mute && "label" in mute ? mute.label : null).toBe(
      "Mute Notifications",
    );
    expect(unmute && "label" in unmute ? unmute.label : null).toBe(
      "Unmute Notifications",
    );
    if (mute && "onClick" in mute) {
      mute.onClick?.();
    }
    expect(setMuted).toHaveBeenCalledWith(true);
  });
});
