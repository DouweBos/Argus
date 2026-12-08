import type { Meta, StoryObj } from "@storybook/react";
import { ProjectBadge } from "./ProjectBadge";
import { SAMPLE_PROJECT_ICON } from "./sampleIcon";

const meta: Meta<typeof ProjectBadge> = {
  title: "Primitives/ProjectBadge",
  component: ProjectBadge,
  args: { name: "argus-web", projectKey: "/Users/me/argus-web", size: "sm" },
};
export default meta;
type Story = StoryObj<typeof ProjectBadge>;

export const Default: Story = {};

export const Sizes: Story = {
  render: (args) => (
    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
      <ProjectBadge {...args} size="sm" />
      <ProjectBadge {...args} size="md" />
      <ProjectBadge {...args} size="lg" />
    </div>
  ),
};

export const Palette: Story = {
  render: () => (
    <div style={{ display: "flex", gap: 8 }}>
      {["acme-web", "Argus", "media server", "docs", "ios-app", "tv"].map(
        (name) => (
          <ProjectBadge key={name} name={name} projectKey={`/src/${name}`} />
        ),
      )}
    </div>
  ),
};

/** No path to colour it: a neutral badge, as for a scratch pad. */
export const Neutral: Story = { args: { projectKey: undefined } };

/** The project's own app icon or favicon, in place of its initials. */
export const WithIcon: Story = { args: { iconSrc: SAMPLE_PROJECT_ICON } };

/** An icon beside the initials of a project without one, at every size. */
export const IconAndInitials: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: 12 }}>
      {(["sm", "md", "lg"] as const).map((size) => (
        <div
          key={size}
          style={{ display: "flex", gap: 8, alignItems: "center" }}
        >
          <ProjectBadge {...args} iconSrc={SAMPLE_PROJECT_ICON} size={size} />
          <ProjectBadge {...args} size={size} />
        </div>
      ))}
    </div>
  ),
};

/** An icon that fails to load falls back to the initials. */
export const BrokenIcon: Story = {
  args: { iconSrc: "data:image/png;base64,broken" },
};
