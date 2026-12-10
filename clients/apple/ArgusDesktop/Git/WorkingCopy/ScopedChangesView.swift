import ArgusCore
import ArgusUI
import GroveKit
import GroveUIKit
import SwiftUI

/// Picks what the session's diff covers: the working copy, the last turn, an earlier turn, the whole branch
/// or its pull request as pushed.
struct DiffScopeMenu: View {
  @Environment(DesktopModel.self) private var model
  let workspace: GitWorkspace

  private var scoped: ScopedDiffModel { workspace.scopedDiff }

  var body: some View {
    Menu {
      Picker("Show", selection: Binding(get: { scoped.scope }, set: { scoped.pick($0) })) {
        Text("Uncommitted Changes").tag(SessionDiffScope.uncommitted)
        Text("Last Turn").tag(SessionDiffScope.lastTurn)
        if !workspace.isProjectRoot {
          Text("Whole Branch").tag(SessionDiffScope.branch)
        }
        if let pullRequest = scoped.pullRequest {
          Text(pullRequestTitle(pullRequest)).tag(SessionDiffScope.pullRequest)
        }
      }
      .pickerStyle(.inline)
      if let stack = scoped.stack {
        Picker("Stack", selection: Binding(get: { scoped.scope }, set: { scoped.pick($0) })) {
          Text("Whole Stack · \(stack.layers.count) layers").tag(SessionDiffScope.stack)
          ForEach(stack.layers) { layer in
            Text(layer.menuTitle).tag(SessionDiffScope.layer(layer.branch))
          }
        }
        .pickerStyle(.inline)
      }
      if scoped.turns.count > 1 {
        Section("Turns") {
          ForEach(scoped.turns.reversed()) { turn in
            Button { scoped.pick(.turn(turn)) } label: {
              Text("Turn \(turn.number) · \(turn.prompt.isEmpty ? "No text" : turn.prompt)")
            }
          }
        }
      }
      Divider()
      Button("Open Timeline") {
        model.navigate(.sessionGit(id: workspace.sessionId, view: .timeline(turn: scoped.turn?.checkpointId)))
      }
    } label: {
      Text(scoped.scope == .pullRequest ? scoped.pullRequest.map(pullRequestTitle) ?? "Pull Request" : scoped.scope.title)
    }
    .menuStyle(.borderlessButton)
    .fixedSize()
    .clickable()
    .help("What the diff covers")
    .accessibilityLabel("Diff Scope")
    .task(id: workspace.generation) { await scoped.loadTurns() }
    .task(id: StackKey(generation: workspace.generation, layers: model.store.session(id: workspace.sessionId)?.stackLayers)) {
      await scoped.loadStack()
    }
    // A merged or closed pull request has nothing left to review as pushed.
    .onChange(of: scoped.pullRequest == nil) { _, gone in
      if gone, scoped.scope == .pullRequest { scoped.pick(.uncommitted) }
    }
  }

  private struct StackKey: Hashable {
    let generation: Int
    let layers: Int?
  }

  /// "Pull Request #123", or "Merge Request !123" on GitLab.
  private func pullRequestTitle(_ pr: RemoteSessionPullRequest) -> String {
    "\(PullRequestLabels.noun(pr.url).capitalized) \(PullRequestLabels.ref(number: pr.number, url: pr.url))"
  }
}

/// The files an agent turn or the whole branch changed, under the scope picker.
struct ScopedChangesList: View {
  @Environment(\.theme) private var theme
  let workspace: GitWorkspace
  /// The timeline's own turn, rather than the Changes tab's scope; it shows no picker or prompt.
  var model: ScopedDiffModel?

  private var scoped: ScopedDiffModel { model ?? workspace.scopedDiff }

  var body: some View {
    VStack(spacing: 0) {
      PanelHeader(title: "Files", detail: scoped.files.isEmpty ? nil : "\(scoped.files.count) changed") {
        if model == nil { DiffScopeMenu(workspace: workspace) }
      }
      if model == nil, scoped.scope == .pullRequest, let range = scoped.range {
        Text(range.moved ? "At \(range.to.prefix(7)) · the agent has changed things since this push" : "At \(range.to.prefix(7)), as pushed")
          .font(.scaled(size: 11))
          .foregroundStyle(theme.textSecondary)
          .lineLimit(1)
          .padding(.horizontal, 12)
          .padding(.vertical, 6)
          .frame(maxWidth: .infinity, alignment: .leading)
      }
      if model == nil, let turn = scoped.turn, !turn.prompt.isEmpty {
        Text(turn.prompt)
          .font(.scaled(size: 11))
          .foregroundStyle(theme.textSecondary)
          .lineLimit(2)
          .padding(.horizontal, 12)
          .padding(.vertical, 6)
          .frame(maxWidth: .infinity, alignment: .leading)
          .help(turn.prompt)
      }
      content
    }
    .task(id: LoadKey(scope: scoped.scope, generation: workspace.generation)) { await scoped.load() }
  }

  @ViewBuilder
  private var content: some View {
    if let error = scoped.errorMessage {
      QuietEmptyState(icon: "exclamationmark.triangle", title: "Couldn't load the changes", message: error)
    } else if scoped.files.isEmpty && !scoped.isLoading {
      QuietEmptyState(icon: "checkmark.seal", title: "No changes", message: emptyMessage)
    } else {
      FileDiffList(
        files: scoped.files, selected: Binding(get: { scoped.selected }, set: { scoped.selected = $0 }),
        isLoading: scoped.isLoading)
    }
  }

  private var emptyMessage: String {
    switch scoped.scope {
    case .branch: "This branch has no changes since its base."
    case .pullRequest: "The pull request has no changes since its base."
    case .stack: "The stack has no changes since it left its trunk."
    case .layer(let branch): "\(branch) has no changes of its own on top of its parent."
    default: "This turn didn't change any files."
    }
  }

  private struct LoadKey: Hashable {
    let scope: SessionDiffScope
    let generation: Int
  }
}

/// The picked file's diff in a turn or branch scope; comments on it join the session's review.
struct ScopedDiffPane: View {
  @Environment(DesktopModel.self) private var model
  let workspace: GitWorkspace
  var scopedModel: ScopedDiffModel?
  @State private var attribution: LineAttribution?

  private var scoped: ScopedDiffModel { scopedModel ?? workspace.scopedDiff }

  var body: some View {
    let current = scoped.files.first { $0.path == scoped.selected }
    // Only the branch scope ends at the tree as it is now; a turn ended somewhere else.
    let marks = scoped.scope == .branch ? current.flatMap { attribution?.lines($0.path) } : nil
    DiffPane(
      diff: current?.diff, path: current?.path, isLoading: scoped.isLoading && current == nil,
      openLine: current.flatMap(openLine),
      review: current.map {
        DiffReviewContext.session(
          workspace.sessionId, path: $0.path, scope: scoped.reviewScope, layer: scoped.scope.layerBranch,
          store: model.store)
      },
      images: scoped.range.map {
        GitDiffImages(repository: workspace.repository, old: .commit($0.from), new: .commit($0.to))
      },
      attribution: marks
    )
    .task(id: scoped.scope == .branch ? scoped.range?.to : nil) {
      guard scoped.scope == .branch, scoped.range != nil else { return }
      attribution = await LineAttributionLoader.load(model.store, sessionId: workspace.sessionId, surface: .diff)
    }
  }

  /// A deleted file has no lines to open.
  private func openLine(_ file: FileDiff) -> (@MainActor @Sendable (Int) -> Void)? {
    guard file.status != .deleted else { return nil }
    let sessionId = workspace.sessionId
    let path = file.path
    return { [model] line in
      model.openCode(session: sessionId, path: path, line: line, source: .diff)
    }
  }
}
