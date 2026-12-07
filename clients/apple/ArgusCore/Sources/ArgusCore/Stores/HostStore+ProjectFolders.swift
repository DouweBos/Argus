import ArgusKit
import Foundation

/// Sidebar folders: host-owned like the project list, so every client sees one grouping.
/// The host captures `project_folder_action` for each change; clients count nothing here.
extension HostStore {
  /// The new folder's id, nil when it couldn't be made.
  @discardableResult
  public func createProjectFolder(name: String) async -> String? {
    guard let backend else { return nil }
    do {
      let result = try await backend.request(
        .projectsCreateFolder, ArgusProtocol.MethodsTypes.ProjectsCreateFolderParams(name: name),
        as: ArgusProtocol.MethodsTypes.ProjectsCreateFolderResult.self)
      await refreshProjects()
      return result.folder.id
    } catch {
      report(error)
      return nil
    }
  }

  /// A new folder, with the project that asked for it moved in.
  public func createProjectFolder(name: String, moving repoRoot: String?) async {
    guard let id = await createProjectFolder(name: name) else { return }
    if let repoRoot { await moveProject(repoRoot: repoRoot, toFolder: id) }
  }

  public func renameProjectFolder(id: String, name: String) async {
    if let index = projectFolders.firstIndex(where: { $0.id == id }) { projectFolders[index].name = name }
    await send(.projectsRenameFolder, ArgusProtocol.MethodsTypes.ProjectsRenameFolderParams(folderId: id, name: name))
  }

  /// Its projects go back to the top level; none is removed.
  public func deleteProjectFolder(id: String) async {
    projectFolders.removeAll { $0.id == id }
    for index in projects.indices where projects[index].folderId == id { projects[index].folderId = nil }
    await send(.projectsDeleteFolder, ArgusProtocol.MethodsTypes.ProjectsDeleteFolderParams(folderId: id))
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
