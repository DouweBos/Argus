/**
 * Reading and changing settings on the assistant's behalf, one scope at a
 * time, each change recorded so the user can undo it from the chat.
 */

import type { AppSettings } from "../appSettings/store";
import type { UserProjectSettings } from "../userProjectSettings/store";
import type {
  AssistantChange,
  AssistantChangeDelta,
  AssistantSettingScope,
} from "@argus/remote-protocol";
import { emitHostEvent } from "@argus/host/bus";
import { appState } from "../../state";
import { loadAppSettings, saveAppSettings } from "../appSettings/store";
import { getProjectConfig, saveProjectConfig } from "../session/argusConfig";
import {
  loadHostArgusConfig,
  loadUserProjectSettings,
  saveHostArgusConfig,
  saveUserProjectSettings,
} from "../userProjectSettings/store";
import { HIDDEN_KEYS, isWritableKey, SCOPE_SCHEMAS } from "./catalog";
import {
  readMacPreferences,
  validateMacPatch,
  writeMacPreferences,
} from "./macPrefs";
import { recordChange } from "./undo";

type Values = Record<string, unknown>;

function requireProject(scope: string, repoRoot?: string | null): string {
  if (!repoRoot) {
    throw `The ${scope} scope needs repo_root: the project's path, from list_projects.`;
  }
  if (!appState.repoRoots.has(repoRoot)) {
    throw `Unknown project: ${repoRoot}. Use list_projects for the paths.`;
  }

  return repoRoot;
}

function visible(scope: keyof typeof SCOPE_SCHEMAS, values: Values): Values {
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => !HIDDEN_KEYS[scope].has(key)),
  );
}

/** A scope's current values, secrets and read-only leftovers left out. */
export function readSettings(
  scope: AssistantSettingScope,
  repoRoot?: string | null,
): Values {
  switch (scope) {
    case "app":
      return visible("app", { ...loadAppSettings() });
    case "project":
      return visible(
        "project",
        getProjectConfig(requireProject(scope, repoRoot)).config,
      );
    case "user_project":
      return visible(
        "user_project",
        loadUserProjectSettings(requireProject(scope, repoRoot)) as Values,
      );
    case "mac":
      return readMacPreferences();
  }
}

/** Every key must be one the catalog lists, and its value must fit its type. */
function validate(scope: keyof typeof SCOPE_SCHEMAS, patch: Values): void {
  const keys = Object.keys(patch);
  if (keys.length === 0) {
    throw "Nothing to change: the patch is empty.";
  }
  for (const key of keys) {
    if (!isWritableKey(scope, key)) {
      throw `Unknown ${scope} setting: ${key}. Only the keys in the settings catalog can be changed.`;
    }
    const value = patch[key];
    // Project values are checked whole by the config parser, which knows the
    // `.argus.json` spelling the schema's normalized shape doesn't.
    if (value === null || scope === "project") {
      continue;
    }
    const field = SCOPE_SCHEMAS[scope].shape[
      key as keyof (typeof SCOPE_SCHEMAS)[typeof scope]["shape"]
    ] as { safeParse: (v: unknown) => { success: boolean } };
    if (!field.safeParse(value).success) {
      throw `Invalid value for ${scope}.${key}: ${JSON.stringify(value)}.`;
    }
  }
}

function deltas(before: Values, patch: Values): AssistantChangeDelta[] {
  return Object.keys(patch).map((key) => ({
    key,
    before: before[key],
    after: patch[key] ?? undefined,
  }));
}

/** Null clears a setting back to its default. */
function withUnsets(patch: Values): Values {
  return Object.fromEntries(
    Object.entries(patch).map(([k, v]) => [k, v ?? undefined]),
  );
}

function write(
  scope: AssistantSettingScope,
  repoRoot: string | null,
  patch: Values,
): void {
  switch (scope) {
    case "app":
      saveAppSettings(withUnsets(patch) as AppSettings);
      break;
    case "project": {
      const root = requireProject(scope, repoRoot);
      const desired = { ...getProjectConfig(root).config, ...patch };
      saveProjectConfig(root, desired, Object.keys(patch));
      break;
    }
    case "user_project":
      saveUserProjectSettings(
        requireProject(scope, repoRoot),
        withUnsets(patch) as UserProjectSettings,
      );
      break;
    case "mac":
      writeMacPreferences(patch);
      break;
  }
}

/** Apply `patch` to `scope` and keep what it replaced for undo. */
export function updateSettings(
  scope: AssistantSettingScope,
  patch: Values,
  repoRoot?: string | null,
): AssistantChange {
  if (scope === "mac") {
    validateMacPatch(patch);
  } else {
    validate(scope, patch);
  }
  const root =
    scope === "app" || scope === "mac" ? null : requireProject(scope, repoRoot);
  const before = readSettings(scope, root);
  const layerBefore = scope === "project" ? hostLayer(root) : null;
  write(scope, root, patch);
  const changed = deltas(before, patch);

  return recordChange(
    {
      kind: "setting",
      action: "update",
      scope,
      repo_root: root,
      subject: null,
      deltas: changed,
    },
    () => {
      if (layerBefore) {
        restoreProjectKeys(root, layerBefore, changed);
      } else {
        write(
          scope,
          root,
          Object.fromEntries(changed.map((d) => [d.key, d.before ?? null])),
        );
      }
    },
  );
}

function hostLayer(repoRoot: string | null): Values {
  return repoRoot ? { ...(loadHostArgusConfig(repoRoot) ?? {}) } : {};
}

/** Keys the repo's `.argus.json` set go back to following it. */
function restoreProjectKeys(
  repoRoot: string | null,
  before: Values,
  changes: AssistantChangeDelta[],
): void {
  const root = requireProject("project", repoRoot);
  const changed = new Set(changes.map((d) => d.key));
  const kept = Object.entries(hostLayer(root)).filter(([k]) => !changed.has(k));
  const restored = Object.entries(before).filter(([k]) => changed.has(k));
  saveHostArgusConfig(root, Object.fromEntries([...kept, ...restored]));
  emitHostEvent("argus_config:changed", { repoRoot: root });
}
