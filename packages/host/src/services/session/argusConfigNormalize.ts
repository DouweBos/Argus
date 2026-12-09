/**
 * Turning whatever `.argus.json` actually contains into a valid config.
 *
 * Every function here is total: hostile, partial or plain wrong input yields a
 * sane value, never a throw. Kept apart from `argusConfig.ts` so the loading
 * and merging logic stays readable next to ~20 field normalizers.
 */

import type {
  BrowserPresetConfig,
  LlmConfig,
  ProjectAutomationConfig,
  RelatedProject,
  ReleaseNoteFormat,
  ReleaseNoteLabelConfig,
  ReleaseNoteLabelTone,
  ReleaseNotePatternConfig,
  RunCommand,
  SetupCopyEntry,
  SimulatorDeeplinkConfig,
  TeardownConfig,
  WorkspaceEnvConfig,
  WorktreePoolConfig,
  DiskCleanupConfig,
  DisposableRule,
} from "./models";
import type { NewAgentWorkspace } from "@argus/remote-protocol";
import { warn } from "@argus/host/logger";
import { isAutonomyLevel } from "../automation/guardrails";
import { ACP_PRESETS } from "../llm/runners/acp/presets";

/**
 * Normalise `workspace_env` from its possible JSON forms into an array.
 * Accepts: null/undefined, a single object, or an array.
 */
export function normalizeWorkspaceEnv(raw: unknown): WorkspaceEnvConfig[] {
  if (raw == null) {
    return [];
  }
  if (Array.isArray(raw)) {
    return raw as WorkspaceEnvConfig[];
  }
  if (typeof raw === "object") {
    return [raw as WorkspaceEnvConfig];
  }

  return [];
}

/**
 * Normalise the optional `automations` block. An unparseable ceiling is
 * dropped rather than defaulted — a typo must never raise what a repo allows.
 */
export function normalizeProjectAutomations(
  input: unknown,
): ProjectAutomationConfig | null {
  if (!input || typeof input !== "object") {
    return null;
  }
  const raw = input as Record<string, unknown>;
  const ceiling = isAutonomyLevel(raw.autonomy_ceiling)
    ? raw.autonomy_ceiling
    : null;
  const disabled = stringList(raw.disabled);
  const denylist = stringList(raw.path_denylist);
  if (!ceiling && disabled.length === 0 && denylist.length === 0) {
    return null;
  }

  return {
    ...(ceiling ? { autonomy_ceiling: ceiling } : {}),
    ...(disabled.length > 0 ? { disabled } : {}),
    ...(denylist.length > 0 ? { path_denylist: denylist } : {}),
  };
}

/** Gitignore-style patterns; negations and `..` could widen what survives, so they're dropped. */
export function normalizeKeepGlobs(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") {
      continue;
    }
    const glob = entry.trim();
    if (
      !glob ||
      glob.startsWith("!") ||
      glob.startsWith("#") ||
      glob.split(/[\\/]/).includes("..") ||
      glob === ".git" ||
      out.includes(glob)
    ) {
      continue;
    }
    out.push(glob);
  }

  return out;
}

export function normalizeWorktreePool(
  input: unknown,
): WorktreePoolConfig | null {
  if (!input || typeof input !== "object") {
    return null;
  }
  const raw = input as Record<string, unknown>;
  const keep = normalizeKeepGlobs(raw.keep);
  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : null;
  if (enabled === null && keep.length === 0) {
    return null;
  }

  return {
    ...(enabled !== null ? { enabled } : {}),
    ...(keep.length > 0 ? { keep } : {}),
  };
}

/** Rules whose glob could reach outside a worktree are dropped here and again where they're applied. */
export function normalizeDiskCleanup(input: unknown): DiskCleanupConfig | null {
  if (!input || typeof input !== "object") {
    return null;
  }
  const raw = (input as Record<string, unknown>).disposable;
  if (!Array.isArray(raw)) {
    return null;
  }
  const rules: DisposableRule[] = [];
  for (const entry of raw) {
    const obj =
      typeof entry === "string"
        ? { glob: entry }
        : (entry as Record<string, unknown> | null);
    const glob = typeof obj?.glob === "string" ? obj.glob.trim() : "";
    const parts = glob.split(/[\\/]/);
    if (
      !glob ||
      glob.startsWith("/") ||
      glob.startsWith("!") ||
      parts.includes("..") ||
      parts.includes(".git")
    ) {
      continue;
    }
    const days = Number(obj?.older_than_days);
    rules.push({
      glob,
      ...(Number.isFinite(days) && days > 0
        ? { older_than_days: Math.floor(days) }
        : {}),
    });
  }

  return rules.length > 0 ? { disposable: rules } : null;
}

export function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim());
}

/**
 * Normalise the optional `tools.disabled` list. Anything that isn't a
 * non-empty string is dropped; we don't validate against the registry here
 * because the renderer is what consumes this and unknown ids are harmless.
 */
export function normalizeToolsConfig(
  input: unknown,
): { disabled?: string[] } | null {
  if (!input || typeof input !== "object") {
    return null;
  }
  const disabled = (input as { disabled?: unknown }).disabled;
  if (!Array.isArray(disabled)) {
    return null;
  }
  const cleaned = disabled
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim());
  if (cleaned.length === 0) {
    return null;
  }

  return { disabled: cleaned };
}

/** `teardown` block: trimmed non-empty commands, null when there are none. */
export function normalizeTeardownConfig(input: unknown): TeardownConfig | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }
  const raw = (input as Record<string, unknown>).commands;
  const commands = Array.isArray(raw)
    ? raw
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim())
        .filter((x) => x.length > 0)
    : [];

  return commands.length ? { commands } : null;
}

/**
 * Known runner ids for parse-time validation. Unknown ids are NOT a hard
 * fail — the resolver falls back to the app default — but we log a warning
 * so users notice typos before an agent fails to spawn.
 */
export const KNOWN_RUNNER_IDS = new Set<string>([
  "claude-code",
  "codex",
  ...ACP_PRESETS.map((p) => p.id),
]);

/**
 * Normalise the optional `llm` block. Both `runner` and `model` are
 * optional strings; any other shape is rejected with a clear error.
 * Returns `null` when the block is absent or both fields are empty so
 * the resolver cascade can fall through cleanly.
 */
export function normalizeLlmConfig(
  raw: unknown,
  repoRoot: string,
): LlmConfig | null {
  if (raw == null) {
    return null;
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw `llm in ${repoRoot}/.argus.json must be an object with optional "runner" and "model" string fields.`;
  }
  const obj = raw as Record<string, unknown>;
  let runner: string | null = null;
  if (obj.runner != null) {
    if (typeof obj.runner !== "string") {
      throw `llm.runner in ${repoRoot}/.argus.json must be a string (e.g. "claude-code").`;
    }
    const trimmed = obj.runner.trim();
    if (trimmed) {
      runner = trimmed;
      if (!KNOWN_RUNNER_IDS.has(trimmed)) {
        warn(
          `llm.runner "${trimmed}" in ${repoRoot}/.argus.json is not a known runner id — the resolver will fall back to the app default.`,
        );
      }
    }
  }
  let model: string | null = null;
  if (obj.model != null) {
    if (typeof obj.model !== "string") {
      throw `llm.model in ${repoRoot}/.argus.json must be a string.`;
    }
    const trimmed = obj.model.trim();
    if (trimmed) {
      model = trimmed;
    }
  }
  if (runner == null && model == null) {
    return null;
  }

  return {
    ...(runner != null ? { runner } : {}),
    ...(model != null ? { model } : {}),
  };
}

/**
 * Normalise `simulator_deeplinks`. Each entry is either a leaf
 * `{ label, url }` link or a folder `{ label, children: [...] }` grouping
 * nested entries (folders may contain folders). Empty/missing field is
 * fine (returns `[]`); malformed entries throw a descriptive error.
 */
export function normalizeSimulatorDeeplinks(
  raw: unknown,
  repoRoot: string,
): SimulatorDeeplinkConfig[] {
  if (raw == null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw `simulator_deeplinks in ${repoRoot}/.argus.json must be an array.`;
  }

  return raw.map((entry, i) =>
    normalizeSimulatorDeeplinkEntry(
      entry,
      repoRoot,
      `simulator_deeplinks[${i}]`,
    ),
  );
}

export function normalizeSimulatorDeeplinkEntry(
  entry: unknown,
  repoRoot: string,
  trail: string,
): SimulatorDeeplinkConfig {
  if (entry == null || typeof entry !== "object") {
    throw `${trail} in ${repoRoot}/.argus.json must be a { label, url } or { label, children } object.`;
  }
  const obj = entry as Record<string, unknown>;
  const label = typeof obj.label === "string" ? obj.label.trim() : "";
  if (!label) {
    throw `${trail}.label in ${repoRoot}/.argus.json must be a non-empty string.`;
  }
  const hasChildren = obj.children !== undefined;
  const hasUrl = obj.url !== undefined;
  if (hasChildren && hasUrl) {
    throw `${trail} in ${repoRoot}/.argus.json must have either "url" (leaf) or "children" (folder), not both.`;
  }
  if (hasChildren) {
    if (!Array.isArray(obj.children)) {
      throw `${trail}.children in ${repoRoot}/.argus.json must be an array.`;
    }
    const children = (obj.children as unknown[]).map((child, j) =>
      normalizeSimulatorDeeplinkEntry(
        child,
        repoRoot,
        `${trail}.children[${j}]`,
      ),
    );

    return { label, children };
  }
  const url = typeof obj.url === "string" ? obj.url.trim() : "";
  if (!url) {
    throw `${trail}.url in ${repoRoot}/.argus.json must be a non-empty string (or use "children" for a folder).`;
  }

  return { label, url };
}

/**
 * Normalise `release_note_patterns`. Each entry is either a bare glob
 * string (no labels, regex-format default) or a structured object
 * `{ glob, format?, labels? }`. Returns `[]` when absent so the session
 * home screen falls back to changesets.
 */
export function normalizeReleaseNotePatterns(
  raw: unknown,
  repoRoot: string,
): ReleaseNotePatternConfig[] {
  if (raw == null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw `release_note_patterns in ${repoRoot}/.argus.json must be an array.`;
  }
  const out: ReleaseNotePatternConfig[] = [];
  const seen = new Set<string>();
  raw.forEach((entry, i) => {
    const normalized = normalizeReleaseNotePattern(entry, repoRoot, i);
    if (!normalized || seen.has(normalized.glob)) {
      return;
    }
    seen.add(normalized.glob);
    out.push(normalized);
  });

  return out;
}

export function normalizeReleaseNotePattern(
  raw: unknown,
  repoRoot: string,
  i: number,
): ReleaseNotePatternConfig | null {
  if (typeof raw === "string") {
    const glob = raw.trim();

    return glob ? { glob, format: "changesets", labels: [] } : null;
  }
  if (raw == null || typeof raw !== "object") {
    throw `release_note_patterns[${i}] in ${repoRoot}/.argus.json must be a glob string or { glob, format?, labels? } object.`;
  }
  const obj = raw as Record<string, unknown>;
  const glob = typeof obj.glob === "string" ? obj.glob.trim() : "";
  if (!glob) {
    throw `release_note_patterns[${i}].glob in ${repoRoot}/.argus.json must be a non-empty string.`;
  }
  const format = normalizeReleaseNoteFormat(obj.format, repoRoot, i);
  const labels = normalizeReleaseNoteLabels(obj.labels, repoRoot, i);

  return { glob, format, labels };
}

export function normalizeReleaseNoteFormat(
  raw: unknown,
  repoRoot: string,
  i: number,
): ReleaseNoteFormat {
  if (raw == null) {
    return "changesets";
  }
  if (
    raw === "regex" ||
    raw === "json" ||
    raw === "yaml" ||
    raw === "xml" ||
    raw === "changesets"
  ) {
    return raw;
  }
  throw `release_note_patterns[${i}].format in ${repoRoot}/.argus.json must be one of "regex", "json", "yaml", "xml", "changesets".`;
}

export function normalizeReleaseNoteLabels(
  raw: unknown,
  repoRoot: string,
  i: number,
): ReleaseNoteLabelConfig[] {
  if (raw == null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw `release_note_patterns[${i}].labels in ${repoRoot}/.argus.json must be an array.`;
  }

  return raw.map((entry, j) => {
    if (entry == null || typeof entry !== "object") {
      throw `release_note_patterns[${i}].labels[${j}] in ${repoRoot}/.argus.json must be an object.`;
    }
    const obj = entry as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    const selector =
      typeof obj.selector === "string" ? obj.selector.trim() : "";
    if (!name) {
      throw `release_note_patterns[${i}].labels[${j}].name in ${repoRoot}/.argus.json must be a non-empty string.`;
    }
    if (!selector) {
      throw `release_note_patterns[${i}].labels[${j}].selector in ${repoRoot}/.argus.json must be a non-empty string.`;
    }
    const tone = normalizeReleaseNoteTone(obj.tone, repoRoot, i, j);

    return tone ? { name, selector, tone } : { name, selector };
  });
}

export function normalizeReleaseNoteTone(
  raw: unknown,
  repoRoot: string,
  i: number,
  j: number,
): ReleaseNoteLabelTone | null {
  if (raw == null) {
    return null;
  }
  if (
    raw === "accent" ||
    raw === "neutral" ||
    raw === "success" ||
    raw === "warning"
  ) {
    return raw;
  }
  throw `release_note_patterns[${i}].labels[${j}].tone in ${repoRoot}/.argus.json must be one of "accent", "neutral", "success", "warning".`;
}

/**
 * Normalise `auto_fetch_minutes` — must be a positive integer when present.
 * Zero, negative values, and non-numbers are treated as "disabled" (null).
 */
export function normalizeAutoFetchMinutes(raw: unknown): number | null {
  if (raw == null) {
    return null;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    return null;
  }

  return Math.floor(n);
}

/**
 * Normalise `protected_branches` from `.argus.json`. Accepts a string array
 * of branch names that cannot be merged into directly from the app. Empty /
 * missing / malformed values return `[]` (no protection).
 */
/**
 * Normalise `default_base_branch`. Accepts a non-empty string; anything else
 * (missing, empty, non-string) returns `null`.
 */
export function normalizeDefaultBaseBranch(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();

  return trimmed.length > 0 ? trimmed : null;
}

/** `current` or `worktree`; anything else follows the app setting. */
export function normalizeNewAgentWorkspace(
  raw: unknown,
): NewAgentWorkspace | null {
  return raw === "current" || raw === "worktree" ? raw : null;
}

export function normalizeProtectedBranches(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry === "string") {
      const trimmed = entry.trim();
      if (trimmed && !out.includes(trimmed)) {
        out.push(trimmed);
      }
    }
  }

  return out;
}

/**
 * Normalise a `setup.copy` / `setup.symlink` array. Each entry may be a bare
 * string (path or glob) or `{ path, exclude? }`. Returns `[]` when absent;
 * throws on malformed entries (so typos in `path`/`exclude` surface at
 * parse time instead of being silently dropped).
 */
export function normalizeSetupEntries(
  raw: unknown,
  repoRoot: string,
  field: string,
): SetupCopyEntry[] {
  if (raw == null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw `${field} in ${repoRoot}/.argus.json must be an array of strings or { path, exclude? } objects.`;
  }

  return raw.map((entry, i) => {
    if (typeof entry === "string") {
      return entry;
    }
    if (entry == null || typeof entry !== "object" || Array.isArray(entry)) {
      throw `${field}[${i}] in ${repoRoot}/.argus.json must be a string or { path, exclude? } object.`;
    }
    const obj = entry as Record<string, unknown>;
    if (typeof obj.path !== "string" || !obj.path.trim()) {
      throw `${field}[${i}].path in ${repoRoot}/.argus.json must be a non-empty string.`;
    }
    const entryPath = obj.path;
    if (obj.exclude == null) {
      return { path: entryPath };
    }
    if (!Array.isArray(obj.exclude)) {
      throw `${field}[${i}].exclude in ${repoRoot}/.argus.json must be an array of glob strings.`;
    }
    const exclude: string[] = [];
    for (const e of obj.exclude) {
      if (typeof e !== "string" || !e.trim()) {
        throw `${field}[${i}].exclude in ${repoRoot}/.argus.json must contain non-empty strings.`;
      }
      exclude.push(e);
    }

    return exclude.length > 0
      ? { path: entryPath, exclude }
      : { path: entryPath };
  });
}

/**
 * Normalise the `run` field. Must be an array of objects shaped like
 * `RunCommand`. Throws a descriptive error for the legacy string / single
 * object forms so users migrate explicitly.
 */
export function normalizeRunCommands(
  raw: unknown,
  repoRoot: string,
): RunCommand[] {
  if (raw == null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw (
      `\`run\` in .argus.json at ${repoRoot} must be an array of ` +
      `{ title, command, cwd?, restartOnRerun } objects. ` +
      `The old single-string / single-object form is no longer supported.`
    );
  }

  return raw.map((entry, i) => {
    if (typeof entry !== "object" || entry === null) {
      throw `run[${i}] in ${repoRoot}/.argus.json must be an object.`;
    }
    const obj = entry as Record<string, unknown>;
    const title = obj.title;
    const command = obj.command;
    if (typeof title !== "string" || !title) {
      throw `run[${i}].title in ${repoRoot}/.argus.json must be a non-empty string.`;
    }
    if (typeof command !== "string" || !command) {
      throw `run[${i}].command in ${repoRoot}/.argus.json must be a non-empty string.`;
    }

    const requires: string[] = [];
    if (Array.isArray(obj.requires)) {
      for (const r of obj.requires) {
        if (typeof r !== "string" || !r.trim()) {
          throw `run[${i}].requires in ${repoRoot}/.argus.json must be an array of non-empty title strings.`;
        }
        const trimmed = r.trim();
        if (trimmed === title) {
          throw `run[${i}].requires in ${repoRoot}/.argus.json cannot reference its own title '${title}'.`;
        }
        if (!requires.includes(trimmed)) {
          requires.push(trimmed);
        }
      }
    } else if (obj.requires != null) {
      throw `run[${i}].requires in ${repoRoot}/.argus.json must be an array of run-command titles.`;
    }

    return {
      title,
      command,
      cwd: typeof obj.cwd === "string" && obj.cwd ? obj.cwd : undefined,
      restartOnRerun: Boolean(obj.restartOnRerun),
      ...(requires.length > 0 ? { requires } : {}),
    };
  });
}

/**
 * Normalise `related_projects` from its possible JSON forms into an array.
 * Accepts: null/undefined or an array of { path, description } objects.
 */
export function normalizeRelatedProjects(raw: unknown): RelatedProject[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter(
      (entry): entry is RelatedProject =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as Record<string, unknown>).path === "string",
    )
    .map((entry) => ({
      path: entry.path,
      description: entry.description ?? "",
    }));
}

/**
 * Normalise `browser_presets` from its possible JSON forms into an array.
 * Accepts: null/undefined or an array of { id, width, height, ... } objects.
 * Filters out entries with missing/invalid id, width, or height.
 */
export function normalizeBrowserPresets(raw: unknown): BrowserPresetConfig[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter((entry): entry is BrowserPresetConfig => {
      if (typeof entry !== "object" || entry === null) {
        return false;
      }
      const obj = entry as Record<string, unknown>;

      return (
        typeof obj.id === "string" &&
        obj.id.length > 0 &&
        typeof obj.width === "number" &&
        obj.width > 0 &&
        typeof obj.height === "number" &&
        obj.height > 0
      );
    })
    .map((entry) => ({
      id: entry.id,
      width: entry.width,
      height: entry.height,
      ...(entry.label ? { label: entry.label } : {}),
      ...(entry.user_agent ? { user_agent: entry.user_agent } : {}),
    }));
}

/**
 * Merge a local config on top of a base config.
 *
 * - `setup.copy`, `setup.symlink`, `setup.commands` — concatenated (deduped).
 * - `terminals` — concatenated.
 * - `workspace_env` — local replaces base if present.
 * - `run` — local replaces base if present.
 */
