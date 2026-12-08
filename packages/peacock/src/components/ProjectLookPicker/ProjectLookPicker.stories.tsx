import type { ProjectColor, ProjectFolderIcon } from "@argus/remote-protocol";
import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { projectColorKey } from "../../lib/projectAccent";
import { FolderIconPicker } from "./FolderIconPicker";
import { ProjectColorPicker } from "./ProjectColorPicker";

const meta: Meta = {
  title: "Components/ProjectLookPicker",
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj;

function ColorDemo({
  initial,
  noneLabel,
  path,
}: {
  initial: ProjectColor | null;
  noneLabel: string;
  path?: string;
}) {
  const [color, setColor] = useState(initial);

  return (
    <ProjectColorPicker
      noneColor={path ? projectColorKey(path) : undefined}
      noneLabel={noneLabel}
      value={color}
      onChange={setColor}
    />
  );
}

function IconDemo({
  color,
  initial,
}: {
  color: ProjectColor | null;
  initial: ProjectFolderIcon | null;
}) {
  const [icon, setIcon] = useState(initial);

  return <FolderIconPicker color={color} value={icon} onChange={setIcon} />;
}

/** A folder with no colour yet. */
export const FolderColorDefault: Story = {
  render: () => <ColorDemo initial={null} noneLabel="Default" />,
};

export const FolderColorPicked: Story = {
  render: () => <ColorDemo initial="teal" noneLabel="Default" />,
};

/** A project on its path's colour; the none swatch previews it. */
export const ProjectColorAutomatic: Story = {
  render: () => (
    <ColorDemo
      initial={null}
      noneLabel="Automatic"
      path="/Users/me/Work/Acme/mobile-app"
    />
  ),
};

export const ProjectColorPicked: Story = {
  render: () => (
    <ColorDemo
      initial="amber"
      noneLabel="Automatic"
      path="/Users/me/Work/Acme/mobile-app"
    />
  ),
};

export const FolderIconPlain: Story = {
  render: () => <IconDemo color={null} initial={null} />,
};

/** Icons preview the folder's colour. */
export const FolderIconTinted: Story = {
  render: () => <IconDemo color="violet" initial="flask" />,
};

export const Disabled: Story = {
  render: () => (
    <ProjectColorPicker
      disabled
      noneLabel="Default"
      value="green"
      onChange={() => {}}
    />
  ),
};
