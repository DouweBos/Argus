import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import {
  type AutomationPageId,
  AutomationPageList,
  type AutomationPageListRow,
} from "./AutomationPageList";

const ROWS: AutomationPageListRow[] = [
  { id: "overview", title: "Overview" },
  { id: "instructions", title: "Instructions", summary: "Morning triage" },
  { id: "schedule", title: "Schedule", summary: "09:00 weekdays" },
  { id: "scope", title: "Scope", summary: "Argus, conductor +1" },
  { id: "behaviour", title: "Behaviour", summary: "Propose" },
  { id: "memory", title: "Memory", summary: "3 memories" },
];

const meta: Meta<typeof AutomationPageList> = {
  title: "Automations/AutomationPageList",
  component: AutomationPageList,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 220 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof AutomationPageList>;

function Live({ rows }: { rows: AutomationPageListRow[] }) {
  const [selected, setSelected] = useState<AutomationPageId>("overview");

  return (
    <AutomationPageList
      rows={rows}
      selected={selected}
      onSelect={setSelected}
    />
  );
}

export const Overview: Story = { render: () => <Live rows={ROWS} /> };

/** Schedule has unsaved changes; Instructions can't be saved with an empty playbook. */
export const ChangedAndInvalid: Story = {
  render: () => (
    <Live
      rows={ROWS.map((row) => {
        if (row.id === "schedule") {
          return { ...row, summary: "08:30 weekdays", changed: true };
        }

        return row.id === "instructions"
          ? { ...row, summary: "Empty", changed: true, invalid: true }
          : row;
      })}
    />
  ),
};
