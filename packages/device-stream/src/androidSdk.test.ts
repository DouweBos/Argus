import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  androidSdkRoots,
  androidToolFile,
  defaultAndroidSdkRoots,
} from "./androidSdk";

describe("android SDK lookup", () => {
  it("names tools with .exe on Windows only", () => {
    expect(androidToolFile("adb", "win32")).toBe("adb.exe");
    expect(androidToolFile("adb", "darwin")).toBe("adb");
  });

  it("searches the env's root before the defaults", () => {
    expect(androidSdkRoots({ ANDROID_SDK_ROOT: "/sdk" })[0]).toBe("/sdk");
    expect(androidSdkRoots({})).toHaveLength(1);
  });

  it("knows each platform's default root", () => {
    expect(defaultAndroidSdkRoots("/h", "darwin")).toEqual([
      path.join("/h", "Library", "Android", "sdk"),
    ]);
    expect(defaultAndroidSdkRoots("/h", "linux")).toEqual([
      path.join("/h", "Android", "Sdk"),
    ]);
  });
});
