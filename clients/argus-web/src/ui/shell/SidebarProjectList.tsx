/**
 * The sidebar's projects: its folders, nesting as deep as the host allows,
 * each folding over its subfolders and then its projects, then the projects at
 * the top level. Projects and folders drag to sort, or onto a folder to go in.
 */

import {
  type ProjectFolderNode,
  projectFolderTree,
} from "@argus/client-core";
import { AppSidebarDropArea, AppSidebarFolder } from "@argus/peacock";
import type { ProjectFolder, RemoteProject } from "../../lib/protocol";
import type { Screen } from "../../routing/screens";
import { useProjectsStore } from "../../stores/projects";
import { capture } from "../../telemetry/telemetry";
import type { FolderActions } from "./SidebarFolders";
import { ProjectSection, projectShownInSearch } from "./SidebarProjectSection";
import { useShellPrefs } from "./shellPrefs";
import { useSidebarDrag } from "./useSidebarDrag";

const NO_FOLDERS: ProjectFolder[] = [];

export function SidebarProjectList({
  actions,
  go,
  query,
  screen,
}: {
  actions: FolderActions;
  go: (to: Screen) => void;
  query: string;
  screen: Screen;
}) {
  const projects = useProjectsStore((s) => s.projects);
  const folders = useProjectsStore((s) => s.folders) ?? NO_FOLDERS;
  const sessionsByRepo = useProjectsStore((s) => s.sessionsByRepo);
  const collapsedFolders = useShellPrefs((s) => s.collapsedFolders);
  const toggleFolderCollapsed = useShellPrefs((s) => s.toggleFolderCollapsed);
  const drag = useSidebarDrag(folders, actions);

  const searching = query.length > 0;
  const tree = projectFolderTree(projects, folders, {
    visible: searching
      ? (p) => projectShownInSearch(p, sessionsByRepo[p.repo_root], query)
      : undefined,
  });

  const section = (project: RemoteProject) => (
    <ProjectSection
      key={project.repo_root}
      go={go}
      project={project}
      query={query}
      screen={screen}
      onContextMenu={
        actions.enabled
          ? (e) => {
              e.preventDefault();
              actions.projectMenu(project, { x: e.clientX, y: e.clientY });
            }
          : undefined
      }
      {...(actions.enabled ? drag.projectProps(project) : {})}
    />
  );

  const folder = ({
    folder: f,
    folders: subfolders,
    projects: members,
    total,
  }: ProjectFolderNode<RemoteProject, ProjectFolder>) => (
    <AppSidebarFolder
      key={f.id}
      collapsed={!searching && collapsedFolders.includes(f.id)}
      color={f.color}
      icon={f.icon}
      count={total}
      emptyHint={actions.enabled ? "Drag a project here" : undefined}
      name={f.name}
      onContextMenu={
        actions.enabled
          ? (e) => {
              e.preventDefault();
              actions.folderMenu(f, { x: e.clientX, y: e.clientY });
            }
          : undefined
      }
      onMenu={
        actions.enabled
          ? (position) => actions.folderMenu(f, position)
          : undefined
      }
      onToggleCollapsed={() => {
        capture("web_sidebar_folder_toggled", {
          collapsed: !collapsedFolders.includes(f.id),
        });
        toggleFolderCollapsed(f.id);
      }}
      {...(actions.enabled ? drag.folderProps(f.id) : {})}
    >
      {subfolders.map(folder)}
      {members.map(section)}
    </AppSidebarFolder>
  );

  return (
    <>
      {tree.folders.map(folder)}
      {(tree.topLevel.length > 0 || drag.fromFolder) && (
        <AppSidebarDropArea
          hint="Drop here to move it out of its folder"
          {...(actions.enabled ? drag.topProps() : {})}
        >
          {tree.topLevel.map(section)}
        </AppSidebarDropArea>
      )}
    </>
  );
}
