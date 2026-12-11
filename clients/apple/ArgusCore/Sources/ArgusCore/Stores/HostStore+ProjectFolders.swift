import ArgusKit
import Foundation

/// Sidebar folders: host-owned like the project list, so every client sees one grouping.
/// The host captures `project_folder_action` for each change; clients count nothing here.
extension HostStore {
  /// The new folder's id, in `parent` (nil: the top level); nil when it couldn't be made.
  @discardableResult
  public func createProjectFolder(name: String, parent: String? = nil) async -> String? {
    guard let backend else { return nil }
    do {
      let result = try await backend.request(
        .projectsCreateFolder, ArgusProtocol.MethodsTypes.ProjectsCreateFolderParams(name: name, parentId: parent),
        as: ArgusProtocol.MethodsTypes.ProjectsCreateFolderResult.self)
      await refreshProjects()
      return result.folder.id
    } catch {
      report(error)
      return nil
    }
  }

  /// A new folder, with the project that asked for it moved in.
  public func createProjectFolder(name: String, moving repoRoot: String?, parent: String? = nil) async {
    guard let id = await createProjectFolder(name: name, parent: parent) else { return }
    if let repoRoot { await moveProject(repoRoot: repoRoot, toFolder: id) }
  }

  public func renameProjectFolder(id: String, name: String) async {
    if let index = projectFolders.firstIndex(where: { $0.id == id }) { projectFolders[index].name = name }
    await send(.projectsRenameFolder, ArgusProtocol.MethodsTypes.ProjectsRenameFolderParams(folderId: id, name: name))
  }

  /// Its projects and subfolders move up to its parent; none is removed.
  public func deleteProjectFolder(id: String) async {
    (projectFolders, projects) = ProjectFolderTree.deleting(id, folders: projectFolders, projects: projects)
    await send(.projectsDeleteFolder, ArgusProtocol.MethodsTypes.ProjectsDeleteFolderParams(folderId: id))
  }

  /// Whether the project's own computer takes a colour; an older one would fail the call.
  public func canSetLook(of project: RemoteProject) -> Bool {
    project.projectLooks ?? projectLooks
  }

  /// Whether the folder's own computer takes a colour and icon.
  public func canSetLook(of folder: RemoteProjectFolder) -> Bool {
    folder.projectLooks ?? projectLooks
  }

  /// A folder's colour and icon; nil keeps the default look.
  public func setProjectFolderAppearance(
    id: String, color: ArgusProtocol.ProjectColor?, icon: ArgusProtocol.ProjectFolderIcon?
  ) async {
    guard let index = projectFolders.firstIndex(where: { $0.id == id }) else { return }
    projectFolders[index].color = color
    projectFolders[index].icon = icon
    await send(
      .projectsSetFolderAppearance,
      ArgusProtocol.MethodsTypes.ProjectsSetFolderAppearanceParams(folderId: id, color: color, icon: icon))
  }

  /// A project's badge colour; nil goes back to the hash of its path.
  public func setProjectColor(repoRoot: String, color: ArgusProtocol.ProjectColor?) async {
    guard let index = projects.firstIndex(where: { $0.repoRoot == repoRoot }), projects[index].color != color
    else { return }
    projects[index].color = color
    await send(.projectsSetColor, ArgusProtocol.MethodsTypes.ProjectsSetColorParams(repoRoot: repoRoot, color: color))
  }

  /// Into a folder, or back to the top level with nil.
  public func moveProject(repoRoot: String, toFolder folderId: String?) async {
    guard let index = projects.firstIndex(where: { $0.repoRoot == repoRoot }),
      projects[index].folderId != folderId
    else { return }
    projects[index].folderId = folderId
    await send(
      .projectsMoveToFolder, ArgusProtocol.MethodsTypes.ProjectsMoveToFolderParams(repoRoot: repoRoot, folderId: folderId))
  }

  /// Into a folder (nil: the top level), just before `before` there, or last with nil.
  public func reorderProject(repoRoot: String, toFolder folderId: String?, before: String?) async {
    guard let moved = ProjectReorder.apply(projects, moving: repoRoot, toFolder: folderId, before: before) else {
      return
    }
    projects = moved
    await send(
      .projectsReorder,
      ArgusProtocol.MethodsTypes.ProjectsReorderParams(repoRoot: repoRoot, folderId: folderId, beforeRepoRoot: before))
  }

  /// Into `parent` (nil: the top level), just before folder `before` there, or last with nil;
  /// `machine` names a folder's host (nil: the only one).
  public func reorderProjectFolder(
    id: String, parent: String?, before: String?, machine: (String) -> HostId? = { _ in nil }
  ) async {
    guard
      let moved = ProjectFolderReorder.apply(
        projectFolders, moving: id, into: parent, before: before, machine: machine)
    else { return }
    projectFolders = moved
    await send(
      .projectsReorderFolder,
      ArgusProtocol.MethodsTypes.ProjectsReorderFolderParams(folderId: id, parentId: parent, beforeFolderId: before))
  }

  /// Applied optimistically above; the refresh settles it either way.
  private func send<Params: Encodable & Sendable>(_ method: RemoteMethod, _ params: Params) async {
    guard let backend else { return }
    do {
      try await backend.request(method, params, as: IgnoredResult.self)
    } catch {
      report(error)
    }
    await refreshProjects()
  }
}
