/**
 * Where the secret storage key lives off macOS: sealed with DPAPI to the
 * Windows user, or in the Linux Secret Service through `secret-tool`.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { argusHomeDir } from "./argusHome";

/** A CLI the key goes through, bounded so a prompt can't block the host. */
export interface KeyTool {
  command: string;
  timeoutMs: number;
}

export const DPAPI: KeyTool = { command: "powershell.exe", timeoutMs: 20_000 };
export const SECRET_TOOL: KeyTool = {
  command: "secret-tool",
  timeoutMs: 10_000,
};

const SECRET_SERVICE = "Argus Host Secret Storage";

/** Base64 in on stdin, base64 out, so the key never reaches a command line. */
function dpapiScript(op: "Protect" | "Unprotect"): string {
  return [
    "Add-Type -AssemblyName System.Security",
    "$in = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())",
    `$out = [Security.Cryptography.ProtectedData]::${op}($in, $null, 'CurrentUser')`,
    "[Console]::Out.Write([Convert]::ToBase64String($out))",
  ].join("; ");
}

function runDpapi(
  tool: KeyTool,
  op: "Protect" | "Unprotect",
  data: Buffer,
): Buffer {
  const out = execFileSync(
    tool.command,
    ["-NoProfile", "-NonInteractive", "-Command", dpapiScript(op)],
    {
      encoding: "utf-8",
      input: data.toString("base64"),
      stdio: ["pipe", "pipe", "ignore"],
      timeout: tool.timeoutMs,
      windowsHide: true,
    },
  ).trim();

  return Buffer.from(out, "base64");
}

export function dpapiKeyPath(): string {
  return path.join(argusHomeDir(), "secret-storage.key.dpapi");
}

export function readDpapiKey(tool: KeyTool): Buffer | null {
  try {
    const sealed = Buffer.from(
      fs.readFileSync(dpapiKeyPath(), "utf-8").trim(),
      "base64",
    );

    return runDpapi(tool, "Unprotect", sealed);
  } catch {
    return null;
  }
}

export function writeDpapiKey(tool: KeyTool, key: Buffer): boolean {
  try {
    const sealed = runDpapi(tool, "Protect", key);
    if (sealed.length === 0) {
      return false;
    }
    fs.mkdirSync(argusHomeDir(), { recursive: true });
    fs.writeFileSync(dpapiKeyPath(), sealed.toString("base64"), {
      mode: 0o600,
    });

    return readDpapiKey(tool)?.equals(key) ?? false;
  } catch {
    return false;
  }
}

export function readSecretToolKey(
  tool: KeyTool,
  account: string,
): Buffer | null {
  try {
    const out = execFileSync(
      tool.command,
      ["lookup", "service", SECRET_SERVICE, "account", account],
      {
        encoding: "utf-8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: tool.timeoutMs,
      },
    ).trim();

    return out ? Buffer.from(out, "base64") : null;
  } catch {
    return null;
  }
}

export function writeSecretToolKey(
  tool: KeyTool,
  account: string,
  key: Buffer,
): boolean {
  try {
    // The secret goes over stdin, never argv.
    execFileSync(
      tool.command,
      [
        "store",
        "--label",
        SECRET_SERVICE,
        "service",
        SECRET_SERVICE,
        "account",
        account,
      ],
      {
        input: key.toString("base64"),
        stdio: ["pipe", "ignore", "ignore"],
        timeout: tool.timeoutMs,
      },
    );

    return readSecretToolKey(tool, account)?.equals(key) ?? false;
  } catch {
    return false;
  }
}
