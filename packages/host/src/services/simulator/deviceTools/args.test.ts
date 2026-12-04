import { DeviceToolRequest } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  androidActions,
  androidCalls,
  androidRotationCalls,
  iosCalls,
  parseAndroidState,
  parseConductorForeground,
  parseIosTextSize,
  pushPayload,
  requireAppId,
  requireUrl,
} from "./args";

const U = "BD0BC1BB-695C-423B-AEE8-E0F5D18098FB";
const app = () => "com.example.app";
const req = (r: unknown) => DeviceToolRequest.parse(r);

describe("deviceToolRequest", () => {
  it("requires each action's argument", () => {
    expect(() => req({ action: "appearance" })).toThrow();
    expect(() => req({ action: "location", latitude: 1 })).toThrow();
    expect(() => req({ action: "permission", permission: "camera" })).toThrow();
    expect(req({ action: "terminate_app" }).action).toBe("terminate_app");
  });

  it("rejects out-of-range coordinates", () => {
    expect(() =>
      req({ action: "location", latitude: 91, longitude: 0 }),
    ).toThrow();
    expect(() =>
      req({ action: "location", latitude: 0, longitude: -181 }),
    ).toThrow();
  });
});

describe("iosCalls", () => {
  it("builds simctl ui calls", () => {
    expect(
      iosCalls(U, req({ action: "appearance", appearance: "dark" }), app),
    ).toEqual([{ args: ["ui", U, "appearance", "dark"] }]);
    expect(
      iosCalls(U, req({ action: "text_size", text_size: "extra_large" }), app),
    ).toEqual([{ args: ["ui", U, "content_size", "accessibility-large"] }]);
    expect(
      iosCalls(U, req({ action: "increase_contrast", enabled: false }), app),
    ).toEqual([{ args: ["ui", U, "increase_contrast", "disabled"] }]);
  });

  it("sets location as lat,lng", () => {
    expect(
      iosCalls(
        U,
        req({ action: "location", latitude: 52.37, longitude: 4.89 }),
        app,
      ),
    ).toEqual([{ args: ["location", U, "set", "52.37,4.89"] }]);
  });

  it("changes privacy for the foreground app", () => {
    expect(
      iosCalls(
        U,
        req({ action: "permission", permission: "photos", change: "grant" }),
        app,
      ),
    ).toEqual([{ args: ["privacy", U, "grant", "photos", "com.example.app"] }]);
    expect(() =>
      iosCalls(
        U,
        req({ action: "permission", permission: "camera", change: "grant" }),
        app,
      ),
    ).toThrow();
  });

  it("relaunches with an optional terminate", () => {
    expect(iosCalls(U, req({ action: "relaunch_app" }), app)).toEqual([
      { args: ["terminate", U, "com.example.app"], optional: true },
      { args: ["launch", U, "com.example.app"] },
    ]);
  });

  it("pushes over stdin", () => {
    const [call] = iosCalls(U, req({ action: "push", payload: "Hi" }), app);
    expect(call.args).toEqual(["push", U, "com.example.app", "-"]);
    expect(JSON.parse(call.stdin!)).toEqual({ aps: { alert: "Hi" } });
  });

  it("refuses Android-only actions", () => {
    expect(() =>
      iosCalls(U, req({ action: "wifi", enabled: true }), app),
    ).toThrow();
  });
});

describe("pushPayload", () => {
  it("passes JSON objects through and rejects bad JSON", () => {
    expect(JSON.parse(pushPayload('{"aps":{"badge":3}}'))).toEqual({
      aps: { badge: 3 },
    });
    expect(() => pushPayload("{nope")).toThrow();
  });
});

describe("androidCalls", () => {
  const S = "emulator-5556";

  it("toggles night mode and font scale", () => {
    expect(
      androidCalls(S, req({ action: "appearance", appearance: "dark" }), app),
    ).toEqual([{ args: ["shell", "cmd", "uimode", "night", "yes"] }]);
    expect(
      androidCalls(S, req({ action: "text_size", text_size: "small" }), app),
    ).toEqual([
      { args: ["shell", "settings", "put", "system", "font_scale", "0.85"] },
    ]);
  });

  it("zeroes every animation scale for reduce motion", () => {
    const calls = androidCalls(
      S,
      req({ action: "reduce_motion", enabled: true }),
      app,
    );
    expect(calls).toHaveLength(3);
    expect(calls.every((c) => c.args.at(-1) === "0")).toBe(true);
  });

  it("sends geo fix longitude first, emulators only", () => {
    expect(
      androidCalls(
        S,
        req({ action: "location", latitude: 52.37, longitude: 4.89 }),
        app,
      ),
    ).toEqual([{ args: ["emu", "geo", "fix", "4.89", "52.37"] }]);
    expect(() =>
      androidCalls(
        "R5CT1234",
        req({ action: "location", latitude: 1, longitude: 2 }),
        app,
      ),
    ).toThrow();
    expect(androidActions("R5CT1234")).not.toContain("location");
  });

  it("grants every permission in a group, each optional", () => {
    const calls = androidCalls(
      S,
      req({ action: "permission", permission: "photos", change: "grant" }),
      app,
    );
    expect(calls.map((c) => c.args.at(-1))).toEqual([
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.READ_EXTERNAL_STORAGE",
    ]);
    expect(calls.every((c) => c.optional)).toBe(true);
  });

  it("relaunches through monkey", () => {
    expect(
      androidCalls(S, req({ action: "relaunch_app" }), app)[1].args,
    ).toEqual([
      "shell",
      "monkey",
      "-p",
      "com.example.app",
      "-c",
      "android.intent.category.LAUNCHER",
      "1",
    ]);
  });

  it("locks rotation", () => {
    expect(androidRotationCalls("landscapeRight").map((c) => c.args)).toEqual([
      ["shell", "settings", "put", "system", "accelerometer_rotation", "0"],
      ["shell", "settings", "put", "system", "user_rotation", "3"],
    ]);
  });
});

describe("validation", () => {
  it("only takes plain app ids", () => {
    expect(requireAppId("com.example.app")).toBe("com.example.app");
    expect(() => requireAppId("com.x; reboot")).toThrow();
    expect(() => requireAppId(null)).toThrow();
  });

  it("only takes URLs with a scheme", () => {
    expect(requireUrl(" myapp://path ")).toBe("myapp://path");
    expect(() => requireUrl("example.com")).toThrow();
    expect(() => requireUrl("https://a b")).toThrow();
  });
});

describe("parsing", () => {
  it("buckets content sizes", () => {
    expect(parseIosTextSize("large\n")).toBe("default");
    expect(parseIosTextSize("medium")).toBe("small");
    expect(parseIosTextSize("accessibility-extra-large")).toBe("extra_large");
    expect(parseIosTextSize("unknown")).toBeNull();
  });

  it("reads conductor's foreground app, home screen as null", () => {
    expect(
      parseConductorForeground(
        '{"status":"ok","message":"com.apple.Preferences"}\n',
      ),
    ).toBe("com.apple.Preferences");
    expect(
      parseConductorForeground(
        '{"status":"ok","message":"com.apple.springboard"}',
      ),
    ).toBeNull();
    expect(parseConductorForeground("garbage")).toBeNull();
  });

  it("parses the Android state script", () => {
    const out = [
      "@night",
      "Night mode: yes",
      "@font",
      "1.15",
      "@anim",
      "0.0",
      "@wifi",
      "2",
      "@data",
      "0",
      "@home",
      "priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=false",
      "com.google.android.apps.nexuslauncher/.NexusLauncherActivity",
      "@focus",
      "  mCurrentFocus=Window{1a2b u0 com.android.settings/com.android.settings.Settings}",
      "  mFocusedApp=ActivityRecord{3c4d u0 com.android.settings/.Settings t12}",
    ].join("\n");
    expect(parseAndroidState("emulator-5554", out)).toMatchObject({
      appearance: "dark",
      text_size: "large",
      reduce_motion: true,
      wifi: true,
      mobile_data: false,
      foreground_app: "com.android.settings",
    });
  });

  it("treats the launcher as no foreground app", () => {
    const out = [
      "@home",
      "com.google.android.apps.nexuslauncher/.NexusLauncherActivity",
      "@focus",
      "  mCurrentFocus=Window{1 u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}",
    ].join("\n");
    expect(parseAndroidState("emulator-5554", out).foreground_app).toBeNull();
  });
});
