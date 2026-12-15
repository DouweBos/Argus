import {
  AUTONOMY_CAPTIONS,
  AUTONOMY_LABELS,
  AUTONOMY_LEVELS,
  automationAccountOptions,
  type AutonomyLevel,
  type ClaudeAccountLike,
  runnerTakesAccountPin,
} from "@argus/client-core";
import type {
  RemoteAutomationDetail,
  RemoteRunner,
} from "@argus/remote-protocol";
import { OrganizationIcon, TerminalIcon } from "../../icons/Icons";
import { Input } from "../Input/Input";
import { MenuChip } from "../MenuChip/MenuChip";
import { RunnerIcon } from "../RunnerIcon/RunnerIcon";
import styles from "./AutomationFields.module.css";
import { GuardrailFields } from "./GuardrailFields";

export interface BehaviourFieldsProps {
  accounts: ClaudeAccountLike[];
  activeAccountId: string | null;
  disabled?: boolean;
  draft: RemoteAutomationDetail;
  onChange: (value: Partial<RemoteAutomationDetail>) => void;
  runners: RemoteRunner[];
}

/** The Behaviour page: autonomy and guardrails, then runner, account and model. */
export function BehaviourFields({
  accounts,
  activeAccountId,
  disabled,
  draft,
  onChange: patch,
  runners,
}: BehaviourFieldsProps) {
  const runner = runners.find((r) => r.id === draft.runner);
  const declaredModels = runner?.models ?? [];
  // A pin is kept visible even with one account left, so it can be cleared.
  const showsAccount =
    runnerTakesAccountPin(draft.runner) &&
    (accounts.length > 1 || Boolean(draft.claude_account_id));

  return (
    <>
      <section className={styles.group}>
        <h3 className={styles.heading}>Autonomy</h3>
        <p className={styles.caption}>
          {draft.autonomy
            ? AUTONOMY_CAPTIONS[draft.autonomy]
            : "Autonomy is a ceiling request — the computer takes the lowest of this, its own default and the project's cap."}
        </p>
        <div className={styles.chips}>
          <MenuChip
            showsTitle
            disabled={disabled}
            options={[
              {
                value: "",
                label: "Inherit",
                hint: "Use the computer's default",
              },
              ...AUTONOMY_LEVELS.map((level) => ({
                value: level,
                label: AUTONOMY_LABELS[level],
                hint: AUTONOMY_CAPTIONS[level],
              })),
            ]}
            title="Autonomy"
            value={draft.autonomy ?? ""}
            onChange={(value) =>
              patch({ autonomy: (value || null) as AutonomyLevel | null })
            }
          />
        </div>
        <GuardrailFields
          disabled={disabled}
          guardrails={draft.guardrails}
          onChange={(guardrails) => patch({ guardrails })}
        />
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>Runner and model</h3>
        <div className={styles.chips}>
          {runners.length > 0 && (
            <MenuChip
              showsTitle
              disabled={disabled}
              leading={<TerminalIcon size={11} />}
              options={[
                {
                  value: "",
                  label: "Default",
                  hint: "Use the computer's default",
                },
                ...runners.map((r) => ({
                  value: r.id,
                  label: r.display_name,
                  leading: <RunnerIcon icon={r.icon} size={12} />,
                  ...runnerHint(r),
                })),
              ]}
              title="Runner"
              value={draft.runner ?? ""}
              // Model ids don't carry across runners, so a switch drops the
              // model, and a custom runner's own credentials drop the account.
              onChange={(id) =>
                id !== (draft.runner ?? "") &&
                patch({
                  runner: id || null,
                  model: null,
                  ...(!runnerTakesAccountPin(id) && {
                    claude_account_id: null,
                  }),
                })
              }
            />
          )}
          {showsAccount && (
            <MenuChip
              showsTitle
              disabled={disabled}
              leading={<OrganizationIcon size={11} />}
              options={automationAccountOptions(
                accounts,
                activeAccountId,
                draft.claude_account_id,
              ).map((o) => ({
                value: o.value,
                label: o.name,
                hint: o.description,
              }))}
              title="Account"
              value={draft.claude_account_id ?? ""}
              onChange={(id) => patch({ claude_account_id: id || null })}
            />
          )}
          {declaredModels.length > 0 && (
            <MenuChip
              showsTitle
              disabled={disabled}
              options={[
                {
                  value: "",
                  label: "Default",
                  hint: "Use the runner's default",
                },
                ...declaredModels.map((m) => ({
                  value: m.value,
                  label: m.display_name,
                  hint: m.description ?? undefined,
                })),
              ]}
              title="Model"
              value={draft.model ?? ""}
              onChange={(model) => patch({ model: model || null })}
            />
          )}
        </div>
        {showsAccount && draft.claude_account_id && (
          <p className={styles.caption}>
            Runs only on this account, and never move to another one when its
            plan limit is reached.
          </p>
        )}
        {/* Claude Code only learns its models from a live handshake, so there it stays free text. */}
        {declaredModels.length === 0 && (
          <Input
            mono
            disabled={disabled}
            placeholder="Model — blank uses the default"
            value={draft.model ?? ""}
            onChange={(e) => patch({ model: e.target.value || null })}
          />
        )}
      </section>
    </>
  );
}

/** A runner whose CLI is missing stays listed, disabled, saying how to install it. */
function runnerHint(r: RemoteRunner): { hint?: string; disabled?: boolean } {
  if (r.available === false) {
    return {
      hint: r.unavailable_reason ?? "Not installed on this computer",
      disabled: true,
    };
  }

  return { hint: r.is_custom ? "Custom" : undefined };
}
