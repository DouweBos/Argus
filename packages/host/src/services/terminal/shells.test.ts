import { describe, expect, it } from "vitest";
import {
  isPowerShell,
  pickWindowsShell,
  scriptShell,
  setupCommandLine,
  setupHandoffLine,
  windowsCommandShell,
  windowsSetupShell,
} from "./shells";

const PWSH = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";
const CMD = "C:\\Windows\\system32\\cmd.exe";

describe("pickWindowsShell", () => {
  it("prefers pwsh, then Windows PowerShell, then ComSpec", () => {
    const on = (found: Record<string, string>) => (n: string) =>
      found[n] ?? null;
    expect(pickWindowsShell(on({ pwsh: PWSH, powershell: "ps.exe" }))).toBe(
      PWSH,
    );
    expect(pickWindowsShell(on({ powershell: "ps.exe" }))).toBe("ps.exe");
    expect(pickWindowsShell(on({}), { ComSpec: CMD })).toBe(CMD);
    expect(pickWindowsShell(on({}), {})).toBe("cmd.exe");
  });

  it("tells PowerShell from cmd", () => {
    expect(isPowerShell(PWSH)).toBe(true);
    expect(isPowerShell("powershell.exe")).toBe(true);
    expect(isPowerShell(CMD)).toBe(false);
  });
});

describe("one-shot commands", () => {
  it("run under -Command or /c on Windows", () => {
    expect(windowsCommandShell(PWSH, "pnpm dev")).toEqual([
      PWSH,
      ["-NoLogo", "-Command", "pnpm dev"],
    ]);
    expect(windowsCommandShell(CMD, "pnpm dev")).toEqual([
      CMD,
      ["/d", "/s", "/c", "pnpm dev"],
    ]);
    expect(scriptShell("x", "win32", () => PWSH)).toEqual([
      PWSH,
      ["-NoLogo", "-NoProfile", "-Command", "x"],
    ]);
  });

  it("keep bash -c on POSIX", () => {
    const [shell, args] = scriptShell("x", "darwin");
    expect(shell).toMatch(/^\/bin\/(bash|sh)$/);
    expect(args).toEqual(["-c", "x"]);
  });
});

describe("setup PTY lines", () => {
  const sentinel = "__ARGUS_DONE_abc__";
  const re = new RegExp(`${sentinel}:(-?\\d+)`);

  it("are unchanged on POSIX", () => {
    expect(setupCommandLine("pnpm i", sentinel, "darwin")).toBe(
      `pnpm i; printf '\\n${sentinel}:%s\\n' "$?"\n`,
    );
    expect(setupHandoffLine("darwin")).toMatch(/^unset PS1; exec .+ -l\n$/);
  });

  it("report the exit code from PowerShell", () => {
    const line = setupCommandLine("pnpm i", sentinel, "win32", () => PWSH);
    expect(line).toContain("; pnpm i; ");
    expect(line).toContain(`Write-Output "\`n${sentinel}:$__argusCode"`);
    expect(line.endsWith("\r")).toBe(true);
    // The echoed line itself must not satisfy the matcher.
    expect(re.test(line)).toBe(false);
    expect(setupHandoffLine("win32", () => PWSH)).toBe(`& '${PWSH}' -NoLogo\r`);
  });

  it("report the exit code from cmd", () => {
    const line = setupCommandLine("pnpm i", sentinel, "win32", () => CMD);
    expect(line).toBe(`pnpm i & echo.& echo ${sentinel}:!errorlevel!\r`);
    expect(re.test(line)).toBe(false);
  });

  it("drop PSReadLine so written lines arrive verbatim", () => {
    const [, args] = windowsSetupShell(PWSH);
    expect(args).toContain("-NoExit");
    expect(args.at(-1)).toContain("Remove-Module PSReadLine");
    expect(windowsSetupShell(CMD)[1]).toContain("/v:on");
  });
});
