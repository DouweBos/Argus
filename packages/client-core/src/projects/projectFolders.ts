/**
 * The sidebar's project list grouped into its folders: every folder in its
 * own order with its members, then the projects at the top level, both in
 * the host's order.
 */

export interface FolderMember {
  /** Absent at the top level and from hosts without folders. */
  folder_id?: string | null;
}

export interface ProjectFolderGroup<P, F> {
  folder: F;
  projects: P[];
}

export interface GroupedProjects<P, F> {
  folders: ProjectFolderGroup<P, F>[];
  topLevel: P[];
}

export interface GroupProjectsOptions<P> {
  /**
   * Narrows the list, e.g. to search hits. While it's set, folders left with
   * no projects are dropped rather than shown empty.
   */
  visible?: (project: P) => boolean;
}

export function groupProjectsByFolder<
  P extends FolderMember,
  F extends { id: string },
>(
  projects: readonly P[],
  folders: readonly F[] | null | undefined,
  { visible }: GroupProjectsOptions<P> = {},
): GroupedProjects<P, F> {
  const groups = (folders ?? []).map((folder) => ({
    folder,
    projects: [] as P[],
  }));
  const byId = new Map(groups.map((g) => [g.folder.id, g]));
  const topLevel: P[] = [];
  for (const project of projects) {
    if (visible && !visible(project)) {
      continue;
    }
    // A folder this list doesn't name (deleted meanwhile) leaves it at the top.
    const group = project.folder_id ? byId.get(project.folder_id) : undefined;
    (group ? group.projects : topLevel).push(project);
  }

  return {
    folders: visible ? groups.filter((g) => g.projects.length > 0) : groups,
    topLevel,
  };
}
