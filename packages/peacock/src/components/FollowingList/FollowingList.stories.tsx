import type { SignalFollow } from "@argus/client-core";
import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { FollowingList } from "./FollowingList";

const NOW = new Date(2026, 11, 15, 12, 0).getTime();
const DAY = 86_400_000;
const UNTIL = new Date(2026, 11, 29, 12, 0).getTime();

function follow(
  patch: Partial<SignalFollow> & Pick<SignalFollow, "id">,
): SignalFollow {
  return {
    kind: "pull_request",
    url: "https://github.com/acme/shop/pull/12",
    title: "New checkout flow",
    reason: "feedback on the new checkout flow",
    feature_terms: [],
    parent_id: null,
    via: null,
    added_at: NOW - DAY,
    ends_at: UNTIL,
    ended_at: null,
    unreachable: null,
    ref: {},
    ...patch,
  };
}

const PR = follow({
  id: "pr",
  feature_terms: ["checkout", "one-tap pay", "saved cards"],
  added_at: NOW - 2 * DAY,
});
const ISSUE = follow({
  id: "issue",
  kind: "linear_issue",
  url: "https://linear.app/acme/issue/SHOP-88",
  title: "SHOP-88 Redesign the checkout",
  parent_id: "pr",
  via: "via #12",
  added_at: NOW - DAY,
});
const PROJECT = follow({
  id: "project",
  kind: "linear_project",
  url: "https://linear.app/acme/project/checkout",
  title: "Checkout revamp",
  parent_id: "pr",
  via: "via #12",
  added_at: NOW - DAY,
});
const THREAD = follow({
  id: "thread",
  kind: "slack_thread",
  url: "https://acme.slack.com/archives/C1/p1",
  title: "Has anyone tried the new checkout on Android yet?",
  reason: "Added by you",
  added_at: NOW - 3 * DAY,
  ends_at: null,
});
const UNREACHABLE = follow({
  id: "channel",
  kind: "slack_channel",
  url: "https://acme.slack.com/archives/C2",
  title: "#checkout-feedback",
  reason: "customer feedback on checkout",
  added_at: NOW - 4 * DAY,
  unreachable: "Argus isn't in #checkout-feedback. Invite @Argus to it.",
});
const ENDING = follow({
  id: "ending",
  kind: "linear_issue",
  url: "https://linear.app/acme/issue/SHOP-71",
  title: "SHOP-71 Address autocomplete misses flats",
  reason: "bug reports after the fix",
  added_at: NOW - 13 * DAY,
  ends_at: NOW + DAY,
});
const ENDED = [
  follow({
    id: "ended-pr",
    url: "https://github.com/acme/shop/pull/4",
    title: "Gift cards at checkout",
    feature_terms: ["gift card"],
    added_at: NOW - 30 * DAY,
    ends_at: NOW - 16 * DAY,
    ended_at: NOW - 16 * DAY,
  }),
  follow({
    id: "ended-channel",
    kind: "slack_channel",
    title: "#beta-testers",
    reason: "beta feedback",
    added_at: NOW - 40 * DAY,
    ends_at: NOW - 9 * DAY,
    ended_at: NOW - 9 * DAY,
  }),
];

const noop = () => {};
const ACTIONS = {
  onOpen: noop,
  onExtend: noop,
  onRemove: noop,
  onCatchUp: noop,
};
const add = () => Promise.resolve();

const meta: Meta<typeof FollowingList> = {
  title: "Automations/FollowingList",
  component: FollowingList,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 560 }}>
        <Story />
      </div>
    ),
  ],
  args: { now: NOW, actions: ACTIONS, onAdd: add },
};
export default meta;
type Story = StoryObj<typeof FollowingList>;

/** A PR with its feature terms and two Linear items derived from it, a thread, an unreachable channel, one ending tomorrow (Extend leads its menu) and an Ended group. */
export const Following: Story = {
  args: {
    follows: [PR, ISSUE, PROJECT, THREAD, UNREACHABLE, ENDING, ...ENDED],
  },
};

export const EndingSoon: Story = {
  args: { follows: [ENDING] },
};

export const Unreachable: Story = {
  args: { follows: [UNREACHABLE] },
};

export const OnlyEnded: Story = {
  args: { follows: ENDED },
};

/** A teammate's duty: send it the links. */
export const EmptyTeammateDuty: Story = {
  args: { follows: [], handle: "feedback" },
};

export const Empty: Story = {
  args: { follows: [] },
};

/** A paired device with monitor access only: the list, no Add or row menu. */
export const ReadOnly: Story = {
  args: {
    follows: [PR, ISSUE, PROJECT, THREAD, ...ENDED],
    onAdd: undefined,
    actions: undefined,
  },
};

/** Add opens a field for the link; a link the computer can't follow shows why. */
export const AddFailing: Story = {
  args: {
    follows: [THREAD],
    onAdd: () =>
      Promise.reject(
        new Error(
          "That isn't a Slack, GitHub or Linear link Argus can follow.",
        ),
      ),
  },
};

/** Extend or Stop following failed on the computer. */
export const ActionFailed: Story = {
  args: {
    follows: [PR, ISSUE, PROJECT],
    error: "Couldn't extend it — The computer is offline.",
  },
};

export const Interactive: Story = {
  render: (args) => {
    const [follows, setFollows] = useState<SignalFollow[]>([PR, ISSUE]);

    return (
      <FollowingList
        {...args}
        actions={{
          onOpen: noop,
          onCatchUp: noop,
          onExtend: (id, endsAt) =>
            setFollows((list) =>
              list.map((f) =>
                f.id === id ? { ...f, ends_at: endsAt, ended_at: null } : f,
              ),
            ),
          onRemove: (id) =>
            setFollows((list) =>
              list.filter((f) => f.id !== id && f.parent_id !== id),
            ),
        }}
        follows={follows}
        onAdd={async (url) => {
          setFollows((list) => [
            follow({
              id: url,
              kind: "slack_thread",
              url,
              title: url,
              reason: "Added by you",
              added_at: NOW,
            }),
            ...list,
          ]);
        }}
      />
    );
  },
};
