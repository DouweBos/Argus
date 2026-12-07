import type { Meta, StoryObj } from "@storybook/react";
import { useState, type ReactNode } from "react";
import { AppSidebar, AppSidebarGroup } from "./AppSidebar";
import { AppSidebarDropArea, AppSidebarFolder } from "./AppSidebarFolder";
import {
  AppSidebarProjectHeader,
  AppSidebarSessionRow,
} from "./AppSidebarRows";

const meta: Meta<typeof AppSidebarFolder> = {
  title: "Composites/AppSidebarFolder",
  component: AppSidebarFolder,
  parameters: { layout: "fullscreen" },
};
export default meta;
type Story = StoryObj<typeof AppSidebarFolder>;

function Frame({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        width: 272,
        height: 420,
        background: "var(--chrome-sidebar)",
        borderRadius: 12,
        overflow: "hidden",
        display: "flex",
      }}
    >
      <AppSidebar style={{ flex: 1 }}>{children}</AppSidebar>
    </div>
  );
}

function Project({
  name,
  branch = "main",
  sessions = [],
}: {
  name: string;
  branch?: string;
  sessions?: string[];
}) {
  return (
    <AppSidebarGroup>
      <AppSidebarProjectHeader
        branch={branch}
        name={name}
        projectKey={`/src/${name}`}
        onDragStart={() => {}}
      />
      {sessions.map((title, i) => (
        <AppSidebarSessionRow key={title} age={`${i + 1}h`} title={title} />
      ))}
    </AppSidebarGroup>
  );
}

function Folder({
  name,
  projects,
  startCollapsed = false,
  dropTarget,
}: {
  name: string;
  projects: string[];
  startCollapsed?: boolean;
  dropTarget?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(startCollapsed);

  return (
    <AppSidebarFolder
      collapsed={collapsed}
      count={projects.length}
      dropTarget={dropTarget}
      emptyHint="Drag a project here"
      name={name}
      onMenu={() => {}}
      onToggleCollapsed={() => setCollapsed((c) => !c)}
    >
      {projects.map((p, i) => (
        <Project
          key={p}
          name={p}
          sessions={i === 0 ? ["Restyle the settings", "Fix the badge"] : []}
        />
      ))}
    </AppSidebarFolder>
  );
}

export const Expanded: Story = {
  render: () => (
    <Frame>
      <Folder name="Clients" projects={["acme-web", "acme-ios", "globex"]} />
      <Project name="argus" />
    </Frame>
  ),
};

export const Collapsed: Story = {
  render: () => (
    <Frame>
      <Folder
        startCollapsed
        name="Clients"
        projects={["acme-web", "acme-ios", "globex"]}
      />
      <Folder startCollapsed name="Side projects" projects={["dotfiles"]} />
      <Project name="argus" />
    </Frame>
  ),
};

export const DropTarget: Story = {
  render: () => (
    <Frame>
      <Folder dropTarget name="Clients" projects={["acme-web"]} />
      <AppSidebarDropArea>
        <Project name="argus" />
        <Project name="peacock" />
      </AppSidebarDropArea>
    </Frame>
  ),
};

export const Empty: Story = {
  render: () => (
    <Frame>
      <Folder name="Archive" projects={[]} />
      <Project name="argus" />
    </Frame>
  ),
};

/** Dragging a foldered project with nothing at the top level yet. */
export const TopLevelDropTarget: Story = {
  render: () => (
    <Frame>
      <Folder name="Clients" projects={["acme-web", "globex"]} />
      <AppSidebarDropArea
        active
        hint="Drop here to move it out of its folder"
      />
    </Frame>
  ),
};
