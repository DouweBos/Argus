/** What a runner / model / effort change divider says. */

import type {
  RemoteMessageChange,
  RemoteModelInfo,
} from "@argus/remote-protocol";
import { modelLabelFor, shortModelName } from "../modelName";

function modelName(value: string | null, models: RemoteModelInfo[]): string {
  const label = modelLabelFor(value, models);

  return label ? shortModelName(label) : "Default";
}

function effortName(level: string | null): string {
  return level ? `${level[0]!.toUpperCase()}${level.slice(1)}` : "Default";
}

/**
 * "Switched to Codex · GPT-5.5", "Model changed to Sonnet 5.5", "Effort
 * changed to High" or "Sonnet 5.5 · High effort"; null when it names no change.
 */
export function settingsChangeLabel(
  change: RemoteMessageChange,
  models: RemoteModelInfo[] = [],
): string | null {
  const { runner, model, effort } = change;
  if (runner) {
    return model?.to
      ? `Switched to ${runner.to} · ${modelName(model.to, models)}`
      : `Switched to ${runner.to}`;
  }
  if (model && effort) {
    return `${modelName(model.to, models)} · ${effortName(effort.to)} effort`;
  }
  if (model) {
    return `Model changed to ${modelName(model.to, models)}`;
  }
  if (effort) {
    return `Effort changed to ${effortName(effort.to)}`;
  }

  return null;
}
