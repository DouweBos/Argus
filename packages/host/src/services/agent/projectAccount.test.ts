import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveHostArgusConfig } from "../userProjectSettings/store";

const resolveSessionAccount = vi.fn(() => ({
  accountId: "x",
  source: "active",
}));
vi.mock("@argus/claude-accounts", () => ({ resolveSessionAccount }));

const { accountForSession, projectDefaultAccount } =
  await import("./projectAccount");

let repo: string;

describe("the project's default account", () => {
  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), "argus-account-"));
    resolveSessionAccount.mockClear();
  });
  afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

  it("is read from the project settings", () => {
    expect(projectDefaultAccount(repo)).toBeNull();
    saveHostArgusConfig(repo, { claude_account_id: "work" });
    expect(projectDefaultAccount(repo)).toBe("work");
    expect(projectDefaultAccount(null)).toBeNull();
  });

  it("sits between the session's pin and the active account", () => {
    saveHostArgusConfig(repo, { claude_account_id: "work" });
    const session = { claude_account_id: "mine", repo_root: repo };
    accountForSession(session);

    expect(resolveSessionAccount).toHaveBeenCalledWith(session, "work");
  });
});
