/**
 * How a model reads in a picker or a divider: "Opus 5.5", not
 * `claude-opus-5-5[1m]` or "Default (recommended)". The TS twin of
 * ArgusCore's `ModelName.swift`.
 */

import type { RemoteModelInfo } from "@argus/remote-protocol";

/** `claude-opus-5-5[1m]` → "Claude Opus 5.5"; null for an id that isn't `claude-<family>-<version>`. */
export function prettyModelName(id: string): string | null {
  const base = id.split("[", 1)[0] ?? id;
  const parts = base.toLowerCase().split("-");
  const family = parts[1] ?? "";
  if (parts.length < 3 || parts[0] !== "claude" || !/^[a-z]+$/.test(family)) {
    return null;
  }
  // A trailing snapshot date (`-20250805`) is no part of the name.
  const version = parts.slice(2).filter((p) => p.length < 8);
  if (version.length === 0 || !version.every((p) => /^\d+$/.test(p))) {
    return null;
  }

  return `Claude ${family[0]!.toUpperCase()}${family.slice(1)} ${version.join(".")}`;
}

/** An alias by the model it runs, else the CLI's own name for it. */
export function modelInfoLabel(model: RemoteModelInfo): string {
  return (
    (model.resolvedModel ? prettyModelName(model.resolvedModel) : null) ??
    prettyModelName(model.value) ??
    model.displayName
  );
}

/** "Claude Opus 5.5" → "Opus 5.5": beside the runner's mark the family goes without saying. */
export function shortModelName(label: string): string {
  return label.startsWith("Claude ") ? label.slice("Claude ".length) : label;
}

/** What an agent on `value` runs; null `value` is the CLI default. */
export function modelLabelFor(
  value: string | null,
  models: RemoteModelInfo[],
): string | null {
  const known = models.find((m) => m.value === (value ?? "default"));
  if (known) {
    return modelInfoLabel(known);
  }
  if (value === null) {
    return models[0] ? modelInfoLabel(models[0]) : null;
  }

  return prettyModelName(value) ?? value;
}
