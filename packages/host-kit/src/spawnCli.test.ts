import { describe, expect, it, vi } from "vitest";
import { cliInvocation, quoteCmdArg, resetCliResolution } from "./spawnCli";

const ON_PATH: Record<string, string> = {
  claude: "C:\\npm\\claude.cmd",
  git: "C:\\Git\\cmd\\git.exe",
};

vi.mock("./resolveExecutable", () => ({
  resolveExecutableSync: (name: string) => ON_PATH[name] ?? null,
}));

describe("cliInvocation", () => {
  it("passes through untouched on POSIX", () => {
    expect(cliInvocation("claude", ["-p", "a b"], "darwin")).toEqual({
      command: "claude",
      args: ["-p", "a b"],
      options: {},
    });
  });

  it("runs .cmd shims through cmd.exe on Windows", () => {
    resetCliResolution();
    const inv = cliInvocation("claude", ["-p", "hi there"], "win32");
    expect(inv.command).toMatch(/cmd\.exe$/i);
    expect(inv.args.slice(0, 3)).toEqual(["/d", "/s", "/c"]);
    expect(inv.args[3]).toBe(
      '"C:\\npm\\claude.cmd ^^^"-p^^^" ^^^"hi^^^ there^^^""',
    );
    expect(inv.options).toEqual({
      windowsVerbatimArguments: true,
      windowsHide: true,
    });
  });

  it("spawns .exe targets directly on Windows", () => {
    resetCliResolution();
    expect(cliInvocation("git", ["status"], "win32")).toEqual({
      command: "C:\\Git\\cmd\\git.exe",
      args: ["status"],
      options: { windowsHide: true },
    });
    expect(cliInvocation("C:\\x\\tool.bat", [], "win32").command).toMatch(
      /cmd\.exe$/i,
    );
  });
});

describe("quoteCmdArg", () => {
  it("escapes quotes, trailing backslashes and meta characters", () => {
    expect(quoteCmdArg('say "hi"')).toBe('^^^"say^^^ \\^^^"hi\\^^^"^^^"');
    expect(quoteCmdArg("C:\\dir\\")).toBe('^^^"C:\\dir\\\\^^^"');
    expect(quoteCmdArg("a&b|c")).toBe('^^^"a^^^&b^^^|c^^^"');
  });
});
