import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { saveComparison } from "./files";

const dirs: string[] = [];

describe("saveComparison", () => {
  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the comparison out of git status", async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "design-files-"));
    dirs.push(repo);
    execFileSync("git", ["init", "-q"], { cwd: repo });

    await saveComparison(
      repo,
      "https://www.figma.com/design/abc123/App?node-id=1-2",
      { design: "", diff: "AA==", screenshot: "AA==" },
    );

    const status = execFileSync(
      "git",
      ["status", "--porcelain", "--untracked-files=all"],
      { cwd: repo, encoding: "utf8" },
    );
    expect(status).toBe("");
    expect(
      fs.readdirSync(path.join(repo, ".argus/design/compare")),
    ).toHaveLength(2);
  });
});
