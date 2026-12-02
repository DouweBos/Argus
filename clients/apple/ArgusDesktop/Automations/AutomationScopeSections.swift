import ArgusCore
import ArgusUI
import SwiftUI

/// Something a run can be scoped to: a project or a signal source.
struct ScopeItem: Identifiable, Hashable {
  let id: String
  let title: String
  var subtitle: String?
  let systemImage: String
  /// Why it may not work, like a source that isn't configured.
  var warning: String?
}

/// The projects in scope, one row each with a remove control, and an Add
/// Projects sheet for the rest — shared by the automation, teammate and Quick Run.
struct ProjectScopeSection<Trailing: View>: View {
  @Environment(HostStore.self) private var host
  @Binding var selection: [String]
  var footer = "Repos the run may read."
  /// Beside a project's remove control, like its autonomy menu.
  @ViewBuilder var trailing: (String) -> Trailing

  var body: some View {
    ScopeListSection(
      title: "Projects", items: items, selection: $selection, footer: footer,
      empty: "No projects yet. Add the ones it may read.", loading: !host.projectsLoaded,
      trailing: trailing)
  }

  private var items: [ScopeItem] {
    host.projects.map {
      ScopeItem(id: $0.repoRoot, title: $0.name, subtitle: HostScopedPath.path($0.repoRoot), systemImage: "folder")
    }
  }
}

extension ProjectScopeSection where Trailing == EmptyView {
  init(selection: Binding<[String]>, footer: String = "Repos the run may read.") {
    self.init(selection: selection, footer: footer) { _ in EmptyView() }
  }
}

/// The signal sources feeding a run its work, in the same pattern as projects.
struct SourceScopeSection: View {
  @Environment(AutomationsStore.self) private var store
  @Binding var selection: [String]

  var body: some View {
    ScopeListSection(
      title: "Signal Sources", items: items, selection: $selection, footer: "What feeds the run its work.",
      empty: store.sources.isEmpty ? "This host reports no signal sources." : "No sources yet. Add what feeds it work.",
      loading: false
    ) { _ in EmptyView() }
  }

  private var items: [ScopeItem] {
    store.sources.map {
      ScopeItem(
        id: $0.id, title: $0.label, subtitle: $0.mode == .native ? "Built in" : "Through an agent",
        systemImage: "dot.radiowaves.left.and.right", warning: $0.available ? nil : "Not configured")
    }
  }
}

/// What's in scope as rows, the rest one sheet away.
struct ScopeListSection<Trailing: View>: View {
  @Environment(\.theme) private var theme
  let title: String
  let items: [ScopeItem]
  @Binding var selection: [String]
  let footer: String
  let empty: String
  let loading: Bool
  @ViewBuilder var trailing: (String) -> Trailing
  @State private var adding = false

  /// Picked ids in list order; one no longer offered stays so it can be removed.
  private var picked: [ScopeItem] {
    let known = items.filter { selection.contains($0.id) }
    let stale = selection.filter { id in !items.contains { $0.id == id } }.map {
      ScopeItem(
        id: $0, title: URL(fileURLWithPath: $0).lastPathComponent, subtitle: HostScopedPath.path($0),
        systemImage: "questionmark.folder", warning: "Not on this host")
    }
    return known + stale
  }

  private var rest: [ScopeItem] { items.filter { !selection.contains($0.id) } }

  var body: some View {
    Section {
      if loading {
        ProgressView().frame(maxWidth: .infinity)
      } else if picked.isEmpty {
        emptyRow
      }
      ForEach(picked) { item in
        HStack(spacing: 10) {
          ScopeItemLabel(item: item)
          Spacer(minLength: 8)
          trailing(item.id)
          Button {
            selection.removeAll { $0 == item.id }
          } label: {
            Image(systemName: "minus.circle.fill").foregroundStyle(theme.textMuted)
          }
          .buttonStyle(.argusBorderless)
          .help("Remove \(item.title)")
          .accessibilityLabel("Remove \(item.title)")
        }
      }
    } header: {
      HStack {
        Text(title)
        Spacer()
        if !picked.isEmpty { Text("\(picked.count) of \(items.count)").monospacedDigit().foregroundStyle(.secondary) }
        if !picked.isEmpty { addButton.controlSize(.small) }
      }
    } footer: {
      Text(footer)
    }
    .argusSheet(isPresented: $adding) {
      ScopePickerSheet(title: "Add \(title)", items: rest) { selection.append(contentsOf: $0) }
    }
  }

  private var addButton: some View {
    Button("Add \(title)", systemImage: "plus") { adding = true }
      .disabled(rest.isEmpty)
  }

  private var emptyRow: some View {
    VStack(spacing: 10) {
      Text(empty).foregroundStyle(.secondary).multilineTextAlignment(.center)
      addButton
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, 14)
  }
}

/// Icon, name, and the path or note under it.
private struct ScopeItemLabel: View {
  @Environment(\.theme) private var theme
  let item: ScopeItem

  var body: some View {
    HStack(spacing: 10) {
      Image(systemName: item.systemImage)
        .foregroundStyle(item.warning == nil ? theme.accent : theme.warning)
        .frame(width: TextScale.shared(20))
      VStack(alignment: .leading, spacing: 1) {
        Text(item.title).foregroundStyle(theme.text)
        if let note = item.warning ?? item.subtitle {
          Text(note)
            .font(.scaled(.caption))
            .foregroundStyle(item.warning == nil ? theme.textSecondary : theme.warning)
            .lineLimit(1)
            .truncationMode(.middle)
        }
      }
    }
    .help(item.subtitle ?? item.title)
  }
}

/// Picks more of a list at once: checkmarks, search past eight, Select All / Clear.
struct ScopePickerSheet: View {
  @Environment(\.dismiss) private var dismiss
  @Environment(\.theme) private var theme
  let title: String
  let items: [ScopeItem]
  let add: ([String]) -> Void

  @State private var picked: Set<String> = []
  @State private var query = ""

  private var shown: [ScopeItem] {
    let trimmed = query.trimmingCharacters(in: .whitespaces)
    guard !trimmed.isEmpty else { return items }
    return items.filter {
      $0.title.localizedCaseInsensitiveContains(trimmed) || ($0.subtitle ?? "").localizedCaseInsensitiveContains(trimmed)
    }
  }

  var body: some View {
    VStack(spacing: 0) {
      VStack(alignment: .leading, spacing: 10) {
        Text(title).font(.scaled(.headline))
        if items.count > 8 { ChromeSearchField("Search", text: $query) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 20)
      .padding(.top, 18)
      .padding(.bottom, 6)
      Form {
        Section {
          if shown.isEmpty { Text("Nothing matches.").foregroundStyle(.secondary) }
          ForEach(shown) { item in
            Button { toggle(item.id) } label: {
              HStack(spacing: 10) {
                ScopeItemLabel(item: item)
                Spacer(minLength: 8)
                Image(systemName: picked.contains(item.id) ? "checkmark.circle.fill" : "circle")
                  .font(.scaled(size: 16))
                  .foregroundStyle(picked.contains(item.id) ? theme.accent : theme.textMuted)
              }
              .contentShape(.rect)
            }
            .buttonStyle(.argusPlain)
            .accessibilityAddTraits(picked.contains(item.id) ? .isSelected : [])
          }
        } header: {
          HStack {
            Text("\(picked.count) selected").monospacedDigit()
            Spacer()
            if shown.count > 1 {
              Button(allShownPicked ? "Clear" : "Select All") { toggleAll() }
                .buttonStyle(.argusBorderless)
                .controlSize(.small)
            }
          }
        }
      }
      .formStyle(.grouped)
      Divider()
      HStack {
        Spacer()
        Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
        Button(picked.isEmpty ? "Add" : "Add \(picked.count)") {
          add(items.map(\.id).filter(picked.contains))
          dismiss()
        }
        .keyboardShortcut(.defaultAction)
        .disabled(picked.isEmpty)
      }
      .padding(16)
    }
    .frame(width: 480, height: 560)
  }

  private var allShownPicked: Bool { shown.allSatisfy { picked.contains($0.id) } }

  private func toggle(_ id: String) {
    if picked.contains(id) { picked.remove(id) } else { picked.insert(id) }
  }

  private func toggleAll() {
    if allShownPicked {
      picked.subtract(shown.map(\.id))
    } else {
      picked.formUnion(shown.map(\.id))
    }
  }
}

/// Every project as a toggle, for screens whose whole job is picking projects.
struct ProjectPickSection: View {
  @Environment(HostStore.self) private var host
  @Binding var selection: [String]
  var footer = "Repos the run may read."

  var body: some View {
    Section {
      if host.projects.isEmpty, host.projectsLoaded { Text("No projects are open.").foregroundStyle(.secondary) }
      ForEach(host.projects) { project in
        Toggle(isOn: membership(project.repoRoot, in: $selection)) {
          Label(project.name, systemImage: "folder")
        }
        .help(HostScopedPath.path(project.repoRoot))
      }
    } header: {
      ScopeHeader(title: "Projects", ids: host.projects.map(\.repoRoot), selection: $selection)
    } footer: {
      Text(footer)
    }
  }
}

/// A monospaced playbook editor with a placeholder while it's empty.
struct PlaybookEditor: View {
  @Binding var text: String
  var placeholder: String?
  var minHeight: CGFloat = 220

  var body: some View {
    TextEditor(text: $text)
      .font(.system(.body, design: .monospaced))
      .scrollContentBackground(.hidden)
      .frame(minHeight: minHeight)
      .overlay(alignment: .topLeading) {
        if let placeholder, text.isEmpty {
          Text(placeholder)
            .font(.system(.body, design: .monospaced))
            .foregroundStyle(.tertiary)
            .padding(.leading, 5)
            .allowsHitTesting(false)
        }
      }
  }
}

/// "n of m" plus a one-click Select All / Clear, so a long list isn't sixteen clicks.
struct ScopeHeader: View {
  let title: String
  let ids: [String]
  @Binding var selection: [String]

  var body: some View {
    let picked = ids.filter(selection.contains).count
    HStack {
      Text(title)
      Spacer()
      if ids.count > 1 {
        Button(picked == ids.count ? "Clear" : "Select All") {
          if picked == ids.count {
            selection.removeAll { ids.contains($0) }
          } else {
            selection.append(contentsOf: ids.filter { !selection.contains($0) })
          }
        }
        .buttonStyle(.argusBorderless)
        .controlSize(.small)
      }
      if !ids.isEmpty { Text("\(picked) of \(ids.count)").monospacedDigit().foregroundStyle(.secondary) }
    }
  }
}

private func membership(_ value: String, in selection: Binding<[String]>) -> Binding<Bool> {
  Binding(
    get: { selection.wrappedValue.contains(value) },
    set: { on in
      selection.wrappedValue.removeAll { $0 == value }
      if on { selection.wrappedValue.append(value) }
    })
}
