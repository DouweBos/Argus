import fs from "node:fs";

/**
 * Write `data` readable by its owner only. `mode` applies only when a file is
 * created, so an existing one is removed first rather than keeping its mode.
 */
export function writePrivateFile(file: string, data: string): void {
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, data, { mode: 0o600, flag: "wx" });
}
