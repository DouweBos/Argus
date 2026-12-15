import type { Meta, StoryObj } from "@storybook/react";
import { CalendarIcon, PlusIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import {
  CompactAutomationList,
  CompactAutomationRow,
} from "../CompactAutomationRow/CompactAutomationRow";
import { NowStrip } from "../NowStrip/NowStrip";
import {
  TeammateCard,
  TeammateCardGrid,
  TeammateCardPrompt,
  type TeammateCardProps,
} from "../TeammateCard/TeammateCard";
import { TeammatesListView } from "./TeammatesListView";

const meta: Meta<typeof TeammatesListView> = {
  title: "Composites/TeammatesListView",
  component: TeammatesListView,
  parameters: { layout: "fullscreen" },
};
export default meta;
type Story = StoryObj<typeof TeammatesListView>;

const noop = () => undefined;

const toolbar = (
  <>
    <Button
      leading={<CalendarIcon size={11} />}
      size="sm"
      variant="secondary"
      onClick={noop}
    >
      Upcoming
    </Button>
    <Button leading={<PlusIcon size={11} />} size="sm" onClick={noop}>
      New Teammate
    </Button>
  </>
);

const TEAM: TeammateCardProps[] = [
  {
    name: "CI Fixer",
    handle: "ci-fixer",
    tagline: "Keeps main green: reads failing checks and fixes them.",
    color: "orange",
    avatar: { kind: "symbol", symbol: "wrench" },
    status: "working",
    message: { text: "Working on Nightly flaky sweep", tone: "working" },
    timeLabel: "now",
    footer: "3 duties · next Wed at 9:00",
  },
  {
    name: "Triage",
    handle: "triage",
    tagline: "Sorts new Linear issues and asks what's missing.",
    color: "blue",
    avatar: { kind: "symbol", symbol: "tray" },
    status: "idle",
    message: {
      text: "Labelled ENGAGE-405 as a bug and asked for the browser version.",
      tone: "plain",
      surface: "linear",
    },
    timeLabel: "12m ago",
    footer: "2 duties · on a trigger",
    unread: true,
  },
  {
    name: "Release Notes Writer",
    handle: "release-notes",
    tagline: "",
    color: "teal",
    avatar: { kind: "initials" },
    status: "idle",
    message: {
      text: "Couldn't finish: You hit your usage limit.",
      tone: "warning",
    },
    timeLabel: "1d ago",
    footer: "1 duty · next Fri 16:00",
  },
  {
    name: "Reviewer",
    handle: "reviewer",
    tagline: "Reads every pull request before you do.",
    color: "purple",
    avatar: { kind: "symbol", symbol: "eye" },
    status: "paused",
    message: {
      text: "Can you take a second look at the cache invalidation?",
      tone: "plain",
      surface: "slack",
    },
    timeLabel: "3d ago",
    footer: "1 duty · paused",
  },
  {
    name: "Docs Gardener",
    handle: "docs",
    tagline: "Keeps the docs in step with the code.",
    color: "green",
    avatar: { kind: "symbol", symbol: "leaf" },
    status: "idle",
    message: null,
    footer: "No duties",
  },
];

const background = {
  count: 7,
  onShowAll: noop,
  rows: (
    <CompactAutomationList>
      <CompactAutomationRow
        name="Triage new issues"
        timeLabel="Next in 1h"
        tone="success"
        trigger="Every hour"
      />
      <CompactAutomationRow
        name="Nightly backup check"
        timeLabel="Next in 13h"
        tone="error"
        trigger="Every day at 2:00"
      />
      <CompactAutomationRow
        name="Dependency updates"
        timeLabel="Next in 2d"
        tone="success"
        trigger="Every Monday at 9:00"
      />
      <CompactAutomationRow
        name="Release checklist"
        timeLabel="Ran 3d ago"
        tone="warning"
        trigger="Manual"
      />
      <CompactAutomationRow
        name="Deploy watcher"
        timeLabel={null}
        tone="idle"
        trigger="On webhook"
      />
    </CompactAutomationList>
  ),
};

function Cards({ team }: { team: TeammateCardProps[] }) {
  return (
    <TeammateCardGrid>
      {team.map((t) => (
        <TeammateCard key={t.handle} {...t} onOpen={noop} />
      ))}
    </TeammateCardGrid>
  );
}

export const Teammates: Story = {
  args: {
    toolbar,
    background,
    now: (
      <NowStrip
        parts={[
          { id: "working", label: "1 working now", onClick: noop },
          { id: "reports", label: "1 new report", onClick: noop },
          {
            id: "upcoming",
            label: "next duty Wed at 9:00",
            onClick: noop,
          },
        ]}
      />
    ),
    children: <Cards team={TEAM} />,
  },
};

/** Nothing working, unread or scheduled: no Now strip. */
export const Quiet: Story = {
  args: {
    toolbar,
    now: <NowStrip parts={[]} />,
    children: (
      <Cards
        team={TEAM.map((t) => ({
          ...t,
          status: t.status === "working" ? "idle" : t.status,
          message:
            t.status === "working"
              ? { text: "Fixed the flaky login test.", tone: "plain" }
              : t.message,
          timeLabel: t.status === "working" ? "1h ago" : t.timeLabel,
          unread: false,
          footer:
            t.footer.startsWith("No") || t.status === "paused"
              ? t.footer
              : "1 duty · on a trigger",
        }))}
      />
    ),
  },
};

/** No teammates yet, some background automations. */
export const FirstTeammate: Story = {
  args: {
    toolbar,
    background,
    children: (
      <TeammateCardGrid>
        <TeammateCardPrompt
          body="A teammate is an agent with a name, a memory and duties of its own."
          title="Add your first teammate"
          onClick={noop}
        />
      </TeammateCardGrid>
    ),
  },
};
