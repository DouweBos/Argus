import ArgusCore
import ArgusKit
import SwiftUI

extension ProjectFolderTree {
  /// What deleting a folder does, for its confirmation.
  public static let deleteMessage = "Its projects and folders move up a level. No project is removed."
}

/// A project's Move to Folder submenu: the folders it can go in, a new one, or out of its folder.
public struct MoveToFolderMenu: View {
  @Environment(HostStore.self) private var host
  let project: RemoteProject
  /// Only folders on the project's own machine.
  let folders: [RemoteProjectFolder]
  let newFolder: () -> Void

  public init(project: RemoteProject, folders: [RemoteProjectFolder], newFolder: @escaping () -> Void) {
    self.project = project
    self.folders = folders
    self.newFolder = newFolder
  }

  public var body: some View {
    Menu {
      ForEach(ProjectFolderTree.depthFirst(folders)) { folder in
        Button(ProjectFolderTree.path(of: folder.id, in: folders), systemImage: Icon.folder) { move(to: folder.id) }
          .disabled(folder.id == project.folderId)
      }
      if !folders.isEmpty { Divider() }
      Button("New Folder", systemImage: "folder.badge.plus", action: newFolder)
      if project.folderId != nil {
        Divider()
        Button("Remove from Folder", systemImage: "folder.badge.minus") { move(to: nil) }
      }
    } label: {
      Label("Move to Folder", systemImage: Icon.folder)
    }
  }

  private func move(to folderId: String?) {
    Task { await host.moveProject(repoRoot: project.repoRoot, toFolder: folderId) }
  }
}

/// A folder's Move to Folder submenu: the folders it may go in (never itself, beneath itself or
/// past the depth limit), each by its path, and the top level.
public struct FolderMoveMenu: View {
  @Environment(HostStore.self) private var host
  let folder: RemoteProjectFolder
  /// Only folders on its own machine.
  let folders: [RemoteProjectFolder]

  public init(folder: RemoteProjectFolder, folders: [RemoteProjectFolder]) {
    self.folder = folder
    self.folders = folders
  }

  private var parent: String? { ProjectFolderTree.parent(of: folder.id, in: folders) }

  private var targets: [RemoteProjectFolder] {
    ProjectFolderTree.depthFirst(folders).filter {
      $0.id != parent && ProjectFolderTree.canNest(folders, moving: folder.id, into: $0.id)
    }
  }

  public var body: some View {
    let targets = targets
    if parent != nil || !targets.isEmpty {
      Menu {
        if parent != nil {
          Button("Top Level", systemImage: "arrow.up.to.line") { move(to: nil) }
          if !targets.isEmpty { Divider() }
        }
        ForEach(targets) { target in
          Button(ProjectFolderTree.path(of: target.id, in: folders), systemImage: Icon.folder) { move(to: target.id) }
        }
      } label: {
        Label("Move to Folder", systemImage: Icon.folder)
      }
    }
  }

  private func move(to parent: String?) {
    // Only this machine's folders are listed, so no machine needs naming.
    Task { await host.reorderProjectFolder(id: folder.id, parent: parent, before: nil) }
  }
}

/// A folder's menu: fold it, and with control, add a folder inside, move, restyle, rename or delete it.
public struct ProjectFolderMenu: View {
  let open: Bool
  let canEdit: Bool
  let toggle: () -> Void
  /// Nil when the folder's computer is too old to take a colour and icon.
  let appearance: (() -> Void)?
  let rename: () -> Void
  let delete: () -> Void
  /// Nil at the depth limit, or from a host without nesting.
  let newFolderInside: (() -> Void)?
  /// The folder and its machine's folders, for Move to Folder.
  let moving: (folder: RemoteProjectFolder, folders: [RemoteProjectFolder])?

  public init(
    open: Bool, canEdit: Bool, toggle: @escaping () -> Void, appearance: (() -> Void)?,
    rename: @escaping () -> Void, delete: @escaping () -> Void, newFolderInside: (() -> Void)? = nil,
    moving: (folder: RemoteProjectFolder, folders: [RemoteProjectFolder])? = nil
  ) {
    self.open = open
    self.canEdit = canEdit
    self.toggle = toggle
    self.appearance = appearance
    self.rename = rename
    self.delete = delete
    self.newFolderInside = newFolderInside
    self.moving = moving
  }

  public var body: some View {
    Button(open ? "Collapse" : "Expand", systemImage: open ? Icon.chevronRight : Icon.chevronDown, action: toggle)
    if canEdit {
      Divider()
      if let newFolderInside {
        Button("New Folder Inside", systemImage: "folder.badge.plus", action: newFolderInside)
      }
      if let moving { FolderMoveMenu(folder: moving.folder, folders: moving.folders) }
      if let appearance {
        Button("Color and Icon", systemImage: "paintpalette", action: appearance)
      }
      Button("Rename Folder", systemImage: "pencil", action: rename)
      Button("Delete Folder", systemImage: Icon.trash, role: .destructive, action: delete)
    }
  }
}
