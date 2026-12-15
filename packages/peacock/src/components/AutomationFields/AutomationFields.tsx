import type { AutomationSection, ClaudeAccountLike } from "@argus/client-core";
import type {
  RemoteAutomationDetail,
  RemoteRunner,
  RemoteSignalSource,
} from "@argus/remote-protocol";
import type { ReactNode } from "react";
import { Button } from "../Button/Button";
import { FormField } from "../FormField/FormField";
import { Input, TextArea } from "../Input/Input";
import { ToggleList, type ToggleListOption } from "../ToggleList/ToggleList";
import styles from "./AutomationFields.module.css";
import { BehaviourFields } from "./BehaviourFields";
import { RunStartFields } from "./RunStartFields";
import { TriggerFields } from "./TriggerFields";

/** The settings pages these fields fill; Memory has its own list. */
export type AutomationFieldsPage = Exclude<AutomationSection, "memory">;

export interface AutomationFieldsProps {
  draft: RemoteAutomationDetail;
  onChange: (draft: RemoteAutomationDetail) => void;
  /** One settings page's groups; omit for every page, one after another. */
  page?: AutomationFieldsPage;
  /** Projects the run may read; the caller adds any the draft names but the computer no longer lists. */
  projects: ToggleListOption[];
  sources: RemoteSignalSource[];
  /** Empty on a computer too old to say: the runner chip is hidden. */
  runners: RemoteRunner[];
  /** The computer's Claude accounts. With one or none the account chip is hidden. */
  accounts?: ClaudeAccountLike[];
  /** The account an unpinned run follows, named in the "Default account" hint. */
  activeAccountId?: string | null;
  /** Makes a new webhook secret. Omit when this client may not, or before the first save. */
  onRotateWebhookSecret?: () => Promise<{ url: string | null; secret: string }>;
  /** A saved signal trigger's Following section (`FollowingList`), below its events. */
  following?: ReactNode;
  /** "Rewrite with Claude". Omit when this client may not spend. */
  onRevisePlaybook?: () => void;
  disabled?: boolean;
}

/**
 * Everything an automation is, by settings page: Instructions, Schedule,
 * Scope and Behaviour. Choices are picked in place — chips that open menus,
 * switches for lists — as ArgusUI's `AutomationFields` does.
 */
export function AutomationFields({
  accounts = [],
  activeAccountId = null,
  disabled,
  draft,
  following,
  onChange,
  onRevisePlaybook,
  onRotateWebhookSecret,
  page,
  projects,
  runners,
  sources,
}: AutomationFieldsProps) {
  const patch = (value: Partial<RemoteAutomationDetail>) =>
    onChange({ ...draft, ...value });
  const shows = (p: AutomationFieldsPage) => !page || page === p;

  return (
    <div className={styles.fields}>
      {shows("instructions") && (
        <>
          <section className={styles.group}>
            <h3 className={styles.heading}>General</h3>
            <FormField label="Name">
              <Input
                disabled={disabled}
                value={draft.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </FormField>
            <FormField
              label="Description"
              helper="Shown in the automations list."
            >
              <Input
                disabled={disabled}
                value={draft.description}
                onChange={(e) => patch({ description: e.target.value })}
              />
            </FormField>
          </section>
          <PlaybookFields
            disabled={disabled}
            draft={draft}
            onChange={patch}
            onRevisePlaybook={onRevisePlaybook}
          />
        </>
      )}

      {shows("schedule") && (
        <>
          <section className={styles.group}>
            <h3 className={styles.heading}>Trigger</h3>
            <TriggerFields
              disabled={disabled}
              draft={draft}
              following={following}
              onChange={patch}
              onRotateWebhookSecret={onRotateWebhookSecret}
            />
          </section>
          <RunStartFields disabled={disabled} draft={draft} onChange={patch} />
        </>
      )}

      {shows("scope") && (
        <>
          <section className={styles.group}>
            <h3 className={styles.heading}>Projects</h3>
            <p className={styles.caption}>Repos the run may read.</p>
            <ToggleList
              disabled={disabled}
              emptyMessage="This computer has no projects registered."
              options={projects}
              selection={draft.repo_roots}
              onChange={(repo_roots) => patch({ repo_roots })}
            />
          </section>
          <section className={styles.group}>
            <h3 className={styles.heading}>Signal sources</h3>
            <p className={styles.caption}>What feeds it work.</p>
            <ToggleList
              disabled={disabled}
              emptyMessage="This computer reported no signal sources."
              options={sources.map((s) => ({
                id: s.id,
                label: s.label,
                hint: s.available ? undefined : "not configured",
              }))}
              selection={draft.source_ids}
              onChange={(source_ids) => patch({ source_ids })}
            />
          </section>
        </>
      )}

      {shows("behaviour") && (
        <BehaviourFields
          accounts={accounts}
          activeAccountId={activeAccountId}
          disabled={disabled}
          draft={draft}
          runners={runners}
          onChange={patch}
        />
      )}
    </div>
  );
}

function PlaybookFields({
  disabled,
  draft,
  onChange,
  onRevisePlaybook,
}: {
  disabled?: boolean;
  draft: RemoteAutomationDetail;
  onChange: (value: Partial<RemoteAutomationDetail>) => void;
  onRevisePlaybook?: () => void;
}) {
  return (
    <>
      <section className={styles.group}>
        <div className={styles.headingRow}>
          <h3 className={styles.heading}>Playbook</h3>
          {onRevisePlaybook && (
            <Button
              disabled={disabled || draft.playbook.trim().length === 0}
              size="sm"
              variant="secondary"
              onClick={onRevisePlaybook}
            >
              Rewrite with Claude
            </Button>
          )}
        </div>
        <p className={styles.caption}>
          Markdown instructions handed to the run's agent.
        </p>
        <TextArea
          mono
          className={styles.playbook}
          disabled={disabled}
          placeholder="What should this run do?"
          value={draft.playbook}
          onChange={(e) => onChange({ playbook: e.target.value })}
        />
      </section>

      <section className={styles.group}>
        <h3 className={styles.heading}>Extra instructions</h3>
        <p className={styles.caption}>
          Added after the playbook on every run; they win where the two
          disagree.
        </p>
        <TextArea
          mono
          className={styles.extra}
          disabled={disabled}
          placeholder="Skip anything labelled needs-design."
          value={draft.extra_instructions}
          onChange={(e) => onChange({ extra_instructions: e.target.value })}
        />
      </section>
    </>
  );
}
