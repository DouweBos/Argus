import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  accountConfigDir,
  accountFallbackOrder,
  accountCredentialDir,
  applyActiveAccountToProcessEnv,
  classifyRunFailure,
  classifyStreamLine,
  claudeAccountEnv,
  clearAuthFailure,
  DEFAULT_ACCOUNT_ID,
  ensureAccountConfigDir,
  envForAccount,
  getActiveAccountId,
  getClaudeAccount,
  listClaudeAccounts,
  recordAuthOutcome,
  refreshAllAccountIdentities,
  resolveAccountForSession,
  resolveSessionAccount,
  setActiveAccount,
  upsertClaudeAccount,
} from "./accounts";

const CREDENTIAL_ENV = "CLAUDE_SECURESTORAGE_CONFIG_DIR";
const CONFIG_ENV = "CLAUDE_CONFIG_DIR";

let home: string;
let originalHome: string | undefined;
let originalCredentialEnv: string | undefined;
let originalConfigEnv: string | undefined;

// Isolate `~/.argus` per test so the store always starts empty.
describe("claude accounts", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-accounts-"));
    originalHome = process.env.ARGUS_HOME;
    originalCredentialEnv = process.env[CREDENTIAL_ENV];
    originalConfigEnv = process.env[CONFIG_ENV];
    process.env.ARGUS_HOME = home;
    Reflect.deleteProperty(process.env, CREDENTIAL_ENV);
    Reflect.deleteProperty(process.env, CONFIG_ENV);
  });

  afterEach(() => {
    if (originalHome === undefined) {
      Reflect.deleteProperty(process.env, "ARGUS_HOME");
    } else {
      process.env.ARGUS_HOME = originalHome;
    }
    if (originalCredentialEnv === undefined) {
      Reflect.deleteProperty(process.env, CREDENTIAL_ENV);
    } else {
      process.env[CREDENTIAL_ENV] = originalCredentialEnv;
    }
    if (originalConfigEnv === undefined) {
      Reflect.deleteProperty(process.env, CONFIG_ENV);
    } else {
      process.env[CONFIG_ENV] = originalConfigEnv;
    }
    fs.rmSync(home, { force: true, recursive: true });
  });

  describe("claudeAccountEnv", () => {
    it("leaves the default account on the CLI's own credential store", () => {
      expect(claudeAccountEnv(DEFAULT_ACCOUNT_ID)).toEqual({});
    });

    it("namespaces other accounts by directory", () => {
      upsertClaudeAccount({ id: "abc" });

      expect(claudeAccountEnv("abc")).toEqual({
        [CREDENTIAL_ENV]: accountCredentialDir("abc"),
        [CONFIG_ENV]: accountConfigDir("abc"),
        CLAUDE_CODE_PLUGIN_CACHE_DIR: path.join(
          os.homedir(),
          ".claude",
          "plugins",
        ),
      });
    });

    it("gives the account its own .claude.json", () => {
      upsertClaudeAccount({ id: "abc" });
      claudeAccountEnv("abc");

      expect(
        fs.existsSync(path.join(accountConfigDir("abc"), ".claude.json")),
      ).toBe(true);
    });

    it("falls back to the CLI's store for a removed account", () => {
      expect(claudeAccountEnv("gone")).toEqual({});
      expect(fs.existsSync(accountCredentialDir("gone"))).toBe(false);
    });
  });

  // `os.homedir()` reads $HOME on POSIX, so redirecting it lets the sharing rule
  // be tested against a throwaway ~/.claude instead of the developer's own.
  describe("ensureAccountConfigDir sharing", () => {
    let fakeHome: string;
    let originalFakeHome: string | undefined;

    beforeEach(() => {
      fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "argus-home-"));
      originalFakeHome = process.env.HOME;
      process.env.HOME = fakeHome;
      fs.mkdirSync(path.join(fakeHome, ".claude"), { recursive: true });
      for (const entry of [
        ".claude.json",
        ".credentials.json",
        ".oauth_refresh.lock",
        "settings.json",
      ]) {
        fs.writeFileSync(path.join(fakeHome, ".claude", entry), "{}");
      }
    });

    afterEach(() => {
      if (originalFakeHome === undefined) {
        Reflect.deleteProperty(process.env, "HOME");
      } else {
        process.env.HOME = originalFakeHome;
      }
      fs.rmSync(fakeHome, { force: true, recursive: true });
    });

    it("links shared config but never the token or the refresh lock", () => {
      upsertClaudeAccount({ id: "abc" });
      const dir = ensureAccountConfigDir("abc");

      expect(
        fs.lstatSync(path.join(dir, "settings.json")).isSymbolicLink(),
      ).toBe(true);
      for (const entry of [".credentials.json", ".oauth_refresh.lock"]) {
        expect(fs.existsSync(path.join(dir, entry))).toBe(false);
      }
    });

    it("drops a token link an older Argus created", () => {
      upsertClaudeAccount({ id: "abc" });
      const dir = accountConfigDir("abc");
      fs.mkdirSync(dir, { recursive: true });
      fs.symlinkSync(
        path.join(fakeHome, ".claude", ".credentials.json"),
        path.join(dir, ".credentials.json"),
      );

      ensureAccountConfigDir("abc");

      expect(fs.existsSync(path.join(dir, ".credentials.json"))).toBe(false);
    });

    it("keeps a token the account minted itself", () => {
      upsertClaudeAccount({ id: "abc" });
      const dir = accountConfigDir("abc");
      fs.mkdirSync(dir, { recursive: true });
      const own = path.join(dir, ".credentials.json");
      fs.writeFileSync(own, "{}");

      ensureAccountConfigDir("abc");

      expect(fs.existsSync(own)).toBe(true);
    });

    it("drops another org's managed policy links", () => {
      upsertClaudeAccount({ id: "abc" });
      const dir = accountConfigDir("abc");
      fs.mkdirSync(dir, { recursive: true });
      const policy = [
        "remote-settings.json",
        "remote-settings.json.signature.json",
        "remote-settings.json.synced-at",
        "policy-limits.json",
      ];
      for (const entry of policy) {
        const shared = path.join(fakeHome, ".claude", entry);
        fs.writeFileSync(shared, "{}");
        fs.symlinkSync(shared, path.join(dir, entry));
      }

      ensureAccountConfigDir("abc");

      for (const entry of policy) {
        expect(fs.existsSync(path.join(dir, entry))).toBe(false);
      }
    });
  });

  describe("envForAccount", () => {
    it("clears another account's namespace for the default account", () => {
      const env = envForAccount(DEFAULT_ACCOUNT_ID, {
        [CREDENTIAL_ENV]: accountCredentialDir("other"),
        [CONFIG_ENV]: accountConfigDir("other"),
        PATH: "/usr/bin",
      });

      expect(env[CREDENTIAL_ENV]).toBeUndefined();
      expect(env[CONFIG_ENV]).toBeUndefined();
      expect(env.PATH).toBe("/usr/bin");
    });

    it("leaves a config dir the user set themselves alone", () => {
      const env = envForAccount(DEFAULT_ACCOUNT_ID, {
        [CONFIG_ENV]: "/somewhere/else",
      });

      expect(env[CONFIG_ENV]).toBe("/somewhere/else");
    });

    it("overwrites an inherited namespace for a pinned account", () => {
      upsertClaudeAccount({ id: "abc" });
      const env = envForAccount("abc", { [CONFIG_ENV]: "/somewhere/else" });

      expect(env[CREDENTIAL_ENV]).toBe(accountCredentialDir("abc"));
      expect(env[CONFIG_ENV]).toBe(accountConfigDir("abc"));
    });

    it("names the shared plugins dir by its own path for every account", () => {
      upsertClaudeAccount({ id: "abc" });
      const env = envForAccount("abc", {});

      expect(env.CLAUDE_CODE_PLUGIN_CACHE_DIR).toBe(
        path.join(os.homedir(), ".claude", "plugins"),
      );
    });

    it("clears its plugins dir for the default account but keeps the user's", () => {
      const ours = path.join(os.homedir(), ".claude", "plugins");

      expect(
        envForAccount(DEFAULT_ACCOUNT_ID, {
          CLAUDE_CODE_PLUGIN_CACHE_DIR: ours,
        }).CLAUDE_CODE_PLUGIN_CACHE_DIR,
      ).toBeUndefined();
      expect(
        envForAccount(DEFAULT_ACCOUNT_ID, {
          CLAUDE_CODE_PLUGIN_CACHE_DIR: "/somewhere/else",
        }).CLAUDE_CODE_PLUGIN_CACHE_DIR,
      ).toBe("/somewhere/else");
    });
  });

  describe("account list", () => {
    it("round-trips accounts and the active id", () => {
      upsertClaudeAccount({ id: "one", email: "one@example.com" });
      upsertClaudeAccount({ id: "two", email: "two@example.com" });
      setActiveAccount("two");

      expect(listClaudeAccounts().map((a) => a.id)).toEqual(["one", "two"]);
      expect(getActiveAccountId()).toBe("two");
    });

    it("merges into an existing entry rather than duplicating it", () => {
      upsertClaudeAccount({ id: "one", email: "one@example.com" });
      upsertClaudeAccount({ id: "one", label: "Work" });

      const accounts = listClaudeAccounts();
      expect(accounts).toHaveLength(1);
      expect(accounts[0]).toMatchObject({
        email: "one@example.com",
        label: "Work",
      });
    });

    it("falls back to the default when the active account is gone", () => {
      expect(getActiveAccountId()).toBe(DEFAULT_ACCOUNT_ID);
    });

    it("rejects an unknown active account", () => {
      expect(() => setActiveAccount("nope")).toThrow();
    });
  });

  describe("applyActiveAccountToProcessEnv", () => {
    it("sets the namespace for a non-default active account", () => {
      upsertClaudeAccount({ id: "one" });
      setActiveAccount("one");
      applyActiveAccountToProcessEnv();

      expect(process.env[CREDENTIAL_ENV]).toBe(accountCredentialDir("one"));
      expect(process.env[CONFIG_ENV]).toBe(accountConfigDir("one"));
    });

    it("clears the namespace for the default account", () => {
      upsertClaudeAccount({ id: DEFAULT_ACCOUNT_ID });
      process.env[CREDENTIAL_ENV] = accountCredentialDir("stale");
      setActiveAccount(DEFAULT_ACCOUNT_ID);
      applyActiveAccountToProcessEnv();

      expect(process.env[CREDENTIAL_ENV]).toBeUndefined();
    });
  });

  describe("classifyRunFailure", () => {
    it("reads an expired-session message as needing re-auth", () => {
      expect(
        classifyRunFailure("OAuth session expired and could not be refreshed"),
      ).toBe("reauth");
    });

    it("ignores ordinary output", () => {
      expect(classifyRunFailure("npm warn deprecated")).toBe("unknown");
    });

    it("reads a spent quota as rate_limited, not reauth", () => {
      expect(
        classifyRunFailure(
          "You've hit your weekly limit · resets 6pm (Europe/Amsterdam)",
        ),
      ).toBe("rate_limited");
    });

    it("prefers the quota reading when a limit error also says to log in", () => {
      expect(
        classifyRunFailure(
          "429 Too Many Requests: usage limit exceeded. Please run `/login`",
        ),
      ).toBe("rate_limited");
    });

    it("does not read a bare number as a status code", () => {
      expect(
        classifyRunFailure("watching 4291 files, server on port 4290"),
      ).toBe("unknown");
    });
  });

  describe("classifyStreamLine", () => {
    it("reads the CLI's rate-limit envelope", () => {
      const line = JSON.stringify({
        type: "assistant",
        error: "rate_limit",
        message: {
          content: [{ type: "text", text: "You've hit your session limit" }],
        },
      });
      expect(classifyStreamLine(line)).toBe("rate_limited");
    });

    it("reads a failed auth envelope as needing re-auth", () => {
      const line = JSON.stringify({
        type: "assistant",
        error: "authentication_failed",
      });
      expect(classifyStreamLine(line)).toBe("reauth");
    });

    it("reads an errored result by its text", () => {
      const line = JSON.stringify({
        type: "result",
        is_error: true,
        result: "You've hit your weekly limit · resets 6pm",
      });
      expect(classifyStreamLine(line)).toBe("rate_limited");
    });

    it("ignores limit text quoted in tool output or assistant prose", () => {
      const tool = JSON.stringify({
        type: "user",
        message: {
          content: [
            {
              type: "tool_result",
              is_error: true,
              content: "usage limit authentication_error",
            },
          ],
        },
      });
      const prose = JSON.stringify({
        type: "assistant",
        message: {
          content: [{ type: "text", text: "You've hit your weekly limit" }],
        },
      });
      expect(classifyStreamLine(tool)).toBe("unknown");
      expect(classifyStreamLine(prose)).toBe("unknown");
    });
  });

  describe("recordAuthOutcome", () => {
    it("says when a badge moved, so a repeated failure stays quiet", () => {
      upsertClaudeAccount({ id: "one" });

      expect(recordAuthOutcome("one", "reauth")).toBe(true);
      expect(getClaudeAccount("one")?.needs_reauth).toBe(true);
      expect(recordAuthOutcome("one", "reauth")).toBe(false);
    });

    it("keeps a spent quota separate from a dead token", () => {
      upsertClaudeAccount({ id: "one" });
      recordAuthOutcome("one", "reauth");
      recordAuthOutcome("one", "rate_limited");

      const account = getClaudeAccount("one");
      expect(account?.rate_limited).toBe(true);
      // A working credential under a spent quota — the reauth badge was wrong.
      expect(account?.needs_reauth).toBe(false);
    });

    it("clears both flags together once the account works", () => {
      upsertClaudeAccount({ id: "one" });
      recordAuthOutcome("one", "reauth");
      recordAuthOutcome("one", "rate_limited");
      clearAuthFailure("one");

      const account = getClaudeAccount("one");
      expect(account?.needs_reauth).toBe(false);
      expect(account?.rate_limited).toBe(false);
    });

    it("leaves the flags alone on an unrecognisable outcome", () => {
      upsertClaudeAccount({ id: "one" });
      recordAuthOutcome("one", "reauth");

      expect(recordAuthOutcome("one", "unknown")).toBe(false);
      expect(getClaudeAccount("one")?.needs_reauth).toBe(true);
    });
  });

  describe("identityFromConfig", () => {
    it("reads who the account is from its own config", () => {
      upsertClaudeAccount({ id: "one" });
      const dir = accountConfigDir("one");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, ".claude.json"),
        JSON.stringify({
          oauthAccount: {
            emailAddress: "someone@example.com",
            organizationName: "Acme Inc",
            organizationType: "claude_team",
            organizationUuid: "org-1",
          },
        }),
      );

      expect(refreshAllAccountIdentities()).toEqual([
        expect.objectContaining({
          email: "someone@example.com",
          id: "one",
          org_name: "Acme Inc",
          subscription_type: "team",
        }),
      ]);
    });

    it("leaves a row alone when its config has no identity", () => {
      upsertClaudeAccount({ email: "stale@example.com", id: "one" });

      refreshAllAccountIdentities();

      expect(listClaudeAccounts()[0]?.email).toBe("stale@example.com");
    });
  });

  describe("resolveAccountForSession", () => {
    beforeEach(() => {
      upsertClaudeAccount({ id: "one" });
      upsertClaudeAccount({ id: "two" });
      setActiveAccount("one");
    });

    it("uses the pinned account", () => {
      expect(resolveAccountForSession({ claude_account_id: "two" })).toBe(
        "two",
      );
    });

    it("follows the active account when unpinned", () => {
      expect(resolveAccountForSession({ claude_account_id: null })).toBe("one");
      expect(resolveAccountForSession(null)).toBe("one");
    });

    it("uses the project default under a pin and over the active account", () => {
      upsertClaudeAccount({ id: "two", email: "two@example.com" });
      expect(resolveSessionAccount(null, "two")).toEqual({
        accountId: "two",
        source: "project",
      });
      expect(
        resolveSessionAccount({ claude_account_id: "one" }, "two"),
      ).toEqual({ accountId: "one", source: "session" });
    });

    it("skips a project default that is unknown or signed out", () => {
      upsertClaudeAccount({ id: "two", needs_reauth: true });
      expect(resolveSessionAccount(null, "two")).toEqual({
        accountId: "one",
        source: "active",
      });
      expect(resolveAccountForSession(null, "gone")).toBe("one");
    });

    it("ignores a pin to an account that no longer exists", () => {
      expect(resolveAccountForSession({ claude_account_id: "gone" })).toBe(
        "one",
      );
    });
  });

  describe("accountFallbackOrder", () => {
    it("starts with the preferred account and pushes limited ones last", () => {
      upsertClaudeAccount({ id: "a", rate_limited: true });
      upsertClaudeAccount({ id: "b" });
      upsertClaudeAccount({ id: "c" });
      expect(accountFallbackOrder("c")).toEqual(["c", "b", "a"]);
      expect(accountFallbackOrder("a")).toEqual(["b", "c", "a"]);
    });

    it("skips accounts that need a re-login", () => {
      upsertClaudeAccount({ id: "a" });
      upsertClaudeAccount({ id: "b", needs_reauth: true });
      expect(accountFallbackOrder("a")).toEqual(["a"]);
    });

    it("falls back to the preferred id with no stored accounts", () => {
      expect(accountFallbackOrder(DEFAULT_ACCOUNT_ID)).toEqual([
        DEFAULT_ACCOUNT_ID,
      ]);
    });
  });
});
