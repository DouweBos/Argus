import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { PullRequestIcon, RefreshIcon, WebIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import { Chip } from "../Chip/Chip";
import { Markdown } from "../Markdown/Markdown";
import { SegmentedControl } from "../SegmentedControl/SegmentedControl";
import {
  PullRequestCommentCard,
  PullRequestCommitRun,
  PullRequestComposer,
  PullRequestNewDivider,
  PullRequestRail,
  PullRequestRailItem,
} from "./PullRequestConversation";
import {
  PullRequestMergeBox,
  type PullRequestMergeBoxProps,
  PullRequestTitleHeader,
} from "./PullRequestMergeBox";
import {
  PullRequestAvatarStack,
  PullRequestChipRow,
  PullRequestLifecycleActions,
  PullRequestLinkRow,
  PullRequestNarrowOnly,
  PullRequestOverviewLayout,
  PullRequestPersonRow,
  PullRequestReviewerMark,
  PullRequestSidebarSection,
} from "./PullRequestSidebar";
import {
  PullRequestDescriptionCard,
  type PullRequestReactionView,
  PullRequestReactions,
  PullRequestTextBlocks,
} from "./PullRequestText";

const meta: Meta<typeof PullRequestMergeBox> = {
  title: "Components/PullRequestOverview",
  component: PullRequestMergeBox,
  parameters: { layout: "fullscreen" },
};
export default meta;
type Story = StoryObj<typeof PullRequestMergeBox>;

const md = (text: string) => <Markdown text={text} />;

const CHOICES = [
  { content: "THUMBS_UP", emoji: "\u{1F44D}", label: "thumbs up" },
  { content: "HOORAY", emoji: "\u{1F389}", label: "hooray" },
  { content: "HEART", emoji: "❤️", label: "heart" },
  { content: "ROCKET", emoji: "\u{1F680}", label: "rocket" },
  { content: "EYES", emoji: "\u{1F440}", label: "eyes" },
];

const CELLS: PullRequestMergeBoxProps["cells"] = [
  {
    title: "Checks",
    detail: "3 required pending",
    progress: 0.6,
    progressTone: "warning",
    onOpen: () => {},
  },
  {
    title: "Reviews",
    detail: "1 approval · 1 change requested",
    onOpen: () => {},
  },
  { title: "Comments", detail: "2 unresolved", onOpen: () => {} },
];

function Reactions({ start }: { start: PullRequestReactionView[] }) {
  const [reactions, setReactions] = useState(start);

  return (
    <PullRequestReactions
      reactions={reactions}
      choices={CHOICES}
      onToggle={(content) =>
        setReactions((rs) => {
          const hit = rs.find((r) => r.content === content);
          if (!hit) {
            const choice = CHOICES.find((c) => c.content === content);

            return [
              ...rs,
              { content, emoji: choice?.emoji ?? "", count: 1, mine: true },
            ];
          }

          return rs
            .map((r) =>
              r === hit
                ? { ...r, mine: !r.mine, count: r.count + (r.mine ? -1 : 1) }
                : r,
            )
            .filter((r) => r.count > 0);
        })
      }
    />
  );
}

function Sidebar() {
  return (
    <>
      <PullRequestSidebarSection title="Activity">
        <Button variant="ghost" size="sm">
          3 new comments
        </Button>
      </PullRequestSidebarSection>
      <PullRequestSidebarSection title="Reviewers">
        <PullRequestPersonRow
          login="maya"
          trailing={<PullRequestReviewerMark state="APPROVED" />}
        />
        <PullRequestPersonRow
          login="jonas"
          trailing={<PullRequestReviewerMark state="CHANGES_REQUESTED" />}
        />
        <PullRequestPersonRow
          login="li"
          trailing={<PullRequestReviewerMark state="REQUESTED" />}
        />
      </PullRequestSidebarSection>
      <PullRequestSidebarSection title="Assignees" empty />
      <PullRequestSidebarSection title="Labels">
        <PullRequestChipRow>
          <Chip muted>ui</Chip>
          <Chip muted>home</Chip>
        </PullRequestChipRow>
      </PullRequestSidebarSection>
      <PullRequestSidebarSection title="Linked issues">
        <PullRequestLinkRow
          icon={<PullRequestIcon size={12} />}
          label="ENG-482"
          title="Home row should show continue watching"
          onOpen={() => {}}
        />
      </PullRequestSidebarSection>
      <PullRequestSidebarSection title="Stacked on" empty />
      <PullRequestSidebarSection title="Branch">
        <code>feat/home-row</code>
      </PullRequestSidebarSection>
      <PullRequestSidebarSection title="Participants">
        <PullRequestAvatarStack
          people={[{ login: "douwe" }, { login: "maya" }, { login: "jonas" }]}
        />
      </PullRequestSidebarSection>
      <PullRequestLifecycleActions
        closeLabel="Close pull request"
        onMarkReady={() => {}}
        onClose={() => {}}
      />
    </>
  );
}

function Overview(props: {
  verdict: PullRequestMergeBoxProps["verdict"];
  action?: string;
}) {
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState<"all" | "mine" | "unresolved">("all");

  return (
    <div
      style={{ padding: 24, display: "flex", flexDirection: "column", gap: 18 }}
    >
      <PullRequestTitleHeader
        state={{ label: "Open", tone: "success" }}
        title="Build the Home row from the watch history"
        author="douwe"
        headRef="feat/home-row"
        baseRef="main"
        opened="3 weeks ago"
        additions={3567}
        deletions={208}
        size={{ added: 5, removed: 0 }}
        actions={
          <>
            <Button variant="ghost" size="sm" aria-label="Refresh">
              <RefreshIcon size={14} />
            </Button>
            <Button variant="ghost" size="sm" aria-label="Open on GitHub">
              <WebIcon size={14} />
            </Button>
          </>
        }
      />
      <PullRequestOverviewLayout
        sidebar={<Sidebar />}
        main={
          <>
            <PullRequestMergeBox
              verdict={props.verdict}
              cells={CELLS}
              action={
                props.action ? (
                  <Button variant="primary" size="sm">
                    {props.action}
                  </Button>
                ) : undefined
              }
            />
            <PullRequestNarrowOnly>
              <PullRequestChipRow>
                <Chip>3 new comments</Chip>
                <Chip>1 approval</Chip>
                <Chip mono>feat/home-row</Chip>
              </PullRequestChipRow>
            </PullRequestNarrowOnly>
            <PullRequestDescriptionCard
              meta="Last edited by maya 2 weeks ago"
              trailing={
                <Button variant="ghost" size="sm">
                  Edit
                </Button>
              }
              footer={
                <Reactions
                  start={[
                    {
                      content: "ROCKET",
                      emoji: "\u{1F680}",
                      count: 2,
                      mine: true,
                    },
                  ]}
                />
              }
            >
              <PullRequestTextBlocks
                renderMarkdown={md}
                blocks={[
                  {
                    kind: "markdown",
                    summary: null,
                    markdown:
                      "Adds the **Continue watching** row.\n\n- [x] Row\n- [ ] Empty state",
                  },
                  {
                    kind: "details",
                    summary: "Screenshots",
                    markdown: "Before and after, on iPhone and TV.",
                  },
                ]}
              />
            </PullRequestDescriptionCard>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <strong style={{ flex: 1 }}>Comments</strong>
              <SegmentedControl
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: "All" },
                  { value: "unresolved", label: "Unresolved" },
                  { value: "mine", label: "Mine" },
                ]}
              />
            </div>
            <PullRequestComposer
              draft={draft}
              onDraftChange={setDraft}
              renderPreview={md}
              onComment={() => setDraft("")}
              closeLabel="Close pull request"
              onClose={() => {}}
            />
            <PullRequestRail>
              <PullRequestRailItem>
                <PullRequestCommentCard
                  author="maya"
                  age="2 weeks ago"
                  verdict={{ label: "Approved", tone: "success" }}
                  menu={[
                    { label: "Copy link" },
                    { label: "Quote reply" },
                    { label: "View on GitHub" },
                  ]}
                  footer={<Reactions start={[]} />}
                >
                  {md("Looks good. One nit inline.")}
                </PullRequestCommentCard>
              </PullRequestRailItem>
              <PullRequestRailItem>
                <PullRequestCommitRun
                  commits={[
                    {
                      id: "a",
                      subject: "fix: empty state copy",
                      author: "douwe",
                      age: "1 week ago",
                      shortOid: "4f2a91c",
                      onCopy: () => {},
                    },
                    {
                      id: "b",
                      subject: "test: home row snapshot",
                      author: "douwe",
                      age: "1 week ago",
                      shortOid: "9be03d1",
                      onCopy: () => {},
                    },
                  ]}
                />
              </PullRequestRailItem>
              <PullRequestNewDivider />
              <PullRequestRailItem>
                <PullRequestCommentCard
                  author="jonas"
                  age="2 days ago"
                  verdict={{ label: "Changes requested", tone: "error" }}
                  inline={[
                    {
                      id: "i1",
                      location: "src/home/Row.tsx:42",
                      firstLine: "This re-renders on every tick.",
                      resolved: false,
                      onView: () => {},
                    },
                    {
                      id: "i2",
                      location: "src/home/Row.tsx:80",
                      firstLine: "Nit: name.",
                      resolved: true,
                      onView: () => {},
                    },
                  ]}
                >
                  {md("Two things before this can go in.")}
                </PullRequestCommentCard>
              </PullRequestRailItem>
              <PullRequestRailItem>
                <PullRequestCommentCard author="douwe" age="1 day ago" isAuthor>
                  {md("Fixed both.")}
                </PullRequestCommentCard>
              </PullRequestRailItem>
            </PullRequestRail>
          </>
        }
      />
    </div>
  );
}

export const Wide: Story = {
  render: () => (
    <Overview
      verdict={{
        kind: "conflicts",
        tone: "danger",
        headline: "Merge conflicts",
        reason: "Also: 2 checks failing, draft",
      }}
      action="Resolve in a session"
    />
  ),
};

export const Ready: Story = {
  render: () => (
    <Overview
      verdict={{
        kind: "ready",
        tone: "success",
        headline: "Ready to merge",
        reason: "Nothing blocks merging.",
      }}
      action="Merge"
    />
  ),
};

export const Narrow: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
  render: () => (
    <div style={{ maxWidth: 520 }}>
      <Overview
        verdict={{
          kind: "checks_pending",
          tone: "warning",
          headline: "3 required pending",
          reason: "Also: review required",
        }}
      />
    </div>
  ),
};

/** Blocked by checks, for a viewer GitHub lets bypass branch protection. */
export const MergeBoxBypass: Story = {
  render: () => (
    <div
      style={{
        padding: 24,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        maxWidth: 760,
      }}
    >
      <PullRequestMergeBox
        verdict={{
          kind: "checks_failing",
          tone: "danger",
          headline: "2 checks failing",
          reason: "Also: review required",
        }}
        cells={CELLS}
        action={<Button size="sm">View checks</Button>}
        secondaryAction={
          <Button variant="danger" size="sm">
            Bypass rules and merge
          </Button>
        }
      />
      <PullRequestMergeBox
        compact
        verdict={{
          kind: "review_required",
          tone: "warning",
          headline: "Review required",
          reason: "At least 1 approving review is required.",
        }}
        cells={CELLS}
        secondaryAction={
          <Button variant="danger" size="sm">
            Bypass rules and merge
          </Button>
        }
      />
    </div>
  ),
};

export const MergeBoxStates: Story = {
  render: () => (
    <div
      style={{
        padding: 24,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        maxWidth: 760,
      }}
    >
      <PullRequestMergeBox
        verdict={{
          kind: "draft",
          tone: "muted",
          headline: "Draft",
          reason: "Mark it ready for review when it's done.",
        }}
        cells={CELLS}
        action={<Button size="sm">Ready for review</Button>}
      />
      <PullRequestMergeBox
        verdict={{
          kind: "merged",
          tone: "accent",
          headline: "Merged into main",
          reason: "The branch can be deleted.",
        }}
        cells={CELLS}
        action={
          <Button variant="secondary" size="sm">
            Delete branch
          </Button>
        }
      />
      <PullRequestMergeBox
        compact
        verdict={{
          kind: "closed",
          tone: "muted",
          headline: "Closed without merge",
          reason: "Reopen it to carry on.",
        }}
        cells={CELLS}
        action={<Button size="sm">Reopen</Button>}
      />
    </div>
  ),
};

function EditingDescription() {
  const [draft, setDraft] = useState(
    "Moves the watch history into the Home row.\n\n- [x] Filter hidden items",
  );

  return (
    <div style={{ padding: 24, maxWidth: 760 }}>
      <PullRequestDescriptionCard meta="maya opened this 2 weeks ago · Last edited by maya 3 days ago">
        <PullRequestComposer
          draft={draft}
          onDraftChange={setDraft}
          renderPreview={md}
          onComment={() => {}}
          submitLabel="Save"
          busyLabel="Saving"
          placeholder="Describe this pull request"
          allowEmpty
          closeLabel="Cancel"
          onClose={() => {}}
        />
      </PullRequestDescriptionCard>
    </div>
  );
}

export const DescriptionEditing: Story = {
  render: () => <EditingDescription />,
};
