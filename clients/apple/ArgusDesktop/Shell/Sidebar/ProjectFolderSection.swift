import ArgusCore
import ArgusUI
import SwiftUI

/// A sidebar folder: a header that folds it, then its projects indented beneath.
/// Dropping a project of the same machine anywhere on it but a project's header moves it in, last;
/// dragging the header moves the folder, just before the folder whose header it's dropped on.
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
  @Environment(\.projectDrag) private var drag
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
      if (drag ?? .shared).lands(on: spot, in: store.projects), (drag ?? .shared).dragged.map(onThisHost) ?? false {
        SidebarDropHighlight()
      }
    }
    .projectDropTarget(spot, accepts: onThisHost)
  }

  private var spot: ProjectDrag.Spot { .folder(group.folder.id) }

  /// A folder only holds its own machine's projects.
  private func onThisHost(_ root: String) -> Bool {
    model.host(ofFolder: group.folder.id) == model.host(ofProject: root)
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
    .projectFolderDragSource(group.folder)
    .projectFolderDropBefore(group.folder, lineOffset: -5, accepts: onThisHost)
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

/// The top-level projects; a project dropped between them, rather than on a header, goes last here.
/// A folder dropped anywhere on them goes last of the folders, just above them.
struct TopLevelProjects<Content: View>: View {
  @Environment(HostStore.self) private var store
  @Environment(\.projectDrag) private var drag
  @Environment(\.projectFolderHosts) private var folderHosts
  @ViewBuilder let content: Content

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      content
    }
    // Something to drop on even when every project is in a folder.
    .frame(maxWidth: .infinity, minHeight: 12, alignment: .topLeading)
    .overlay(alignment: .bottom) {
      // Halfway into the gap below, as a header's line sits halfway into the gap above.
      if (drag ?? .shared).lands(on: .topLevel, in: store.projects) {
        ProjectInsertionLine().offset(y: 8)
      }
    }
    .overlay(alignment: .top) {
      if (drag ?? .shared).folderLands(on: .topLevel, in: store, machines: folderHosts) {
        ProjectInsertionLine().offset(y: -8)
      }
    }
    .projectDropTarget(.topLevel)
  }
}

/// The outline a folder shows while a project hovers over it.
private struct SidebarDropHighlight: View {
  @Environment(\.theme) private var theme

  var body: some View {
    RoundedRectangle(cornerRadius: 6)
      .fill(theme.accent.opacity(0.08))
      .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(theme.accent.opacity(0.6), lineWidth: 1))
      .padding(-3)
  }
}
