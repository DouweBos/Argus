/**
 * The sidebar's projects: its folders, each folding over the projects it
 * holds, then the projects at the top level. A project drags onto a folder's
 * header to move in, or between projects to sit there, in a folder or not.
 * A folder drags by its header to sort it among the folders.
 */

import { type DragEvent, useState } from "react";
import { groupProjectsByFolder } from "@argus/client-core";
import { AppSidebarDropArea, AppSidebarFolder } from "@argus/peacock";
import type { RemoteProject } from "../../lib/protocol";
import type { Screen } from "../../routing/screens";
import { useProjectsStore } from "../../stores/projects";
import { capture } from "../../telemetry/telemetry";
import type { FolderActions } from "./SidebarFolders";
import { dropGroupsIn, type SidebarDrop, sidebarDropAt } from "./sidebarDrop";
import { ProjectSection, projectShownInSearch } from "./SidebarProjectSection";
import { useShellPrefs } from "./shellPrefs";
import { useFolderDrag } from "./useFolderDrag";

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
  const [drop, setDrop] = useState<
    (SidebarDrop & { list: string }) | null
  >(null);
  const folderDrag = useFolderDrag(actions.reorderFolder);

  const searching = query.length > 0;
  const grouped = groupProjectsByFolder(projects, folders, {
    visible: searching
      ? (p) => projectShownInSearch(p, sessionsByRepo[p.repo_root], query)
      : undefined,
  });

  const endDrag = () => {
    setDragging(null);
    setDrop(null);
  };
  /** A folder, or the top level: where among it the pointer would drop. */
  const dropProps = (list: string) => ({
    onDragOver: (e: DragEvent<HTMLDivElement>) => {
      if (folderDrag.over(e) || !dragging) {
        return;
      }
      const at = sidebarDropAt({
        folderId: list === TOP ? null : list,
        groups: dropGroupsIn(e.currentTarget),
        y: e.clientY,
        dragging: {
          repoRoot: dragging.repo_root,
          folderId: dragging.folder_id ?? null,
        },
      });
      const next = at && { ...at, list };
      // Fires every few ms while hovering; keep the state when nothing moved.
      setDrop((now) =>
        JSON.stringify(now) === JSON.stringify(next) ? now : next,
      );
      if (next) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }
    },
    onDragLeave: (e: DragEvent<HTMLDivElement>) => {
      if (folderDrag.leave(e)) {
        return;
      }
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setDrop((now) => (now?.list === list ? null : now));
      }
    },
    onDrop: (e: DragEvent<HTMLDivElement>) => {
      if (folderDrag.drop(e)) {
        return;
      }
      e.preventDefault();
      if (dragging && drop?.list === list) {
        if (drop.kind === "folder") {
          actions.move(dragging.repo_root, drop.folderId);
        } else {
          actions.reorder(dragging.repo_root, drop.folderId, drop.before);
        }
      }
      endDrag();
    },
  });
  const line = drop?.kind === "insert" ? drop.line : null;

  const section = (project: RemoteProject) => (
    <ProjectSection
      key={project.repo_root}
      dragging={dragging?.repo_root === project.repo_root}
      dropIndicator={
        line?.repoRoot === project.repo_root ? line.edge : undefined
      }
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
          dropTarget={drop?.kind === "folder" && drop.folderId === folder.id}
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
          {...(actions.enabled
            ? { ...dropProps(folder.id), ...folderDrag.folderProps(folder.id) }
            : {})}
        >
          {members.map(section)}
        </AppSidebarFolder>
      ))}
      {(grouped.topLevel.length > 0 || fromFolder) && (
        <AppSidebarDropArea
          active={drop?.list === TOP && !line}
          hint="Drop here to move it out of its folder"
          {...(actions.enabled ? dropProps(TOP) : {})}
        >
          {grouped.topLevel.map(section)}
        </AppSidebarDropArea>
      )}
    </>
  );
}
