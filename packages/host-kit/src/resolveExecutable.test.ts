import { describe, expect, it } from "vitest";
import {
  pickResolved,
  resolveExecutable,
  resolveExecutableSync,
} from "./resolveExecutable";

describe("pickResolved", () => {
  it("takes the first hit on POSIX", () => {
    expect(pickResolved("/a/foo\n/b/foo\n", "darwin")).toBe("/a/foo");
    expect(pickResolved("\n", "linux")).toBeNull();
  });

  it("skips npm's extensionless script on Windows", () => {
    const out =
      "C:\\npm\\claude\r\nC:\\npm\\claude.cmd\r\nC:\\other\\claude.exe\r\n";
    expect(pickResolved(out, "win32", ".COM;.EXE;.BAT;.CMD")).toBe(
      "C:\\npm\\claude.cmd",
    );
    expect(pickResolved("C:\\x\\tool\r\n", "win32", ".EXE")).toBe(
      "C:\\x\\tool",
    );
  });
});

describe.skipIf(process.platform === "win32")("resolveExecutable", () => {
  it("finds what's on PATH and nulls what isn't", async () => {
    await expect(resolveExecutable("sh")).resolves.toMatch(/\/sh$/);
    expect(resolveExecutableSync("sh")).toMatch(/\/sh$/);
    await expect(resolveExecutable("argus-no-such-binary")).resolves.toBeNull();
    expect(resolveExecutableSync("argus-no-such-binary")).toBeNull();
  });
});
