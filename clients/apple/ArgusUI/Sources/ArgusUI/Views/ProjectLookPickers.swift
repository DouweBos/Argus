import ArgusCore
import ArgusKit
import SwiftUI

/// The project palette as swatches, with a first one for no pick: "Default" for a folder,
/// "Automatic" (the path's own colour) for a project. Folders and projects share it.
public struct ProjectColorPicker: View {
  @Environment(\.theme) private var theme
  @Binding var selection: ArgusProtocol.ProjectColor?
  /// What no pick shows; nil draws a neutral swatch.
  let automatic: ArgusProtocol.ProjectColor?
  let noneLabel: String

  public init(
    selection: Binding<ArgusProtocol.ProjectColor?>, noneLabel: String,
    automatic: ArgusProtocol.ProjectColor? = nil
  ) {
    self._selection = selection
    self.noneLabel = noneLabel
    self.automatic = automatic
  }

  public var body: some View {
    FlowRow(spacing: 8, rowSpacing: 8, packed: true) {
      swatch(nil)
      ForEach(ProjectAccent.keys, id: \.self) { swatch($0) }
    }
  }

  private func swatch(_ option: ArgusProtocol.ProjectColor?) -> some View {
    Button {
      selection = option
    } label: {
      fill(option)
        .frame(width: 24, height: 24)
        .overlay { LookSelectionRing(selected: option == selection, shape: Circle(), size: 32) }
        .frame(width: 32, height: 32)
    }
    .buttonStyle(.argusPlain)
    .help(option.map(ProjectAccent.label) ?? noneLabel)
    .accessibilityLabel(option.map(ProjectAccent.label) ?? noneLabel)
    .accessibilityAddTraits(option == selection ? .isSelected : [])
  }

  @ViewBuilder private func fill(_ option: ArgusProtocol.ProjectColor?) -> some View {
    if let option {
      Circle().fill(ProjectAccent.color(option, scheme: theme.scheme))
    } else if let automatic {
      Circle()
        .fill(ProjectAccent.color(automatic, scheme: theme.scheme).opacity(0.25))
        .overlay {
          Image(systemName: "sparkles")
            .font(.scaled(size: 11, weight: .semibold))
            .foregroundStyle(ProjectAccent.color(automatic, scheme: theme.scheme))
        }
    } else {
      Circle()
        .strokeBorder(theme.borderStrong, lineWidth: 1)
        .overlay {
          Image(systemName: "minus")
            .font(.scaled(size: 11, weight: .semibold))
            .foregroundStyle(theme.textMuted)
        }
    }
  }
}

/// The folder icons as a grid, the plain folder first, drawn in the folder's colour.
public struct ProjectFolderIconPicker: View {
  @Environment(\.theme) private var theme
  @Binding var selection: ArgusProtocol.ProjectFolderIcon?
  let color: ArgusProtocol.ProjectColor?

  public init(selection: Binding<ArgusProtocol.ProjectFolderIcon?>, color: ArgusProtocol.ProjectColor?) {
    self._selection = selection
    self.color = color
  }

  public var body: some View {
    FlowRow(spacing: 6, rowSpacing: 6, packed: true) {
      cell(nil)
      ForEach(ProjectFolderLook.icons, id: \.self) { cell($0) }
    }
  }

  private func cell(_ option: ArgusProtocol.ProjectFolderIcon?) -> some View {
    let label = option.map(ProjectFolderLook.label) ?? "Default"
    let tint = color.map { ProjectAccent.color($0, scheme: theme.scheme) } ?? theme.textSecondary
    return Button {
      selection = option
    } label: {
      Image(systemName: option.flatMap(ProjectFolderLook.symbol) ?? Icon.folder)
        .font(.scaled(size: 15))
        .foregroundStyle(tint)
        .frame(width: 32, height: 32)
        .background(option == selection ? theme.selection : .clear, in: .rect(cornerRadius: 7))
        .overlay { LookSelectionRing(selected: option == selection, shape: .rect(cornerRadius: 7), size: 32) }
        .contentShape(.rect)
    }
    .buttonStyle(.argusPlain)
    .help(label)
    .accessibilityLabel(label)
    .accessibilityAddTraits(option == selection ? .isSelected : [])
  }
}

/// A folder's colour and icon, applied as they're picked.
public struct ProjectFolderLookEditor: View {
  @Environment(HostStore.self) private var host
  @Environment(\.theme) private var theme
  let folder: RemoteProjectFolder
  @State private var color: ArgusProtocol.ProjectColor?
  @State private var icon: ArgusProtocol.ProjectFolderIcon?

  public init(folder: RemoteProjectFolder) {
    self.folder = folder
    self._color = State(initialValue: folder.color)
    self._icon = State(initialValue: folder.icon)
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      SectionLabel("Color")
      ProjectColorPicker(selection: $color, noneLabel: "Default")
      SectionLabel("Icon").padding(.top, 4)
      ProjectFolderIconPicker(selection: $icon, color: color)
    }
    // A fixed width: a popover proposes none, and the swatches would stack one per row.
    .frame(width: 260, alignment: .leading)
    .onChange(of: color) { apply() }
    .onChange(of: icon) { apply() }
  }

  private func apply() {
    let (id, color, icon) = (folder.id, color, icon)
    Task { await host.setProjectFolderAppearance(id: id, color: color, icon: icon) }
  }
}

/// A project's badge colour, applied as it's picked; Automatic goes back to its path's.
public struct ProjectColorEditor: View {
  @Environment(HostStore.self) private var host
  let project: RemoteProject
  @State private var color: ArgusProtocol.ProjectColor?

  public init(project: RemoteProject) {
    self.project = project
    self._color = State(initialValue: project.color)
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(spacing: 8) {
        ProjectBadge(project.name, key: project.repoRoot, size: 18)
        Text(project.name).font(.scaled(.body).weight(.semibold)).lineLimit(1)
      }
      ProjectColorPicker(
        selection: $color, noneLabel: "Automatic", automatic: ProjectAccent.keys[ProjectAccent.index(for: project.repoRoot)])
    }
    .frame(width: 260, alignment: .leading)
    .onChange(of: color) {
      let (root, color) = (project.repoRoot, color)
      Task { await host.setProjectColor(repoRoot: root, color: color) }
    }
  }
}

/// The ring around a picked swatch or icon, in the text colour so it reads on every fill.
private struct LookSelectionRing<S: InsettableShape>: View {
  @Environment(\.theme) private var theme
  let selected: Bool
  let shape: S
  let size: CGFloat

  var body: some View {
    if selected {
      shape.strokeBorder(theme.text, lineWidth: 2).frame(width: size, height: size)
    }
  }
}
