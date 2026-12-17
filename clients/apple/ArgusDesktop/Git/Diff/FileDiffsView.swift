import ArgusUI
import GroveKit
import GroveUIKit
import SwiftUI

/// A commit's, stash's or comparison's files beside the selected file's diff.
struct FileDiffsView: View {
  let files: [FileDiff]
  var isLoading = false
  /// Context-menu extras per file (history, blame, restore, …).
  var fileMenu: ((FileDiff) -> AnyView)?
  /// Review comments on the shown file, by its path; nil where the diffs can't take them.
  var review: ((String) -> DiffReviewContext)?
  /// Viewed marks; nil where the diff doesn't keep them.
  var viewed: ViewedFiles?
  /// The revisions the files compare; nil where the repository doesn't have them.
  var images: GitDiffImages?
  @State private var selected: String?

  var body: some View {
    ResizableHSplit(key: "git.files", leadingMin: 180, leadingIdeal: 260, leadingMax: 420, trailingMin: 280) {
      VStack(spacing: 0) {
        if let viewed, !files.isEmpty {
          ViewedProgress(viewed: viewed.viewedCount(files.map(\.path)), total: files.count)
          Divider()
        }
        FileDiffList(files: files, selected: $selected, isLoading: isLoading, fileMenu: fileMenu, viewed: viewed)
      }
    } trailing: {
      DiffPane(
        diff: current?.diff, path: current?.path, isLoading: isLoading, review: current.flatMap { review?($0.path) },
        images: images, accessory: viewedAccessory)
    }
  }

  private var viewedAccessory: AnyView? {
    guard let viewed, let path = current?.path else { return nil }
    return AnyView(ViewedCheckbox(viewed: viewed, path: path) { advance(from: path) })
  }

  /// The next file after `path` still to review, wrapping round.
  private func advance(from path: String) {
    guard let viewed, let index = files.firstIndex(where: { $0.path == path }) else { return }
    let rest = files[(index + 1)...] + files[..<index]
    if let next = rest.first(where: { !viewed.isViewed($0.path) }) { selected = next.path }
  }

  private var current: FileDiff? {
    files.first { $0.path == selected }
  }
}

/// Changed files with their counts and status; keeps a selection, the first file by default.
struct FileDiffList: View {
  let files: [FileDiff]
  @Binding var selected: String?
  var isLoading = false
  var fileMenu: ((FileDiff) -> AnyView)?
  var viewed: ViewedFiles?
  @FocusState private var listFocused: Bool

  var body: some View {
    List(files, id: \.path) { file in
      GitChangedFileRow(file: file) {
        FileTypeIcon(path: file.path)
      } accessory: {
        if let viewed { ViewedMark(state: viewed.state(file.path)) }
      }
      .opacity(viewed?.isViewed(file.path) == true ? 0.6 : 1)
      .contentShape(.rect)
      .onTapGesture {
        selected = file.path
        listFocused = true
      }
      .clickable()
      .modifier(NavigatorRowHighlight(selected: selected == file.path))
      .contextMenu { fileMenu?(file) }
    }
    .navigatorList()
    .argusGitUI()
    .focused($listFocused)
    .onKeyPress(keys: [.upArrow, .downArrow]) { press in
      move(by: press.key == .upArrow ? -1 : 1)
      return .handled
    }
    .overlay {
      if isLoading && files.isEmpty { ProgressView().controlSize(.small) }
    }
    .onChange(of: files.map(\.path), initial: true) { _, paths in
      if selected == nil || !paths.contains(selected ?? "") { selected = paths.first }
    }
  }

  private func move(by offset: Int) {
    guard let index = files.firstIndex(where: { $0.path == selected }) else { return selected = files.first?.path }
    selected = files[min(max(index + offset, 0), files.count - 1)].path
  }
}
