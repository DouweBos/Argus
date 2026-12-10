/**
 * What the composer's model picker lists: the agent's own runner's models, or
 * another runner's declared models (else what its CLI last reported), and
 * whether runner tabs show at all.
 */

import type { RemoteModelInfo, RemoteRunner } from "../lib/protocol";

/** The host starts an agent with no runner on Claude Code. */
export const DEFAULT_RUNNER_ID = "claude-code";

export interface ModelPickerOption {
  /** Null is the runner's default model. */
  value: string | null;
  name: string;
  description?: string;
}

/** Runners the picker offers as tabs: none unless there's more than one to pick. */
export function pickerRunners(runners: RemoteRunner[]): RemoteRunner[] {
  const available = runners.filter((r) => r.available !== false);

  return available.length > 1 ? available : [];
}

export function runnerModelOptions(
  runner: RemoteRunner | undefined,
  ownRunnerId: string,
  ownModels: RemoteModelInfo[],
): ModelPickerOption[] {
  const fromInfo = (m: RemoteModelInfo): ModelPickerOption => ({
    value: m.value,
    name: m.displayName,
    description: m.description || undefined,
  });
  if (!runner || runner.id === ownRunnerId) {
    return ownModels.map(fromInfo);
  }
  const options: ModelPickerOption[] =
    runner.models.length > 0
      ? runner.models.map((m) => ({
          value: m.value,
          name: m.display_name,
          description: m.description ?? undefined,
        }))
      : (runner.reported_models ?? []).map(fromInfo);

  return options.length > 0 ? options : [{ value: null, name: "Default" }];
}
