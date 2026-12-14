#if DEBUG
  import ArgusUI
  import GroveKit
  import GroveUIKit
  import SwiftUI

  /// The Actions tab from GroveUIKit on Grove's CI fixtures: the newest run, a failed run with its
  /// failing job's log, and a workflow file.
  enum ActionsStories {
    static var all: [GalleryStory] {
      [
        story("git/actions") { _ in },
        story("git/actions/failed") { vm in
          guard let run = vm.runs.first(where: { $0.status == .failure }) else { return }
          await vm.select(run)
          if let job = vm.detail.jobs.first(where: { $0.status == .failure }) { await vm.detail.selectJob(job) }
        },
        GalleryStory(
          "git/actions/workflow-file", size: CGSize(width: 900, height: 560),
          setup: { _ in
            let detail = CIRunDetailViewModel(repository: MockGitRepository())
            await detail.showWorkflowFile(path: ".github/workflows/ci.yml", ref: "main")
            workflowFile = detail.workflowFile
          }
        ) {
          ActionsStoryFrame { if let file = ActionsStories.workflowFile { GitCIWorkflowFileView(file: file) } }
        },
      ]
    }

    @MainActor static var models: [String: CIViewModel] = [:]
    @MainActor static var workflowFile: CIWorkflowFile?

    private static func story(_ id: String, prepare: @escaping @MainActor (CIViewModel) async -> Void) -> GalleryStory {
      GalleryStory(
        id, size: CGSize(width: 1180, height: 720),
        setup: { _ in
          let vm = CIViewModel(repository: MockGitRepository())
          await vm.refresh()
          await prepare(vm)
          models[id] = vm
        }
      ) {
        ActionsStoryFrame { if let vm = ActionsStories.models[id] { GitCIView(viewModel: vm) } }
      }
    }
  }

  private struct ActionsStoryFrame<Content: View>: View {
    @Environment(\.theme) private var theme
    @ViewBuilder let content: () -> Content

    var body: some View {
      content()
        .gitUIStyle(.argus(theme, scale: 1))
        .tint(theme.tint)
        .background(theme.bg)
    }
  }
#endif
