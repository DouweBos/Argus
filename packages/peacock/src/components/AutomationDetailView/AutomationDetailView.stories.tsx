import {
  type AutomationSection,
  AUTOMATION_PAGE_TITLES,
  AUTOMATION_SECTIONS,
  automationPageSummary,
  automationSentence,
} from "@argus/client-core";
import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { ClockIcon, EllipsisIcon, PlayIcon } from "../../icons/Icons";
import { AutomationFields } from "../AutomationFields/AutomationFields";
import {
  FIXTURE_DETAIL,
  FIXTURE_MEMORIES,
  FIXTURE_PROJECTS,
  FIXTURE_SOURCES,
} from "../AutomationFields/fixtures";
import { AutomationMemories } from "../AutomationMemories/AutomationMemories";
import { AutomationOverview } from "../AutomationOverview/AutomationOverview";
import {
  type AutomationPageId,
  AutomationPageList,
} from "../AutomationPageList/AutomationPageList";
import { AutomationSentence } from "../AutomationSentence/AutomationSentence";
import { AutomationStatusLine } from "../AutomationStatusLine/AutomationStatusLine";
import { Button } from "../Button/Button";
import { IconBadge } from "../IconBadge/IconBadge";
import { Toggle } from "../Toggle/Toggle";
import { AutomationDetailView } from "./AutomationDetailView";

const noop = () => undefined;

const meta: Meta<typeof AutomationDetailView> = {
  title: "Automations/AutomationDetailView",
  component: AutomationDetailView,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof AutomationDetailView>;

function Live({ changed }: { changed: boolean }) {
  const [page, setPage] = useState<AutomationPageId>(
    changed ? "schedule" : "overview",
  );
  const [draft, setDraft] = useState(
    changed ? { ...FIXTURE_DETAIL, cron: "30 8 * * 1-5" } : FIXTURE_DETAIL,
  );
  const dirty = draft !== FIXTURE_DETAIL;
  const open = (section: AutomationSection) => setPage(section);

  return (
    <AutomationDetailView
      name={draft.name}
      pageList={
        <AutomationPageList
          rows={[
            { id: "overview", title: "Overview" },
            ...AUTOMATION_SECTIONS.map((id) => ({
              id,
              title: AUTOMATION_PAGE_TITLES[id],
              summary: automationPageSummary(id, draft, {
                memoryCount: FIXTURE_MEMORIES.length,
              }),
              changed: dirty && id === "schedule",
            })),
          ]}
          selected={page}
          onSelect={setPage}
        />
      }
      toolbar={
        <>
          <Toggle checked onChange={noop}>
            Enabled
          </Toggle>
          <Button
            leading={<PlayIcon size={12} />}
            size="sm"
            variant="secondary"
          >
            Run Now
          </Button>
          <Button
            aria-label="More"
            leading={<EllipsisIcon size={12} />}
            size="sm"
            variant="ghost"
          />
          {dirty && <Button size="sm">Save Changes</Button>}
        </>
      }
    >
      {page === "overview" && (
        <AutomationOverview
          icon={
            <IconBadge size="lg" tone="accent">
              <ClockIcon size={18} />
            </IconBadge>
          }
          name={draft.name}
          runCount={0}
          sentence={
            <AutomationSentence
              parts={automationSentence(draft, {
                sourceLabel: () => "GitHub issues",
              })}
              onOpenPage={open}
            />
          }
          status={<AutomationStatusLine text="Next run tomorrow at 9:00" />}
        />
      )}
      {page === "memory" && (
        <AutomationMemories memories={FIXTURE_MEMORIES} onDelete={noop} />
      )}
      {page !== "overview" && page !== "memory" && (
        <AutomationFields
          draft={draft}
          page={page}
          projects={FIXTURE_PROJECTS}
          runners={[]}
          sources={FIXTURE_SOURCES}
          onChange={setDraft}
        />
      )}
    </AutomationDetailView>
  );
}

/** No unsaved changes: no Save button. */
export const Default: Story = { render: () => <Live changed={false} /> };

/** Schedule changed: its row shows a dot and Save Changes joins the toolbar. */
export const Changed: Story = { render: () => <Live changed /> };

export const Loading: Story = {
  args: { name: null, loading: true, pageList: null, children: null },
};

export const Missing: Story = {
  args: {
    name: null,
    pageList: null,
    children: null,
    missingAction: <Button size="sm">Back to Teammates</Button>,
  },
};
