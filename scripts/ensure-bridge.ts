/**
 * Build the simulator bridges, or accept prebuilt ones. They drive iOS
 * simulators through macOS frameworks, so other platforms skip them.
 */
import { execFileSync } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { join } from "node:path";
import { info } from "@argus/host/logger";

const ROOT = join(import.meta.dirname, "..");
const BINARIES = [
  "native/argus-sim-bridge/argus-sim-bridge",
  "native/argus-sim-input/argus-sim-input",
];

function prebuilt(): boolean {
  return BINARIES.every((bin) => {
    try {
      accessSync(join(ROOT, bin), constants.X_OK);

      return true;
    } catch {
      return false;
    }
  });
}

if (process.platform !== "darwin") {
  info("Skipping the simulator bridges: they only build on macOS");
} else {
  try {
    execFileSync("pnpm", ["build:bridge"], { cwd: ROOT, stdio: "inherit" });
  } catch {
    if (!prebuilt()) {
      process.exit(1);
    }
  }
}
