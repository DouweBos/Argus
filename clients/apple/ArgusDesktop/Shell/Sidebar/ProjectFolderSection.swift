import ArgusCore
import ArgusUI
import SwiftUI

/// A sidebar folder: a header that folds it, then its projects indented beneath.
/// Dropping a project of the same machine anywhere on it moves the project in.
struct ProjectFolderSection<Project: View>: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @Environment(\.theme) private var theme
  let group: ProjectFolderGroup
  let showsHost: Bool
  @Binding var collapsed: Bool
  /// A search or filter shows its matches even in a folded folder.
  let forcedOpen: Bool
  @ViewBuilder let project: (RemoteProject) -> Project
  @State private var targeted = false
  @State private var confirmingDelete = false
  @State private var editingLook = false

  private var open: Bool { !collapsed || forcedOpen }

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      header
      if open {
        ForEach(group.projects) { project($0) }
          .padding(.leading, 12)
      }
    }
    .background {
      if targeted { SidebarDropHighlight() }
    }
    .dropDestination(for: String.self) { roots, _ in
      SidebarProjectDrop.move(roots, to: group.folder.id, model: model, store: store)
    } isTargeted: { targeted = $0 }
  }

  private var header: some View {
    SidebarRow(selected: false) {
      collapsed.toggle()
    } content: {
      HStack(spacing: 6) {
        Image(systemName: open ? Icon.chevronDown : Icon.chevronRight)
          .font(.scaled(size: 9, weight: .semibold))
          .foregroundStyle(theme.textMuted)
          .frame(width: TextScale.shared(10))
        Image(systemName: ProjectFolderLook.symbol(for: group.folder, open: open))
          .font(.scaled(size: 12))
          .foregroundStyle(group.folder.color.map { ProjectAccent.color($0, scheme: theme.scheme) } ?? theme.textMuted)
          .frame(width: TextScale.shared(15))
        Text(group.folder.name)
          .font(.scaled(size: 12, weight: .semibold))
          .foregroundStyle(theme.textSecondary)
          .lineLimit(1)
          .layoutPriority(1)
        if showsHost { HostBadge(hostId: model.host(ofFolder: group.folder.id)) }
        Spacer(minLength: 4)
        Text("\(group.projects.count)")
          .font(.scaled(size: 11).monospacedDigit())
          .foregroundStyle(theme.textMuted)
      }
      .frame(minHeight: TextScale.shared(24))
    }
    .accessibilityLabel("\(group.folder.name), \(group.projects.count) projects")
    .accessibilityValue(open ? "Expanded" : "Collapsed")
    .contextMenu {
      Button(collapsed ? "Expand" : "Collapse") { collapsed.toggle() }
      Divider()
      if store.canSetLook(of: group.folder) {
        Button("Color and Icon") { editingLook = true }
      }
      Button("Rename Folder") { model.folderPrompt = .rename(group.folder) }
      Button("Delete Folder", role: .destructive) { confirmingDelete = true }
    }
    .popover(isPresented: $editingLook, arrowEdge: .trailing) {
      ProjectFolderLookEditor(folder: group.folder).padding(14).environment(store)
    }
    .alert("Delete \(group.folder.name)?", isPresented: $confirmingDelete) {
      Button("Delete", role: .destructive) {
        Task { await store.deleteProjectFolder(id: group.folder.id) }
      }
      Button("Cancel", role: .cancel) {}
    } message: {
      Text("Its projects move back to the top level. No project is removed.")
    }
  }
}

/// The top-level projects; dropping a foldered project here takes it out of its folder.
struct TopLevelProjects<Content: View>: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @ViewBuilder let content: Content
  @State private var targeted = false

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      content
    }
    // Something to drop on even when every project is in a folder.
    .frame(maxWidth: .infinity, minHeight: 12, alignment: .topLeading)
    .background {
      if targeted { SidebarDropHighlight() }
    }
    .dropDestination(for: String.self) { roots, _ in
      SidebarProjectDrop.move(roots, to: nil, model: model, store: store)
    } isTargeted: { targeted = $0 }
  }
}

/// The outline a drop target shows while a project hovers over it.
private struct SidebarDropHighlight: View {
  @Environment(\.theme) private var theme

  var body: some View {
    RoundedRectangle(cornerRadius: 6)
      .fill(theme.accent.opacity(0.08))
      .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(theme.accent.opacity(0.6), lineWidth: 1))
      .padding(-3)
  }
}

/// A project header dragged in the sidebar carries its repo root.
enum SidebarProjectDrop {
  /// Moves the dropped projects; only ones on the folder's machine, and only known projects.
  @MainActor
  static func move(_ roots: [String], to folderId: String?, model: DesktopModel, store: HostStore) -> Bool {
    let moves = roots.filter { root in
      guard let project = store.projects.first(where: { $0.repoRoot == root }), project.folderId != folderId
      else { return false }
      return folderId.map { model.host(ofFolder: $0) == model.host(ofProject: root) } ?? true
    }
    guard !moves.isEmpty else { return false }
    Task { for root in moves { await store.moveProject(repoRoot: root, toFolder: folderId) } }
    return true
  }
}
