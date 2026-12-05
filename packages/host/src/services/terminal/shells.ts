/**
 * The shells terminals, setup and teardown run in, for the platforms that
 * aren't POSIX. Windows gets PowerShell 7, then Windows PowerShell, then cmd.
 */

import { resolveExecutableSync } from "@argus/host-kit";
import fs from "node:fs";
import path from "node:path";

type Resolve = (name: string) => string | null;

export function pickWindowsShell(
  resolve: Resolve,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return (
    resolve("pwsh") ??
    resolve("powershell") ??
    env.ComSpec ??
    env.COMSPEC ??
    "cmd.exe"
  );
}

let cachedWindowsShell: string | null = null;

/** {@link pickWindowsShell} over PATH, looked up once. */
export function windowsShell(): string {
  cachedWindowsShell ??= pickWindowsShell((n) => resolveExecutableSync(n));

  return cachedWindowsShell;
}

export function isPowerShell(shell: string): boolean {
  return /^(pwsh|powershell)(\.exe)?$/i.test(path.win32.basename(shell));
}

/** A one-shot command under a Windows shell, its profile loaded. */
export function windowsCommandShell(
  shell: string,
  command: string,
): [string, string[]] {
  return isPowerShell(shell)
    ? [shell, ["-NoLogo", "-Command", command]]
    : [shell, ["/d", "/s", "/c", command]];
}

/**
 * A script command with no profile or rc files, as setup's own commands run.
 * POSIX keeps bash (or sh).
 */
export function scriptShell(
  command: string,
  platform: NodeJS.Platform = process.platform,
  shell: () => string = windowsShell,
): [string, string[]] {
  if (platform === "win32") {
    const win = shell();

    return isPowerShell(win)
      ? [win, ["-NoLogo", "-NoProfile", "-Command", command]]
      : [win, ["/d", "/s", "/c", command]];
  }

  return [
    fs.existsSync("/bin/bash") ? "/bin/bash" : "/bin/sh",
    ["-c", command],
  ];
}

/**
 * The setup PTY on Windows. PSReadLine redraws written lines the way zle does
 * (see `setupShellCommand`), so it's removed; cmd gets delayed expansion for
 * the sentinel's `!errorlevel!`.
 */
export function windowsSetupShell(shell: string): [string, string[]] {
  return isPowerShell(shell)
    ? [
        shell,
        [
          "-NoLogo",
          "-NoProfile",
          "-NoExit",
          "-Command",
          "Remove-Module PSReadLine -ErrorAction SilentlyContinue; function global:prompt { ' ' }",
        ],
      ]
    : [shell, ["/d", "/q", "/v:on", "/k", "prompt $S"]];
}

/**
 * The line setup writes to run `cmd` and then print `<sentinel>:<exit code>`
 * whatever the outcome. The echoed line never has digits after the colon.
 */
export function setupCommandLine(
  cmd: string,
  sentinel: string,
  platform: NodeJS.Platform = process.platform,
  shell: () => string = windowsShell,
): string {
  if (platform !== "win32") {
    return `${cmd}; printf '\\n${sentinel}:%s\\n' "$?"\n`;
  }
  if (isPowerShell(shell())) {
    // `$?` covers cmdlets; `$LASTEXITCODE` the code a native command exited with.
    return `$global:LASTEXITCODE = 0; ${cmd}; $__argusCode = if ($?) { 0 } elseif ($LASTEXITCODE) { $LASTEXITCODE } else { 1 }; Write-Output "\`n${sentinel}:$__argusCode"\r`;
  }

  return `${cmd} & echo.& echo ${sentinel}:!errorlevel!\r`;
}

/** The line that hands a finished setup PTY to the user's own shell. */
export function setupHandoffLine(
  platform: NodeJS.Platform = process.platform,
  shell: () => string = windowsShell,
): string {
  if (platform !== "win32") {
    return `unset PS1; exec ${process.env.SHELL ?? "/bin/sh"} -l\n`;
  }
  const win = shell();

  return isPowerShell(win) ? `& '${win}' -NoLogo\r` : `"${win}"\r`;
}
