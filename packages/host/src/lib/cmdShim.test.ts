import { describe, expect, it } from "vitest";
import { cmdShimSource } from "./cmdShim";

describe("cmdShimSource", () => {
  it("runs the script with node, defaulting env vars the caller didn't set", () => {
    expect(
      cmdShimSource("C:\\Argus\\node.exe", "C:\\Argus\\cli.js", {
        ARGUS_HOME: "C:\\Users\\a\\.argus 100%",
      }),
    ).toBe(
      [
        "@echo off",
        "setlocal",
        'if not defined ARGUS_HOME set "ARGUS_HOME=C:\\Users\\a\\.argus 100%%"',
        '"C:\\Argus\\node.exe" "C:\\Argus\\cli.js" %*',
        "",
      ].join("\r\n"),
    );
  });

  it("leaves batch variables in the script path alone", () => {
    expect(cmdShimSource("node", "%~dp0conductor")).toContain(
      '"node" "%~dp0conductor" %*',
    );
  });
});
