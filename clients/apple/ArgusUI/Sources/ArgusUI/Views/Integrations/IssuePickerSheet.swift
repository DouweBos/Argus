import ArgusCore
import SwiftUI

/// Find issues to start agents on, in Linear or the project's GitHub
/// repository: your open ones, or a search. Several can be picked; each gets
/// its own worktree and agent.
public struct IssuePickerSheet: View {
  @Environment(HostStore.self) private var host
  @Environment(\.theme) private var theme
  @Environment(\.dismiss) private var dismiss
  @Binding var selection: [PickedIssue]
  /// The project GitHub issues come from; nil offers Linear only.
  let repoRoot: String?

  @State private var source: IssueSource?
  @State private var query = ""
  @State private var results: [PickedIssue] = []
  @State private var searching = true
  @State private var error: String?

  /// `source` picks where it opens; nil is the first one available.
  public init(selection: Binding<[PickedIssue]>, repoRoot: String?, source: IssueSource? = nil) {
    _selection = selection
    self.repoRoot = repoRoot
    _source = State(initialValue: source)
  }

  private var sources: [IssueSource] { host.issueSources(repoRoot: repoRoot) }
  private var current: IssueSource { source ?? sources.first ?? .linear }

  public var body: some View {
    NavigationStack {
      VStack(alignment: .leading, spacing: 10) {
        if sources.count > 1 {
          Picker("Source", selection: Binding(get: { current }, set: { source = $0 })) {
            ForEach(sources) { Text($0.label).tag($0) }
          }
          .pickerStyle(.segmented)
          .labelsHidden()
          .padding(.horizontal)
        }
        ThemedTextField(
          placeholder: current == .github ? "Search, #42 or an issue link" : "Search, ENG-123 or an issue link",
          text: $query, input: .code
        )
        .padding(.horizontal)
        content
      }
      .padding(.top, 10)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
      // The Mac's theme.bg is the main window's near-black; a sheet keeps its own material.
      #if os(iOS)
        .background(theme.bg)
      #endif
      .navigationTitle(sources.count > 1 ? "Issues" : "\(current.label) Issues")
      .inlineNavigationTitle()
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("Done") { dismiss() }.foregroundStyle(theme.accent)
        }
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
    #if os(macOS)
      .frame(minWidth: 440, minHeight: 420)
    #endif
    .task { if let repoRoot { await host.loadGithubIssueAvailability(repoRoot: repoRoot) } }
    .task(id: SearchKey(source: current, query: query)) { await search() }
    .onChange(of: current) {
      results = []
      error = nil
    }
  }

  private struct SearchKey: Equatable {
    let source: IssueSource
    let query: String
  }

  @ViewBuilder private var content: some View {
    if let error {
      MutedText(error).padding(.horizontal)
    } else if results.isEmpty {
      if searching {
        Loading(label: "Asking \(current.label)").frame(maxWidth: .infinity)
      } else {
        MutedText(query.isEmpty ? "No open issues assigned to you." : "No issues match.")
          .padding(.horizontal)
      }
    } else {
      List(results) { issue in row(issue) }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
    }
  }

  private func row(_ issue: PickedIssue) -> some View {
    let picked = selection.contains { $0.id == issue.id }
    return Button {
      if picked {
        selection.removeAll { $0.id == issue.id }
      } else {
        selection.append(issue)
      }
    } label: {
      HStack(spacing: 10) {
        VStack(alignment: .leading, spacing: 2) {
          Text(issue.title)
            .font(.scaled(size: 15))
            .foregroundStyle(theme.text)
            .lineLimit(2)
          Text(issue.subtitle)
            .font(.scaled(size: 12, design: .monospaced))
            .foregroundStyle(theme.textMuted)
        }
        Spacer(minLength: 8)
        if picked {
          Image(systemName: Icon.check)
            .font(.scaled(size: 13, weight: .bold))
            .foregroundStyle(theme.accent)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.vertical, 6)
      .contentShape(Rectangle())
    }
    .buttonStyle(.argusPlain)
    #if os(iOS)
      .listRowBackground(theme.bgSecondary)
    #else
      .listRowBackground(Color.clear)
    #endif
  }

  private func search() async {
    // Typing restarts the task; only a pause asks the tracker.
    if !query.isEmpty {
      try? await Task.sleep(for: .milliseconds(250))
      guard !Task.isCancelled else { return }
    }
    searching = true
    defer { searching = false }
    do {
      let found: [PickedIssue]
      if current == .github, let repoRoot {
        found = (try await host.githubIssues(repoRoot: repoRoot, query: query) ?? []).map(PickedIssue.github)
      } else {
        found = try await host.linearIssues(query: query).map(PickedIssue.linear)
      }
      guard !Task.isCancelled else { return }
      results = found
      error = nil
    } catch {
      guard !Task.isCancelled else { return }
      self.error = HostStore.describe(error)
    }
  }
}

/// The issues picked for a start, each removable.
public struct PickedIssueChips: View {
  @Binding var issues: [PickedIssue]

  public init(issues: Binding<[PickedIssue]>) {
    _issues = issues
  }

  public var body: some View {
    FlowRow(spacing: 6, rowSpacing: 6, packed: true) {
      ForEach(issues) { issue in
        Chip(label: "\(issue.identifier) \(issue.title)", icon: Icon.close, tone: .accent) {
          issues.removeAll { $0.id == issue.id }
        }
        .accessibilityLabel("Remove \(issue.identifier)")
      }
    }
  }
}
