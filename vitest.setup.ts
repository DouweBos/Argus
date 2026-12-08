import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

// Tests must never write into the developer's real `~/.argus`.
const argusHome = fs.mkdtempSync(path.join(os.tmpdir(), "argus-test-home-"));
process.env.ARGUS_HOME = argusHome;

// CI runners have no git identity; tests that commit (or make the host commit) need one.
// A global config file, not env vars, so a repo's own user.name still wins.
if (!hasGitIdentity()) {
  const gitconfig = path.join(argusHome, "gitconfig");
  fs.writeFileSync(
    gitconfig,
    "[user]\n\tname = Argus Test\n\temail = test@argus.invalid\n",
  );
  process.env.GIT_CONFIG_GLOBAL = gitconfig;
}

// Git for Windows' system config turns autocrlf on; tests compare file bytes.
process.env.GIT_CONFIG_COUNT = "1";
process.env.GIT_CONFIG_KEY_0 = "core.autocrlf";
process.env.GIT_CONFIG_VALUE_0 = "false";

function hasGitIdentity(): boolean {
  try {
    execFileSync("git", ["config", "user.email"], { stdio: "ignore" });

    return true;
  } catch {
    return false;
  }
}

afterAll(() => {
  fs.rmSync(argusHome, { recursive: true, force: true });
});
