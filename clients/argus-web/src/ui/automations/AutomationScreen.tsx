/**
 * `/automations/:automationId[/:section]`: its Overview or one settings page,
 * beside the list of them. One draft covers every page, so Save covers them
 * all and switching pages keeps edits.
 */

import {
  AUTOMATION_PAGE_TITLES,
  AUTOMATION_SECTIONS,
  type AutomationSection,
  automationPageChanged,
  automationPageInvalid,
  automationPageSummary,
  automationProjectOptions,
  describeError,
  draftScheduleError,
} from "@argus/client-core";
import type { RemoteAutomationDetail } from "@argus/remote-protocol";
import {
  AutomationDetailView,
  AutomationFields,
  AutomationMemories,
  AutomationPageList,
  Button,
  DestructiveConfirm,
  RevisePlaybookDialog,
  Spinner,
} from "@argus/peacock";
import { useCallback, useEffect, useRef, useState } from "react";
import { appNavigate, navigateBack } from "../../routing/router";
import { useAutomationsStore } from "../../stores/automations";
import { useClaudeAccountsStore } from "../../stores/claudeAccounts";
import { useConnectionStore } from "../../stores/connection";
import { useProjectsStore } from "../../stores/projects";
import { useLiveRefresh } from "../useLiveRefresh";
import { AutomationFollowing } from "./AutomationFollowing";
import { AutomationOverviewPage } from "./AutomationOverviewPage";
import { AutomationToolbar } from "./AutomationToolbar";
import { INBOX_REFRESH_MS } from "./useInbox";
import { useAutomationLoad } from "./useAutomationLoad";

/** Keeps the edits in progress, with the events an Add switched on. */
function withFollowEvents(
  draft: RemoteAutomationDetail | null,
  fresh: RemoteAutomationDetail,
): RemoteAutomationDetail | null {
  if (!draft?.signal || !fresh.signal) {
    return draft;
  }
  const added = fresh.signal.on.filter((k) => !draft.signal?.on.includes(k));

  return added.length === 0
    ? draft
    : { ...draft, signal: { ...draft.signal, on: [...draft.signal.on, ...added] } };
}

export function AutomationScreen({
  automationId,
  section,
}: {
  automationId: string;
  section: AutomationSection | null;
}) {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const projects = useProjectsStore((s) => s.projects);
  const automation = useAutomationsStore((s) =>
    s.automations.find((a) => a.id === automationId),
  );
  const saved = useAutomationsStore((s) => s.detailById[automationId]);
  const memories = useAutomationsStore((s) => s.memoriesById[automationId]);
  const allRuns = useAutomationsStore((s) => s.runs);
  const runsLoaded = useAutomationsStore((s) => s.load.loaded);
  const sources = useAutomationsStore((s) => s.sources);
  const runners = useAutomationsStore((s) => s.runners);
  const accounts = useClaudeAccountsStore((s) => s.accounts);
  const activeAccountId = useClaudeAccountsStore((s) => s.activeId);
  const store = useAutomationsStore.getState;
  const runs = allRuns
    .filter((r) => r.automation_id === automationId)
    .sort((a, b) => b.started_at - a.started_at);

  const [draft, setDraft] = useState<RemoteAutomationDetail | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [revising, setRevising] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const missing = useAutomationLoad(ready, automationId, runs.length, (d) =>
    setDraft((current) => current ?? d),
  );

  const notFound = missing || (runsLoaded && !automation);

  const poll = useCallback(
    () => void store().refresh({ background: true }).catch(() => {}),
    [store],
  );
  useLiveRefresh(ready, poll, INBOX_REFRESH_MS);

  const changed = (page: AutomationSection) =>
    Boolean(draft && saved && automationPageChanged(page, draft, saved));
  const invalidPage = (page: AutomationSection) =>
    Boolean(draft && automationPageInvalid(page, draft));
  const dirty = AUTOMATION_SECTIONS.some(changed);
  const invalid = AUTOMATION_SECTIONS.some(invalidPage);

  const save = async () => {
    if (!draft || !dirty || invalid || saving) {
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      // The toolbar switch saves itself; the draft may hold an older value.
      const enabled = automation?.enabled ?? draft.enabled;
      await store().save(automationId, { ...draft, enabled });
      const fresh = store().detailById[automationId];
      if (fresh) {
        setDraft(fresh);
      }
    } catch (err) {
      setSaveError(`Couldn't save it — ${describeError(err)}`);
    } finally {
      setSaving(false);
    }
  };

  // Cmd/Ctrl+S saves every page, as the Mac's Save Changes does.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "s"
      ) {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const duplicate = async () => {
    setDuplicating(true);
    const copy = await store().duplicate(automationId);
    setDuplicating(false);
    if (copy) {
      appNavigate({ name: "automation", automationId: copy });
    }
  };

  const openPage = (page: AutomationSection | null) =>
    appNavigate(
      page
        ? { name: "automation", automationId, section: page }
        : { name: "automation", automationId },
    );
  const projectName = (root: string) =>
    projects.find((p) => p.repo_root === root)?.name ??
    root.split("/").filter(Boolean).pop() ??
    root;
  const sourceLabel = (id: string) =>
    sources.find((s) => s.id === id)?.label ?? id;
  const scheduleError =
    section === "schedule" && draft ? draftScheduleError(draft) : null;

  let page;
  if (!automation) {
    page = null;
  } else if (!section) {
    page = (
      <AutomationOverviewPage
        automation={automation}
        detail={saved ?? null}
        hasControl={hasControl}
        projectName={projectName}
        runs={runs}
        runsLoaded={runsLoaded}
        sourceLabel={sourceLabel}
        onOpenPage={openPage}
      />
    );
  } else if (section === "memory") {
    page = (
      <AutomationMemories
        memories={memories ?? null}
        onDelete={
          hasControl
            ? (name) => void store().deleteMemory(automationId, name)
            : undefined
        }
        onSave={
          hasControl
            ? (memory) => store().saveMemory(automationId, memory)
            : undefined
        }
      />
    );
  } else if (draft) {
    page = (
      <AutomationFields
        accounts={accounts ?? []}
        activeAccountId={activeAccountId}
        disabled={!hasControl}
        draft={draft}
        following={
          saved?.trigger_kind === "signal" &&
          draft.trigger_kind === "signal" ? (
            <AutomationFollowing
              automationId={automationId}
              teammateId={automation?.teammate_id ?? null}
              onAdded={(fresh) => setDraft((d) => withFollowEvents(d, fresh))}
            />
          ) : undefined
        }
        page={section}
        projects={automationProjectOptions(projects, draft.repo_roots)}
        runners={runners}
        sources={sources}
        onChange={setDraft}
        onRevisePlaybook={hasControl ? () => setRevising(true) : undefined}
        onRotateWebhookSecret={
          hasControl ? () => store().rotateWebhook(automationId) : undefined
        }
      />
    );
  } else {
    page = <Spinner />;
  }

  return (
    <div className="aw-automations">
      <AutomationDetailView
        error={saveError ?? scheduleError}
        loading={!notFound}
        missingAction={
          <Button size="sm" onClick={() => appNavigate({ name: "teammates" })}>
            Back to Teammates
          </Button>
        }
        name={notFound || !automation ? null : automation.name}
        pageList={
          <AutomationPageList
            rows={[
              { id: "overview", title: "Overview" },
              ...AUTOMATION_SECTIONS.map((id) => ({
                id,
                title: AUTOMATION_PAGE_TITLES[id],
                summary: draft
                  ? automationPageSummary(id, draft, {
                      memoryCount: memories?.length ?? null,
                      projectName,
                    })
                  : undefined,
                changed: changed(id),
                invalid: invalidPage(id),
              })),
            ]}
            selected={section ?? "overview"}
            onSelect={(id) => openPage(id === "overview" ? null : id)}
          />
        }
        toolbar={
          automation && (
            <AutomationToolbar
              automation={automation}
              dirty={dirty}
              duplicating={duplicating}
              hasControl={hasControl}
              invalid={invalid}
              saving={saving}
              onDelete={() => setConfirmingDelete(true)}
              onDuplicate={() => void duplicate()}
              onSave={() => void save()}
            />
          )
        }
      >
        {page}
      </AutomationDetailView>
      {revising && draft && (
        <RevisePlaybookDialog
          onApply={(playbook) => setDraft({ ...draft, playbook })}
          onClose={() => setRevising(false)}
          onRevise={(instruction) =>
            store().revisePlaybook(draft.playbook, instruction, draft.name)
          }
        />
      )}
      <DestructiveConfirm
        cancelLabel="Keep it"
        confirmLabel="Delete automation"
        description="Its schedule, playbook and memories go for good. This cannot be undone."
        open={confirmingDelete}
        title="Delete this automation?"
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => {
          setConfirmingDelete(false);
          void store()
            .remove(automationId)
            .then((ok) => ok && navigateBack({ name: "automations" }));
        }}
      />
    </div>
  );
}
