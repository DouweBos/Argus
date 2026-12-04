#if DEBUG
  import ArgusCore
  import ArgusKit
  import ArgusUI
  import Foundation
  import SwiftUI

  /// Teammates: the list, the template gallery, a conversation and its pages —
  /// the same ids and fixtures as the Mac gallery's `TeammateStories`.
  enum TeammateStories {
    static var all: [GalleryStory] {
      let id = GalleryFixtures.ciFixerId
      return [
        GalleryStory("teammates/list", fixtures: fixtures, setup: refreshList) { TeammatesView() },
        GalleryStory("teammates/list/empty", fixtures: GalleryFixtures.teammates(empty: true), setup: refreshList) {
          TeammatesView()
        },
        GalleryStory("teammates/list/few", fixtures: few, setup: refreshList) { TeammatesView() },
        GalleryStory("teammates/gallery", fixtures: fixtures) { TeammateGalleryView() },
        GalleryStory("teammates/chat", fixtures: chat(), setup: refresh) {
          TeammateView(teammateId: id, threadId: nil)
        },
        GalleryStory("teammates/chat/thread", fixtures: chat(), setup: refresh) {
          TeammateView(teammateId: id, threadId: "th2")
        },
        GalleryStory("teammates/chat/failed", fixtures: chat(failed: true), setup: refresh) {
          TeammateView(teammateId: id, threadId: nil)
        },
        GalleryStory("teammates/chat/monitor", fixtures: fixtures, setup: monitor) {
          TeammateView(teammateId: id, threadId: nil)
        },
        GalleryStory("teammates/settings", fixtures: fixtures, setup: loadProjects) {
          TeammateSettingsView(teammateId: GalleryFixtures.reviewerId)
        },
        GalleryStory(
          "teammates/paused", fixtures: fixtures.merging(GalleryFixtures.pausedTeammate) { _, new in new },
          setup: loadProjects
        ) {
          TeammateSettingsView(teammateId: GalleryFixtures.pausedTeammateId)
        },
        GalleryStory("teammates/settings/monitor", fixtures: fixtures, setup: monitorProjects) {
          TeammateSettingsView(teammateId: id)
        },
        GalleryStory("teammates/profile", fixtures: fixtures) { TeammateSettingsPage(teammateId: id, page: .profile) },
        GalleryStory("teammates/soul", fixtures: fixtures) { TeammateSettingsPage(teammateId: id, page: .soul) },
        GalleryStory("teammates/projects", fixtures: fixtures, setup: loadProjects) {
          TeammateSettingsPage(teammateId: GalleryFixtures.reviewerId, page: .projects)
        },
        GalleryStory(
          "teammates/projects/empty",
          fixtures: fixtures.merging(GalleryFixtures.unscopedTeammate) { _, new in new }, setup: loadProjects
        ) {
          TeammateSettingsPage(teammateId: "maya", page: .projects)
        },
        GalleryStory("teammates/autonomy", fixtures: fixtures) { TeammateSettingsPage(teammateId: id, page: .autonomy) },
        GalleryStory("teammates/duties", fixtures: fixtures, setup: loadRuns) { TeammateDutiesView(teammateId: id) },
        GalleryStory("teammates/memory", fixtures: fixtures) { TeammateMemoryView(teammateId: id) },
      ]
    }

    private static var fixtures: [String: String] { GalleryFixtures.teammates() }

    /// Three teammates, so Background automations shows above the fold.
    private static var few: [String: String] { GalleryFixtures.teammates(limit: 3) }

    /// The conversation opens on the transcript fixture's agent.
    private static func chat(failed: Bool = false) -> [String: String] {
      var merged = GalleryFixtures.teammates(failed: failed).merging(GalleryFixtures.transcript(.dutyReport)) { _, new in new }
      let method = ArgusProtocol.Methods.TeammatesOpenThread.name
      if let data = merged[method]?.data(using: .utf8),
        var opened = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
      {
        opened["agent_id"] = GalleryFixtures.transcriptAgent
        if let json = try? JSONSerialization.data(withJSONObject: opened) {
          merged[method] = String(decoding: json, as: UTF8.self)
        }
      }
      return merged
    }

    @MainActor
    private static func refresh(_ stage: GalleryStage) async {
      await stage.teammates.refresh()
    }

    /// The list ends on Background automations, which counts the standalone ones.
    @MainActor
    private static func refreshList(_ stage: GalleryStage) async {
      await stage.teammates.refresh()
      await stage.automations.refresh()
    }

    /// A device without control gets the conversation list.
    @MainActor
    private static func monitor(_ stage: GalleryStage) async {
      stage.host.capabilities = ["monitor"]
      await stage.teammates.refresh()
    }

    @MainActor
    private static func loadProjects(_ stage: GalleryStage) async {
      await stage.host.refreshProjects()
      await stage.automations.loadSources()
    }

    @MainActor
    private static func monitorProjects(_ stage: GalleryStage) async {
      stage.host.capabilities = ["monitor"]
      await stage.host.refreshProjects()
    }

    @MainActor
    private static func loadRuns(_ stage: GalleryStage) async {
      await stage.automations.refresh()
    }
  }
#endif
