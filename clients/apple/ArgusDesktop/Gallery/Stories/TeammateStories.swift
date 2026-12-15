#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// Teammates: the list, the gallery and one teammate's pages — the same ids
  /// and fixtures as the iOS gallery's `TeammateStories`.
  enum TeammateStories {
    private static let screen = CGSize(width: 1100, height: 760)
    private static let settings = CGSize(width: 1100, height: 820)

    static var all: [GalleryStory] {
      [
        GalleryStory(
          "teammates/list", size: CGSize(width: 1180, height: 1480), chrome: true, fixtures: fixtures,
          setup: attach
        ) { TeammatesScreen() },
        GalleryStory(
          "teammates/list/quiet", size: CGSize(width: 1180, height: 1480), chrome: true,
          fixtures: GalleryFixtures.teammates(quiet: true), setup: attach
        ) { TeammatesScreen() },
        GalleryStory(
          "teammates/list/empty", size: CGSize(width: 1000, height: 560), chrome: true,
          fixtures: GalleryFixtures.teammates(empty: true), setup: attach
        ) { TeammatesScreen() },
        GalleryStory(
          "teammates/list/first", size: CGSize(width: 1000, height: 640), chrome: true,
          fixtures: GalleryFixtures.firstTeammate, setup: attach
        ) { TeammatesScreen() },
        GalleryStory(
          "teammates/list/few", size: CGSize(width: 1000, height: 560), chrome: true,
          fixtures: GalleryFixtures.teammates(limit: 3), setup: attach
        ) { TeammatesScreen() },
        GalleryStory(
          "teammates/gallery", size: CGSize(width: 1100, height: 820), chrome: true, fixtures: fixtures,
          setup: attach
        ) { TeammateGalleryScreen() },
        GalleryStory(
          "teammates/chat", size: screen, chrome: true, fixtures: fixtures, setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.ciFixerId, page: .chat(threadId: nil)).environment(viewer) },
        GalleryStory(
          "teammates/chat/thread", size: screen, chrome: true, fixtures: fixtures, setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.ciFixerId, page: .chat(threadId: "th2")).environment(viewer) },
        GalleryStory(
          "teammates/chat/thread/editing", size: screen, chrome: true, fixtures: fixtures,
          setup: { stage in
            await attach(stage)
            await editSlackPost(stage.teammates)
          }
        ) { TeammateScreen(teammateId: GalleryFixtures.ciFixerId, page: .chat(threadId: "th2")).environment(viewer) },
        GalleryStory(
          "teammates/front-desk", size: screen, chrome: true,
          fixtures: fixtures.merging(GalleryFixtures.frontDesk) { _, new in new }, setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.frontDeskId, page: .chat(threadId: nil)).environment(viewer) },
        GalleryStory(
          "teammates/chat/failed", size: screen, chrome: true, fixtures: GalleryFixtures.teammates(failed: true),
          setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.ciFixerId, page: .chat(threadId: nil)).environment(viewer) },
        GalleryStory(
          "teammates/profile", size: settings, chrome: true, fixtures: fixtures, setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.ciFixerId, page: .profile) },
        GalleryStory(
          "teammates/paused", size: settings, chrome: true,
          fixtures: fixtures.merging(GalleryFixtures.pausedTeammate) { _, new in new }, setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.pausedTeammateId, page: .profile) },
        GalleryStory(
          "teammates/soul", size: settings, chrome: true, fixtures: fixtures, setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.ciFixerId, page: .soul) },
        GalleryStory(
          "teammates/projects", size: settings, chrome: true, fixtures: fixtures, setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.reviewerId, page: .projects) },
        GalleryStory(
          "teammates/autonomy", size: CGSize(width: 1100, height: 1100), chrome: true, fixtures: fixtures,
          setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.ciFixerId, page: .autonomy) },
        GalleryStory(
          "teammates/duties", size: settings, chrome: true, fixtures: fixtures,
          setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.ciFixerId, page: .duties) },
        GalleryStory(
          "teammates/memory", size: settings, chrome: true, fixtures: fixtures,
          setup: attach
        ) { TeammateScreen(teammateId: GalleryFixtures.ciFixerId, page: .memory) },
      ]
    }

    private static var fixtures: [String: String] { GalleryFixtures.teammates() }

    /// A tool call's card reads the window's image viewer, as `MainWindow` provides it.
    @MainActor private static let viewer = ImageViewerState()

    /// Opens the edited Slack reply in its inline editor.
    @MainActor
    static func editSlackPost(_ teammates: TeammatesStore) async {
      await teammates.loadThreads(teammateId: GalleryFixtures.ciFixerId)
      guard let message = teammates.slackPostMessages(teammateId: GalleryFixtures.ciFixerId, threadId: "th2").last,
        let post = message.slackPost
      else { return }
      teammates.slackPosts.begin(post, text: message.textBlocks.joined(separator: "\n"))
    }

    @MainActor
    private static func attach(_ stage: GalleryStage) async {
      await stage.model.store.attach(stage.backend)
      await stage.model.store.refreshProjects()
      await stage.teammates.refresh()
      await stage.automations.refresh()
    }
  }
#endif
