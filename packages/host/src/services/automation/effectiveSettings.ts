/**
 * What a run actually uses: a teammate's job leaves a setting unset to follow
 * its teammate, read at run time so a later change to the teammate reaches it.
 */

import type { Automation, AutomationGuardrails } from "./models";
import { findTeammate } from "../teammate/registry";
import { DEFAULT_GUARDRAILS, normalizeGuardrails } from "./guardrails";

export type InheritedField =
  | "claude_account_id"
  | "model"
  | "runner"
  | `guardrails.${keyof AutomationGuardrails}`;

export interface EffectiveRunSettings {
  runner: string | null;
  model: string | null;
  claude_account_id: string | null;
  guardrails: AutomationGuardrails;
  /** The settings that came from the teammate rather than the job. */
  from_teammate: InheritedField[];
}

type Settings = Pick<
  Automation,
  "claude_account_id" | "guardrails" | "model" | "runner" | "teammate_id"
>;

/** A guardrail still at its built-in default follows the teammate's; denylists add up. */
function inheritGuardrails(
  own: AutomationGuardrails,
  teammate: AutomationGuardrails,
  from: InheritedField[],
): AutomationGuardrails {
  const out = { ...own };
  for (const key of Object.keys(
    DEFAULT_GUARDRAILS,
  ) as (keyof AutomationGuardrails)[]) {
    if (key === "path_denylist") {
      continue;
    }
    if (
      own[key] === DEFAULT_GUARDRAILS[key] &&
      teammate[key] !== undefined &&
      teammate[key] !== own[key]
    ) {
      (out as Record<string, unknown>)[key] = teammate[key];
      from.push(`guardrails.${key}`);
    }
  }
  if (
    own.push_to_existing_branches === undefined &&
    teammate.push_to_existing_branches !== undefined
  ) {
    out.push_to_existing_branches = teammate.push_to_existing_branches;
    from.push("guardrails.push_to_existing_branches");
  }
  const extra = teammate.path_denylist.filter(
    (glob) => !own.path_denylist.includes(glob),
  );
  if (extra.length > 0) {
    out.path_denylist = [...own.path_denylist, ...extra];
    from.push("guardrails.path_denylist");
  }

  return out;
}

export function effectiveRunSettings(
  automation: Settings,
): EffectiveRunSettings {
  const own = normalizeGuardrails(automation.guardrails);
  const teammate = findTeammate(automation.teammate_id);
  if (!teammate) {
    return {
      runner: automation.runner,
      model: automation.model,
      claude_account_id: automation.claude_account_id,
      guardrails: own,
      from_teammate: [],
    };
  }

  const from: InheritedField[] = [];
  const runner = automation.runner ?? teammate.runner;
  if (automation.runner === null && teammate.runner !== null) {
    from.push("runner");
  }
  // Model ids don't carry across runners: only a job on its teammate's runner takes its model.
  const sameRunner = runner === teammate.runner;
  const model = automation.model ?? (sameRunner ? teammate.model : null);
  if (automation.model === null && model !== null) {
    from.push("model");
  }
  const claudeAccountId =
    automation.claude_account_id ?? teammate.claude_account_id;
  if (automation.claude_account_id === null && claudeAccountId !== null) {
    from.push("claude_account_id");
  }

  return {
    runner,
    model,
    claude_account_id: claudeAccountId,
    guardrails: inheritGuardrails(
      own,
      normalizeGuardrails(teammate.guardrails),
      from,
    ),
    from_teammate: from,
  };
}

/** The guardrails a run is held to. */
export function effectiveGuardrails(
  automation: Settings,
): AutomationGuardrails {
  return effectiveRunSettings(automation).guardrails;
}
