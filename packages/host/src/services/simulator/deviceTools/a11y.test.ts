import { DeviceToolRequest } from "@argus/remote-protocol";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { remoteCommand } from "../../deviceHosts/ssh";
import {
  androidA11yCalls,
  iosA11yArgs,
  parseIosA11y,
  TALKBACK_SERVICE,
} from "./a11y";
import { androidCalls, parseAndroidState } from "./args";

const req = (r: unknown) => DeviceToolRequest.parse(r);

describe("ios accessibility", () => {
  it("maps toggles and colour filters onto the helper", () => {
    expect(
      iosA11yArgs(req({ action: "screen_reader", enabled: true })),
    ).toEqual(["a11y", "set", "voiceover", "1"]);
    expect(
      iosA11yArgs(req({ action: "reduce_motion", enabled: false })),
    ).toEqual(["a11y", "set", "reduce_motion", "0"]);
    expect(
      iosA11yArgs(req({ action: "color_filter", color_filter: "red_green" })),
    ).toEqual(["a11y", "set", "color_filter", "red_green"]);
    expect(
      iosA11yArgs(req({ action: "appearance", appearance: "dark" })),
    ).toBeNull();
  });

  it("offers only what the helper could read", () => {
    const out =
      '{"bold_text":true,"button_shapes":null,"color_filter":"grayscale","invert_colors":false,"reduce_motion":false,"reduce_transparency":false,"voiceover":true}';
    const { state, supported } = parseIosA11y(out);
    expect(state).toMatchObject({
      screen_reader: true,
      bold_text: true,
      button_shapes: null,
      color_filter: "grayscale",
      reduce_motion: false,
    });
    expect(supported).toContain("screen_reader");
    expect(supported).toContain("color_filter");
    expect(supported).not.toContain("button_shapes");
  });

  it("offers nothing without the helper", () => {
    expect(parseIosA11y("")).toMatchObject({
      supported: [],
      state: { screen_reader: null, color_filter: null },
    });
  });
});

describe("android accessibility", () => {
  it("keeps other accessibility services when toggling TalkBack", () => {
    const [on] = androidA11yCalls(
      req({ action: "screen_reader", enabled: true }),
    )!;
    expect(on.args[0]).toBe("shell");
    expect(on.args[1]).toContain(`"$s:${TALKBACK_SERVICE}"`);
    const [off] = androidA11yCalls(
      req({ action: "screen_reader", enabled: false }),
    )!;
    expect(off.args[1]).toContain(
      "grep -v '^com.google.android.marvin.talkback/'",
    );
  });

  it("pokes running apps after setting layout bounds", () => {
    expect(
      androidCalls(
        "emulator-5554",
        req({ action: "layout_bounds", enabled: true }),
        () => "x",
      ),
    ).toEqual([
      { args: ["shell", "setprop", "debug.layout", "true"] },
      {
        args: ["shell", "service", "call", "activity", "1599295570"],
        optional: true,
      },
    ]);
  });

  it("reads TalkBack, bold text and layout bounds", () => {
    const out = [
      "@sdk",
      "36",
      "@talkback",
      "package:/product/app/talkback/talkback.apk",
      "@services",
      TALKBACK_SERVICE,
      "@layout",
      "true",
      "@bold",
      "300",
    ].join("\n");
    const state = parseAndroidState("emulator-5554", out);
    expect(state).toMatchObject({
      screen_reader: true,
      bold_text: true,
      layout_bounds: true,
      color_filter: null,
    });
    expect(state.supported).toEqual(
      expect.arrayContaining(["screen_reader", "bold_text", "layout_bounds"]),
    );
    expect(state.supported).not.toContain("color_filter");
  });

  it("hides TalkBack when it isn't installed and bold text before Android 12", () => {
    const state = parseAndroidState(
      "emulator-5554",
      ["@sdk", "30", "@talkback", "@layout", ""].join("\n"),
    );
    expect(state.screen_reader).toBeNull();
    expect(state.bold_text).toBeNull();
    expect(state.supported).not.toContain("screen_reader");
    expect(state.supported).not.toContain("bold_text");
  });
});

describe("android accessibility on a device host", () => {
  it("reaches the host's adb as one argument through ssh's shell", () => {
    for (const enabled of [true, false]) {
      const [call] = androidA11yCalls(
        req({ action: "screen_reader", enabled }),
      )!;
      const argv = ["-s", "emulator-5554", ...call!.args];
      // printf reuses its format per argument, so each arrives NUL-terminated.
      const echoed = execFileSync("sh", [
        "-c",
        remoteCommand("printf", ["%s\\0", ...argv]),
      ]).toString();
      expect(echoed.split("\0").slice(0, -1)).toEqual(argv);
    }
  });
});
