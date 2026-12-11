import type { ProjectColor, ProjectFolderIcon } from "@argus/remote-protocol";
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
  dropIndicator,
  dragging,
}: {
  name: string;
  branch?: string;
  sessions?: string[];
  dropIndicator?: "after" | "before";
  dragging?: boolean;
}) {
  return (
    <AppSidebarGroup dropIndicator={dropIndicator}>
      <AppSidebarProjectHeader
        branch={branch}
        dragging={dragging}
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
  dropIndicator,
  dragging,
  color,
  icon,
  subfolders = [],
}: {
  name: string;
  projects: string[];
  /** Rendered above its projects, a level further in. */
  subfolders?: ReactNode[];
  startCollapsed?: boolean;
  dropTarget?: boolean;
  dropIndicator?: "after" | "before";
  dragging?: boolean;
  color?: ProjectColor;
  icon?: ProjectFolderIcon;
}) {
  const [collapsed, setCollapsed] = useState(startCollapsed);

  return (
    <AppSidebarFolder
      collapsed={collapsed}
      color={color}
      icon={icon}
      count={projects.length + subfolders.length}
      dragging={dragging}
      dropIndicator={dropIndicator}
      dropTarget={dropTarget}
      emptyHint="Drag a project here"
      name={name}
      onDragStart={() => {}}
      onMenu={() => {}}
      onToggleCollapsed={() => setCollapsed((c) => !c)}
    >
      {subfolders}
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

/** Dragging `peacock` to sit between two projects, and to the end of a folder. */
export const InsertionLine: Story = {
  render: () => (
    <Frame>
      <AppSidebarFolder
        collapsed={false}
        count={2}
        name="Clients"
        onToggleCollapsed={() => {}}
      >
        <Project name="acme-web" />
        <Project dropIndicator="after" name="globex" />
      </AppSidebarFolder>
      <AppSidebarDropArea>
        <Project name="argus" />
        <Project dropIndicator="before" name="dotfiles" />
        <Project dragging name="peacock" />
      </AppSidebarDropArea>
    </Frame>
  ),
};

/** Dragging the `Archive` folder to sit between two others, and below the last. */
export const FolderInsertionLine: Story = {
  render: () => (
    <Frame>
      <Folder startCollapsed name="Clients" projects={["acme-web", "globex"]} />
      <Folder
        startCollapsed
        dropIndicator="before"
        name="Side projects"
        projects={["dotfiles"]}
      />
      <Folder dragging startCollapsed name="Archive" projects={["legacy"]} />
      <Folder dropIndicator="after" name="Experiments" projects={["sandbox"]} />
      <Project name="argus" />
    </Frame>
  ),
};

/** Three levels deep, one level folded, and a folder dragged into `Mobile`. */
export const Nested: Story = {
  render: () => (
    <Frame>
      <Folder
        name="Clients"
        projects={["globex"]}
        subfolders={[
          <Folder
            key="acme"
            name="Acme"
            projects={["acme-web"]}
            subfolders={[
              <Folder
                key="mobile"
                dropTarget
                name="Mobile"
                projects={["acme-ios", "acme-android"]}
              />,
            ]}
          />,
          <Folder
            key="initech"
            startCollapsed
            name="Initech"
            projects={["tps-reports"]}
            subfolders={[
              <Folder key="legacy" name="Legacy" projects={["mainframe"]} />,
            ]}
          />,
        ]}
      />
      <Folder dragging startCollapsed name="Archive" projects={["old-site"]} />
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

/** Folders with a colour, an icon, both, and neither. */
export const Customised: Story = {
  render: () => (
    <Frame>
      <Folder
        color="blue"
        icon="briefcase"
        name="Clients"
        projects={["acme-web", "acme-ios"]}
      />
      <Folder
        startCollapsed
        color="pink"
        icon="heart"
        name="Side projects"
        projects={["dotfiles"]}
      />
      <Folder startCollapsed icon="flask" name="Experiments" projects={[]} />
      <Folder startCollapsed color="amber" name="Archive" projects={[]} />
      <Project name="argus" />
    </Frame>
  ),
};
