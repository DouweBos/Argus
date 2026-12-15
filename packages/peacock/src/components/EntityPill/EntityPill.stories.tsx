import type { Meta, StoryObj } from "@storybook/react";
import { Markdown } from "../Markdown/Markdown";
import { PullRequestState } from "../PullRequestState/PullRequestState";
import { EntityPill, type EntityPillKind } from "./EntityPill";

const meta: Meta<typeof EntityPill> = {
  title: "Components/EntityPill",
  component: EntityPill,
  args: { kind: "run", children: "Nightly disk sweep", onOpen: () => {} },
};
export default meta;

type Story = StoryObj<typeof EntityPill>;

export const Default: Story = {};

const KINDS: EntityPillKind[] = [
  "agent",
  "session",
  "commit",
  "branch",
  "automation",
  "run",
  "ciRun",
  "teammate",
  "assistant",
  "pullRequest",
  "issue",
  "externalIssue",
  "proposal",
  "blueprint",
  "device",
  "usage",
  "inbox",
  "settings",
  "screen",
];

export const AllKinds: Story = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {KINDS.map((kind) => (
        <EntityPill key={kind} kind={kind} onOpen={() => {}}>
          {kind}
        </EntityPill>
      ))}
    </div>
  ),
};

function proseKind(url: string): EntityPillKind {
  if (url.includes("/runs/")) {
    return "run";
  }

  return url.includes("/agents/") ? "agent" : "settings";
}

/** In a chat reply, as the web client renders `argus://` links. */
export const InProse: Story = {
  render: () => (
    <Markdown
      text="Started [Nightly disk sweep](argus://automations/a1/runs/r1) and handed the fix to [Fix login crash](argus://sessions/s1/agents/a2). Shortcuts are in [Keyboard](argus://settings/keyboard)."
      renderEmbed={(kind, url, label) =>
        kind === "link" && url.startsWith("argus://") ? (
          <EntityPill kind={proseKind(url)} title={url} onOpen={() => {}}>
            {label}
          </EntityPill>
        ) : null
      }
    />
  ),
};

/** A `#123` pill in a pull request's body carries the linked PR's state icon. */
export const PullRequestWithState: Story = {
  args: {
    kind: "pullRequest",
    children: "#38736 Fix Server Component matching",
    icon: <PullRequestState number={38736} state="merged" size={11} />,
  },
};
