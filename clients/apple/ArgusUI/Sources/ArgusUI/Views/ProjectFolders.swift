import ArgusCore
import ArgusKit
import SwiftUI

/// What a sidebar folder name alert is for.
public enum ProjectFolderPrompt: Equatable, Sendable {
  /// A new folder on `host`; `moving` is the project whose Move to Folder asked for it.
  case create(host: HostId, moving: String?)
  case rename(RemoteProjectFolder)

  var isRename: Bool {
    if case .rename = self { return true }
    return false
  }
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
      ForEach(folders) { folder in
        Button(folder.name, systemImage: Icon.folder) { move(to: folder.id) }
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

/// New Folder and Rename Folder: a name alert. `create` makes the folder (and moves the
/// project that asked for it), so the Mac can aim it at the project's own machine.
private struct ProjectFolderPromptAlert: ViewModifier {
  @Environment(HostStore.self) private var host
  @Binding var prompt: ProjectFolderPrompt?
  let create: ((_ name: String, _ host: HostId, _ moving: String?) async -> Void)?
  @State private var name = ""

  func body(content: Content) -> some View {
    content
      .alert(prompt?.isRename == true ? "Rename Folder" : "New Folder", isPresented: presented) {
        TextField("Name", text: $name)
        Button(prompt?.isRename == true ? "Rename" : "Create", action: commit)
        Button("Cancel", role: .cancel) { prompt = nil }
      }
      .onChange(of: prompt) {
        if case .rename(let folder) = prompt { name = folder.name } else { name = "" }
      }
  }

  private var presented: Binding<Bool> {
    Binding(get: { prompt != nil }, set: { if !$0 { prompt = nil } })
  }

  private func commit() {
    guard let current = prompt else { return }
    prompt = nil
    let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return }
    switch current {
    case .rename(let folder):
      guard trimmed != folder.name else { return }
      Task { await host.renameProjectFolder(id: folder.id, name: trimmed) }
    case .create(let hostId, let moving):
      Task {
        if let create {
          await create(trimmed, hostId, moving)
        } else {
          await host.createProjectFolder(name: trimmed, moving: moving)
        }
      }
    }
  }
}

extension View {
  /// The folder name alert, for `prompt`. Without `create`, a new folder is made on the
  /// store's own host and the project that asked is moved into it.
  public func projectFolderPrompt(
    _ prompt: Binding<ProjectFolderPrompt?>,
    create: ((_ name: String, _ host: HostId, _ moving: String?) async -> Void)? = nil
  ) -> some View {
    modifier(ProjectFolderPromptAlert(prompt: prompt, create: create))
  }
}

/// A folder's row on the phone and iPad: folded state, name and how many projects it holds.
public struct ProjectFolderRow: View {
  @Environment(\.theme) private var theme
  let folder: RemoteProjectFolder
  let count: Int
  let open: Bool
  /// Off where the list draws its own disclosure chevron.
  let showsChevron: Bool

  public init(folder: RemoteProjectFolder, count: Int, open: Bool, showsChevron: Bool = true) {
    self.folder = folder
    self.count = count
    self.open = open
    self.showsChevron = showsChevron
  }

  public var body: some View {
    HStack(spacing: 8) {
      if showsChevron {
        Image(systemName: open ? Icon.chevronDown : Icon.chevronRight)
          .font(.scaled(.caption).weight(.semibold))
          .foregroundStyle(theme.textMuted)
          .frame(width: 12)
      }
      Image(systemName: ProjectFolderLook.symbol(for: folder, open: open))
        .foregroundStyle(folder.color.map { ProjectAccent.color($0, scheme: theme.scheme) } ?? theme.textMuted)
      Text(folder.name)
        .font(.scaled(.body).weight(.semibold))
        .foregroundStyle(theme.text)
        .lineLimit(1)
        .layoutPriority(1)
      Spacer(minLength: 4)
      Text("\(count)")
        .font(.scaled(.subheadline).monospacedDigit())
        .foregroundStyle(theme.textMuted)
    }
    .accessibilityElement(children: .combine)
    .accessibilityLabel("\(folder.name), \(count) project\(count == 1 ? "" : "s")")
    .accessibilityValue(open ? "Expanded" : "Collapsed")
  }
}

/// A folder's menu: fold it, and with control, restyle, rename or delete it.
public struct ProjectFolderMenu: View {
  let open: Bool
  let canEdit: Bool
  let toggle: () -> Void
  /// Nil when the folder's computer is too old to take a colour and icon.
  let appearance: (() -> Void)?
  let rename: () -> Void
  let delete: () -> Void

  public init(
    open: Bool, canEdit: Bool, toggle: @escaping () -> Void, appearance: (() -> Void)?,
    rename: @escaping () -> Void, delete: @escaping () -> Void
  ) {
    self.open = open
    self.canEdit = canEdit
    self.toggle = toggle
    self.appearance = appearance
    self.rename = rename
    self.delete = delete
  }

  public var body: some View {
    Button(open ? "Collapse" : "Expand", systemImage: open ? Icon.chevronRight : Icon.chevronDown, action: toggle)
    if canEdit {
      Divider()
      if let appearance {
        Button("Color and Icon", systemImage: "paintpalette", action: appearance)
      }
      Button("Rename Folder", systemImage: "pencil", action: rename)
      Button("Delete Folder", systemImage: Icon.trash, role: .destructive, action: delete)
    }
  }
}

extension View {
  /// Asks before deleting a folder; its projects go back to the top level.
  public func deleteProjectFolderDialog(_ folder: Binding<RemoteProjectFolder?>) -> some View {
    modifier(DeleteProjectFolderDialog(folder: folder))
  }
}

private struct DeleteProjectFolderDialog: ViewModifier {
  @Environment(HostStore.self) private var host
  @Binding var folder: RemoteProjectFolder?

  func body(content: Content) -> some View {
    content.confirmationDialog(
      "Delete \(folder?.name ?? "folder")?",
      isPresented: Binding(get: { folder != nil }, set: { if !$0 { folder = nil } }),
      titleVisibility: .visible
    ) {
      Button("Delete", role: .destructive) {
        guard let folder else { return }
        Task { await host.deleteProjectFolder(id: folder.id) }
      }
    } message: {
      Text("Its projects move back to the top level. No project is removed.")
    }
  }
}

/// What the look sheet edits: a folder's colour and icon, or a project's colour.
public enum ProjectLookTarget: Identifiable, Equatable {
  case folder(RemoteProjectFolder)
  case project(RemoteProject)

  public var id: String {
    switch self {
    case .folder(let folder): "folder:\(folder.id)"
    case .project(let project): "project:\(project.repoRoot)"
    }
  }

  var title: String {
    switch self {
    case .folder: "Folder Color and Icon"
    case .project: "Project Color"
    }
  }
}

extension View {
  /// The phone's look editor for `target`, as a sheet that applies picks as they're made.
  public func projectLookSheet(_ target: Binding<ProjectLookTarget?>) -> some View {
    argusSheet(item: target) { target in ProjectLookSheet(target: target) }
  }
}

private struct ProjectLookSheet: View {
  @Environment(\.dismiss) private var dismiss
  @Environment(\.theme) private var theme
  let target: ProjectLookTarget

  var body: some View {
    NavigationStack {
      ScrollView {
        Group {
          switch target {
          case .folder(let folder): ProjectFolderLookEditor(folder: folder)
          case .project(let project): ProjectColorEditor(project: project)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
      }
      .background(theme.bg)
      .navigationTitle(target.title)
      #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
      #endif
      .toolbar {
        ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
      }
    }
    .presentationDetents([.medium])
  }
}
