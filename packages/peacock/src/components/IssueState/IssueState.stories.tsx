import type { Meta, StoryObj } from "@storybook/react";
import { EntityPill } from "../EntityPill/EntityPill";
import { IssueState } from "./IssueState";

const meta: Meta<typeof IssueState> = {
  title: "Primitives/IssueState",
  component: IssueState,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof IssueState>;

export const Open: Story = { args: { state: "open" } };
export const Closed: Story = { args: { state: "closed" } };

export const InPills: Story = {
  render: () => (
    <p>
      Fixes{" "}
      <EntityPill
        kind="externalIssue"
        icon={<IssueState state="open" size={11} />}
        onOpen={() => {}}
      >
        #38735 Children change with the same set
      </EntityPill>{" "}
      and{" "}
      <EntityPill
        kind="externalIssue"
        icon={<IssueState state="closed" size={11} />}
        onOpen={() => {}}
      >
        #38745 Deleted keyed component
      </EntityPill>
      .
    </p>
  ),
};
