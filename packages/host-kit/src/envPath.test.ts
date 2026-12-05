import { describe, expect, it } from "vitest";
import {
  appendEnvPath,
  envPathEntries,
  envPathKey,
  parseRegPath,
  prependEnvPath,
} from "./envPath";

describe("envPathKey", () => {
  it("is PATH on POSIX and whatever casing Windows uses there", () => {
    expect(envPathKey({ Path: "x" }, "darwin")).toBe("PATH");
    expect(envPathKey({ Path: "x" }, "win32")).toBe("Path");
    expect(envPathKey({ PATH: "x" }, "win32")).toBe("PATH");
    expect(envPathKey({}, "win32")).toBe("Path");
  });
});

describe("prependEnvPath", () => {
  it("joins with a colon on POSIX, as before", () => {
    const env: Record<string, string> = { PATH: "/usr/bin" };
    prependEnvPath(env, "/shim", "darwin");
    expect(env).toEqual({ PATH: "/shim:/usr/bin" });
    const empty: Record<string, string> = {};
    prependEnvPath(empty, "/shim", "linux");
    expect(empty).toEqual({ PATH: "/shim:" });
  });

  it("keeps a single Path with semicolons on Windows", () => {
    const env: Record<string, string> = { Path: "C:\\Windows;C:\\Git\\cmd" };
    prependEnvPath(env, "C:\\shim", "win32");
    expect(env).toEqual({ Path: "C:\\shim;C:\\Windows;C:\\Git\\cmd" });
    expect(envPathEntries(env, "win32")).toHaveLength(3);
  });
});

describe("appendEnvPath", () => {
  it("adds only missing dirs", () => {
    const env: Record<string, string> = { PATH: "/a:/b" };
    expect(appendEnvPath(env, ["/b", "/c"], "linux")).toEqual(["/c"]);
    expect(env.PATH).toBe("/a:/b:/c");
  });

  it("compares case-insensitively on Windows", () => {
    const env: Record<string, string> = { Path: "C:\\A" };
    expect(appendEnvPath(env, ["c:\\a", "C:\\B"], "win32")).toEqual(["C:\\B"]);
    expect(env.Path).toBe("C:\\A;C:\\B");
  });
});

describe("parseRegPath", () => {
  it("reads the value and expands variables", () => {
    const out =
      "\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %USERPROFILE%\\bin;C:\\Tools\r\n\r\n";
    expect(parseRegPath(out, { USERPROFILE: "C:\\Users\\a" })).toBe(
      "C:\\Users\\a\\bin;C:\\Tools",
    );
    expect(parseRegPath("ERROR: not found", {})).toBeNull();
  });
});
