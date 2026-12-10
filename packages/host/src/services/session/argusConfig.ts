/**
 * A project's config, stored on this machine by the host. Everything that
 * reads project config goes through `loadArgusConfig`. A repo's checked-in
 * config file from older versions is imported once and never read again.
 *
 * Split out of `setup.ts` — the setup pipeline needs a terminal and the
 * terminal needs the config, so keeping both in one file was a cycle.
 */

import fs from "node:fs";
import path from "node:path";
import { info, warn } from "@argus/host/logger";
import { emitHostEvent } from "../../bus";
import { appState } from "../../state";
import { loadAppSettings } from "../appSettings/store";
import { capture } from "../telemetry/telemetry";
import {
  type HostArgusConfig,
  isRepoConfigMigrated,
  loadHostArgusConfig,
  markRepoConfigMigrated,
  saveHostArgusConfig,
} from "../userProjectSettings/store";
import { normalizeNewAgentWorkspace } from "./argusConfigNormalize";
import {
  applyDefaults,
  mergeConfig,
  parseArgusConfig,
} from "./argusConfigParse";
import { readDefaultBranch } from "./defaultBranch";
import { type ArgusConfig, defaultArgusConfig, type Session } from "./models";

type RawConfig = Record<string, unknown>;

/** A project's config as the Project Settings sheet shows it. */
export interface ProjectConfig {
  /** The config, in the same JSON format Export writes. */
  config: RawConfig;
}

/** Every key `parseArgusConfig` owns, by the name it has in the parsed config. */
const CONFIG_KEYS = new Set(Object.keys(defaultArgusConfig()));

/** `workspace_port_env` is the old name of `workspace_env`. */
function configKey(key: string): string {
  return key === "workspace_port_env" ? "workspace_env" : key;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/**
 * The config for a repo root or one of its worktrees: its project's stored
 * config. Returns the default (empty) config if nothing is stored.
 */
export function loadArgusConfig(dir: string): ArgusConfig {
  const root = projectRootFor(dir);
  const raw = hostLayer(root);
  if (!raw) {
    return applyDefaults(defaultArgusConfig());
  }
  try {
    return applyDefaults(parseArgusConfig(raw));
  } catch (e) {
    throw `Failed to read the project settings: ${e}`;
  }
}

/**
 * Return true when `branch` is listed as a protected branch in the project's
 * config, or is the default branch of a project that protects it. Used to
 * gate the direct merge flow.
 */
export function isBranchProtected(
  repoRoot: string,
  branch: string | null | undefined,
): boolean {
  if (!branch) {
    return false;
  }
  try {
    const config = loadArgusConfig(repoRoot);

    return (
      config.protected_branches.includes(branch) ||
      (config.protect_default_branch === true &&
        readDefaultBranch(repoRoot) === branch)
    );
  } catch {
    return false;
  }
}

/** True when the project protects its default branch and `branch` is it. */
export function isPushLocked(
  repoRoot: string,
  branch: string | null | undefined,
): boolean {
  if (!branch) {
    return false;
  }
  try {
    return (
      loadArgusConfig(repoRoot).protect_default_branch === true &&
      readDefaultBranch(repoRoot) === branch
    );
  } catch {
    return false;
  }
}

/**
 * Refuse a session's push the project's settings rule out. `ref` is what
 * git is told to push; absent, or `HEAD`, it is the session's own branch.
 */
export function assertSessionPushAllowed(id: string, ref?: string): void {
  const ws = appState.sessions.get(id);
  if (!ws) {
    return;
  }
  const target = ref
    ?.split(":")
    .pop()
    ?.replace(/^refs\/heads\//, "");
  assertPushAllowed(
    ws.repo_root,
    !target || target === "HEAD" ? ws.branch : target,
  );
}

/** Refuse a push the project's settings rule out. */
export function assertPushAllowed(
  repoRoot: string,
  branch: string | null | undefined,
): void {
  if (isPushLocked(repoRoot, branch)) {
    capture("default_branch_push_refused");
    throw (
      `This project doesn't push '${branch}' from Argus. ` +
      `Push a branch of your own and open a pull request instead.`
    );
  }
}

/** A worktree's project root, so it shares its project's stored config. */
function projectRootFor(dir: string): string {
  const resolved = path.resolve(dir);
  for (const session of appState.sessions.values()) {
    if (session.path && path.resolve(session.path) === resolved) {
      return session.repo_root;
    }
  }

  return dir;
}

function readJsonObject(file: string): RawConfig | null {
  if (!fs.existsSync(file)) {
    return null;
  }

  return asObject(JSON.parse(fs.readFileSync(file, "utf8")));
}

function asObject(value: unknown): RawConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw "expected a JSON object";
  }

  return value as RawConfig;
}

/**
 * The project's stored config, after the one-time imports of the files older
 * versions read from the repo: `.argus.local.json` when nothing is stored yet,
 * then the checked-in `.argus.json` under whatever is stored.
 */
function hostLayer(root: string): HostArgusConfig | undefined {
  const stored = loadHostArgusConfig(root) ?? importLocalFile(root);

  return isRepoConfigMigrated(root) ? stored : importRepoFile(root, stored);
}

function importLocalFile(root: string): HostArgusConfig | undefined {
  const localPath = path.join(root, ".argus.local.json");
  let local: RawConfig | null;
  try {
    local = readJsonObject(localPath);
    if (local) {
      parseArgusConfig(local);
    }
  } catch (e) {
    warn(`Not importing ${localPath}: ${e}`);
    capture("project_config_local_migrated", { success: false });

    return undefined;
  }
  if (!local) {
    return undefined;
  }
  saveHostArgusConfig(root, local);
  info(`Imported ${localPath} into the project's stored settings`);
  capture("project_config_local_migrated", { success: true });

  return local;
}

/**
 * Import a checked-in `.argus.json` once, layered under the stored config the
 * way older versions merged the two, so the effective settings don't change.
 * Marked done either way: the repo file is never read again.
 */
function importRepoFile(
  root: string,
  stored: HostArgusConfig | undefined,
): HostArgusConfig | undefined {
  const repoPath = path.join(root, ".argus.json");
  let repo: RawConfig | null;
  let merged: RawConfig;
  try {
    repo = readJsonObject(repoPath);
    if (!repo) {
      return stored;
    }
    merged = layered(repo, stored ?? {});
  } catch (e) {
    warn(`Not importing ${repoPath}: ${e}`);
    markRepoConfigMigrated(root);
    capture("project_config_repo_migrated", {
      success: false,
      had_stored: stored !== undefined,
    });

    return stored;
  }
  saveHostArgusConfig(root, merged);
  markRepoConfigMigrated(root);
  info(`Imported ${repoPath} into the project's stored settings`);
  capture("project_config_repo_migrated", {
    success: true,
    had_stored: stored !== undefined,
  });

  return merged;
}

/** `over` merged over `under`, as one raw config. */
function layered(under: RawConfig, over: RawConfig): RawConfig {
  const config = mergeConfig(parseArgusConfig(under), parseArgusConfig(over));

  return { ...unknownKeys(under), ...unknownKeys(over), ...toRaw(config) };
}

// ---------------------------------------------------------------------------
// Project Settings
// ---------------------------------------------------------------------------

/** The project's config, with keys Argus doesn't read kept for a round trip. */
export function getProjectConfig(repoRoot: string): ProjectConfig {
  const raw = hostLayer(repoRoot) ?? {};

  return {
    config: { ...unknownKeys(raw), ...toRaw(loadArgusConfig(repoRoot)) },
  };
}

/** Whether anything is stored for the project yet. */
export function hasStoredProjectConfig(repoRoot: string): boolean {
  return Object.keys(hostLayer(repoRoot) ?? {}).length > 0;
}

/** Store `config` as this project's config. */
export function saveProjectConfig(
  repoRoot: string,
  config: RawConfig,
): ProjectConfig {
  parseArgusConfig(config);
  storeProjectLayer(repoRoot, withoutNulls(config));

  return getProjectConfig(repoRoot);
}

/**
 * Store this project's config layer and announce it with the keys whose
 * stored value changed, so listeners can skip saves that don't concern them.
 */
export function storeProjectLayer(repoRoot: string, layer: RawConfig): void {
  const before = loadHostArgusConfig(repoRoot) ?? {};
  const keys = [...new Set([...Object.keys(before), ...Object.keys(layer)])]
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(layer[k]))
    .map(configKey);
  saveHostArgusConfig(repoRoot, layer);
  if (keys.includes("claude_account_id")) {
    capture("project_default_account_changed", {
      action: layer.claude_account_id ? "set" : "cleared",
    });
    emitHostEvent("project:account");
  }
  emitHostEvent("argus_config:changed", { repoRoot, keys });
}

/** The project's config as the text of an `argus.json` file. */
export function exportProjectConfig(repoRoot: string): string {
  const project = getProjectConfig(repoRoot);
  capture("project_config_transferred", {
    action: "export",
    outcome: "success",
  });

  return `${JSON.stringify(project.config, null, 2)}\n`;
}

/** Replace this project's stored config with an `argus.json` file's contents. */
export function importProjectConfig(
  repoRoot: string,
  content: string,
): ProjectConfig {
  const fail = (outcome: "invalid_config" | "invalid_json", e: unknown) => {
    capture("project_config_transferred", { action: "import", outcome });

    return outcome === "invalid_json"
      ? `Not a valid argus.json: ${e}`
      : `Invalid project config: ${e}`;
  };

  let parsed: RawConfig;
  try {
    parsed = asObject(JSON.parse(content));
  } catch (e) {
    throw fail("invalid_json", e);
  }
  try {
    parseArgusConfig(parsed);
  } catch (e) {
    throw fail("invalid_config", e);
  }

  storeProjectLayer(repoRoot, withoutNulls(parsed));
  const result = getProjectConfig(repoRoot);
  capture("project_config_transferred", {
    action: "import",
    outcome: "success",
  });

  return result;
}

/** Keys Argus doesn't read, kept so they survive a round trip. */
function unknownKeys(raw: RawConfig): RawConfig {
  return Object.fromEntries(
    Object.entries(raw).filter(([key]) => !CONFIG_KEYS.has(configKey(key))),
  );
}

/** A parsed config in its JSON format, without empty or default values. */
function toRaw(config: ArgusConfig): RawConfig {
  const out: RawConfig = {};
  const setup = Object.fromEntries(
    Object.entries(config.setup).filter(([, v]) => !isEmpty(v)),
  );
  if (!isEmpty(setup)) {
    out.setup = setup;
  }
  for (const [key, value] of Object.entries(config)) {
    if (key === "setup" || isEmpty(value) || value === false) {
      continue;
    }
    out[key] = value;
  }

  return out;
}

function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }

  return typeof value === "object" && Object.keys(value).length === 0;
}

function withoutNulls(raw: RawConfig): RawConfig {
  return Object.fromEntries(
    Object.entries(raw).filter(([, v]) => v !== null && v !== undefined),
  );
}

/**
 * Marks a repo's sessions with what the project's config decides for them:
 * what it won't let them do with their branches, and where an agent started
 * from the project root works by default. The config and default branch are
 * read once for the whole list.
 */
export function projectSessionFlags(
  repoRoot: string,
): (session: Session) => Session {
  let config: ArgusConfig | null = null;
  try {
    config = loadArgusConfig(repoRoot);
  } catch {
    // An unreadable config locks nothing.
  }
  const protectedSet = new Set(config?.protected_branches ?? []);
  const lockedDefault =
    config?.protect_default_branch === true
      ? readDefaultBranch(repoRoot)
      : null;
  if (lockedDefault) {
    protectedSet.add(lockedDefault);
  }

  const newAgentWorkspace =
    config?.new_agent_workspace ??
    normalizeNewAgentWorkspace(loadAppSettings().new_agent_workspace) ??
    "current";

  return (session) => ({
    ...session,
    ...(session.kind === "project_root"
      ? { new_agent_workspace: newAgentWorkspace }
      : {}),
    push_locked: lockedDefault !== null && session.branch === lockedDefault,
    merge_locked:
      session.kind === "worktree" &&
      !!session.base_branch &&
      protectedSet.has(session.base_branch),
  });
}
