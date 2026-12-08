/**
 * The sidebar's projects: its folders, each folding over the projects it
 * holds, then the projects at the top level. A project drags onto a folder
 * to move in, or onto the top level to move back out.
 */

import { type DragEvent, useState } from "react";
import { groupProjectsByFolder } from "@argus/client-core";
import { AppSidebarDropArea, AppSidebarFolder } from "@argus/peacock";
import type { RemoteProject } from "../../lib/protocol";
import type { Screen } from "../../routing/screens";
import { useProjectsStore } from "../../stores/projects";
import { capture } from "../../telemetry/telemetry";
import type { FolderActions } from "./SidebarFolders";
import { ProjectSection, projectShownInSearch } from "./SidebarProjectSection";
import { useShellPrefs } from "./shellPrefs";

/** The drop target for the top level, beside folder ids. */
const TOP = "";
const DRAG_TYPE = "application/x-argus-project";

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
  const folders = useProjectsStore((s) => s.folders);
  const sessionsByRepo = useProjectsStore((s) => s.sessionsByRepo);
  const collapsedFolders = useShellPrefs((s) => s.collapsedFolders);
  const toggleFolderCollapsed = useShellPrefs((s) => s.toggleFolderCollapsed);
  const [dragging, setDragging] = useState<RemoteProject | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const searching = query.length > 0;
  const grouped = groupProjectsByFolder(projects, folders, {
    visible: searching
      ? (p) => projectShownInSearch(p, sessionsByRepo[p.repo_root], query)
      : undefined,
  });

  const endDrag = () => {
    setDragging(null);
    setOver(null);
  };
  /** Where a dragged project can land; its own folder isn't somewhere to move. */
  const dropProps = (target: string) => ({
    onDragOver: (e: DragEvent<HTMLDivElement>) => {
      if (!dragging || (dragging.folder_id ?? TOP) === target) {
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setOver(target);
    },
    onDragLeave: (e: DragEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setOver((now) => (now === target ? null : now));
      }
    },
    onDrop: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (dragging) {
        actions.move(dragging.repo_root, target === TOP ? null : target);
      }
      endDrag();
    },
  });

  const section = (project: RemoteProject) => (
    <ProjectSection
      key={project.repo_root}
      dragging={dragging?.repo_root === project.repo_root}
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
      onDragEnd={actions.enabled ? endDrag : undefined}
      onDragStart={
        actions.enabled
          ? (e) => {
              e.dataTransfer.setData(DRAG_TYPE, project.repo_root);
              e.dataTransfer.effectAllowed = "move";
              setDragging(project);
            }
          : undefined
      }
    />
  );

  const fromFolder = dragging?.folder_id != null;

  return (
    <>
      {grouped.folders.map(({ folder, projects: members }) => (
        <AppSidebarFolder
          key={folder.id}
          collapsed={!searching && collapsedFolders.includes(folder.id)}
          color={folder.color}
          icon={folder.icon}
          count={members.length}
          dropTarget={over === folder.id}
          emptyHint={actions.enabled ? "Drag a project here" : undefined}
          name={folder.name}
          onContextMenu={
            actions.enabled
              ? (e) => {
                  e.preventDefault();
                  actions.folderMenu(folder, members.length, {
                    x: e.clientX,
                    y: e.clientY,
                  });
                }
              : undefined
          }
          onMenu={
            actions.enabled
              ? (position) =>
                  actions.folderMenu(folder, members.length, position)
              : undefined
          }
          onToggleCollapsed={() => {
            capture("web_sidebar_folder_toggled", {
              collapsed: !collapsedFolders.includes(folder.id),
            });
            toggleFolderCollapsed(folder.id);
          }}
          {...(actions.enabled ? dropProps(folder.id) : {})}
        >
          {members.map(section)}
        </AppSidebarFolder>
      ))}
      {(grouped.topLevel.length > 0 || fromFolder) && (
        <AppSidebarDropArea
          active={over === TOP}
          hint="Drop here to move it out of its folder"
          {...(actions.enabled ? dropProps(TOP) : {})}
        >
          {grouped.topLevel.map(section)}
        </AppSidebarDropArea>
      )}
    </>
  );
}
