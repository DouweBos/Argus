/**
 * How the three ceilings combine — in particular that an unset one is "no
 * opinion", not a silent cap at `propose`.
 */

import type { Automation } from "./models";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveHostArgusConfig } from "../userProjectSettings/store";

const { createAutomation, resetAutomationCache } = await import("./manager");
const { perProjectAutonomyLines, resolveHostAutonomy, resolvePolicy } =
  await import("./autonomy");
const { createTeammate } = await import("../teammate/manager");
const { resetTeammateCache } = await import("../teammate/registry");
const { teammateChatAutomation } = await import("../teammate/chatPolicy");

let home: string;
let previousHome: string | undefined;
let repoRoot: string;

function seedAppSettings(settings: Record<string, unknown>): void {
  fs.writeFileSync(
    path.join(home, "app-settings.json"),
    JSON.stringify({ version: 1, settings }),
    "utf8",
  );
}

function writeProjectConfig(config: Record<string, unknown>): void {
  saveHostArgusConfig(repoRoot, config);
}

function newAutomation(overrides: Record<string, unknown> = {}): Automation {
  return createAutomation({
    name: "Take the easy ones",
    playbook: "# Do the easy ones",
    trigger: { kind: "manual" },
    scope: { repo_roots: [repoRoot] },
    autonomy: "draft",
    ...overrides,
  });
}

describe("effective autonomy", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-autonomy-"));
    repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "argus-autonomy-repo-"));
    process.env.ARGUS_HOME = home;
    resetAutomationCache();
    resetTeammateCache();
  });

  afterEach(() => {
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
    fs.rmSync(repoRoot, { force: true, recursive: true });
  });

  it("uses the automation's own level when no app default is set", () => {
    expect(resolveHostAutonomy(newAutomation())).toBe("draft");
  });

  it("falls back to propose when nothing is set anywhere", () => {
    expect(resolveHostAutonomy(newAutomation({ autonomy: null }))).toBe(
      "propose",
    );
  });

  it("caps at the app default once one is picked", () => {
    seedAppSettings({ default_autonomy: "propose" });

    expect(resolveHostAutonomy(newAutomation({ autonomy: "pr" }))).toBe(
      "propose",
    );
  });

  it("still lets a project cap lower with no app default", () => {
    writeProjectConfig({ automations: { autonomy_ceiling: "propose" } });

    expect(resolvePolicy(newAutomation(), repoRoot).autonomy).toBe("propose");
  });

  describe("a teammate's per-project level", () => {
    let other: string;

    beforeEach(() => {
      other = fs.mkdtempSync(path.join(os.tmpdir(), "argus-autonomy-other-"));
    });

    afterEach(() => {
      fs.rmSync(other, { force: true, recursive: true });
    });

    function reviewer() {
      return createTeammate({
        name: "Reviewer",
        scope: { repo_roots: [repoRoot, other] },
        autonomy: "propose",
        project_autonomy: [{ repo_root: repoRoot, autonomy: "auto_merge" }],
      });
    }

    it("raises the conversation in that project only", () => {
      const chat = teammateChatAutomation(reviewer());

      expect(resolvePolicy(chat, repoRoot).autonomy).toBe("auto_merge");
      expect(resolvePolicy(chat, other).autonomy).toBe("propose");
      expect(resolveHostAutonomy(chat)).toBe("propose");
    });

    it("tells the conversation its project tools follow the project, not the shell", () => {
      const chat = teammateChatAutomation(reviewer());
      const lines = perProjectAutonomyLines(
        chat,
        resolveHostAutonomy(chat),
      ).join("\n");

      expect(lines).toContain(`\`${repoRoot}\`: **auto_merge**`);
      expect(lines).not.toContain(other);
      expect(lines).toContain("create_session");
      expect(lines).toContain("Only your own shell");
    });

    it("still answers to the project's own ceiling", () => {
      writeProjectConfig({ automations: { autonomy_ceiling: "pr" } });

      expect(
        resolvePolicy(teammateChatAutomation(reviewer()), repoRoot).autonomy,
      ).toBe("pr");
    });

    it("still answers to a duty's own level", () => {
      const teammate = reviewer();
      const duty = newAutomation({
        autonomy: "draft",
        teammate_id: teammate.id,
      });

      expect(resolvePolicy(duty, repoRoot).autonomy).toBe("draft");
    });
  });
});
