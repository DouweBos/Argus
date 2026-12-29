#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// One gallery entry: a view in a known state, fed by fixtures instead of a host.
  /// `id` is a path (`automations/quick-run/filled`); `pnpm gallery <filter>` matches on it.
  struct GalleryStory: Identifiable {
    let id: String
    /// Points. A zero height fits the content (component stories); screens give both.
    var size = CGSize(width: 640, height: 0)
    /// A titled window with a navigation stack, so a screen's title and toolbar render.
    var chrome = false
    /// Wire-format JSON replies, by method or command name.
    var fixtures: [String: String] = [:]
    /// Runs after the stores are attached, before the view appears.
    var setup: @MainActor (GalleryStage) async -> Void = { _ in }
    let content: @MainActor () -> AnyView

    init(
      _ id: String, size: CGSize = CGSize(width: 640, height: 0), chrome: Bool = false,
      fixtures: [String: String] = [:], setup: @escaping @MainActor (GalleryStage) async -> Void = { _ in },
      @ViewBuilder content: @escaping @MainActor () -> some View
    ) {
      self.id = id
      self.size = size
      self.chrome = chrome
      self.fixtures = fixtures
      self.setup = setup
      self.content = { AnyView(content()) }
    }
  }

  /// Fresh stores per story, attached to its fixtures, wired into the same
  /// environment the main window gives its views.
  @MainActor
  final class GalleryStage {
    let model: DesktopModel
    /// The model's own store, so views reading `model.store` (inbox, automations, hosts) see the fixtures too.
    var host: HostStore { model.store }
    let automations: AutomationsStore
    let teammates: TeammatesStore
    let blueprints: BlueprintsStore
    let backend: GalleryBackend

    init(story: GalleryStory, model: DesktopModel) async {
      self.model = model
      backend = GalleryBackend(story.fixtures)
      model.store.reset()
      automations = AutomationsStore(host: model.store)
      teammates = TeammatesStore(host: model.store)
      blueprints = BlueprintsStore(host: model.store)
      host.capabilities = ["monitor", "control", "admin"]
      await host.attach(backend)
      if story.fixtures[RemoteMethod.projectsList.rawValue] != nil { await host.refreshProjects() }
      await story.setup(self)
    }

    func view(_ story: GalleryStory) -> some View {
      Group {
        if story.chrome {
          NavigationStack { story.content() }
        } else {
          story.content()
        }
      }
      .projectIcons(from: host)
      .environment(model)
      .environment(host)
      .environment(automations)
      .environment(teammates)
      .environment(blueprints)
      .environment(model.terminals)
      .environment(model.pullRequests)
      .environment(model.runtime)
      .environment(model.proposals)
      .environment(model.hosts)
      .environment(model.account)
      .macReferenceCards(model)
      .environment(\.ciCardsIgnoreWindow, true)
      .themed()
    }
  }

  enum GalleryStories {
    static var all: [GalleryStory] {
      AutomationStories.all + TeammateStories.all + AssistantStories.all + ComposerStories.all + SessionStories.all + DiffReviewStories.all + DiffStories.all + ReviewGuideStories.all
        + SettingsStories.all + DeviceStories.all + PanelDockStories.all + FileStories.all + HomeStories.all + RuntimeStories.all + GitStories.all + ActionsStories.all + GitDialogStories.all + GitWorkingCopyStories.all + GitCompactStories.all + GitHistoryStories.all + GitBlameStories.all + GitRefsStories.all + GitShellStories.all
        + TranscriptStories.all + CompareStories.all + BlueprintStories.all + PaletteStories.all + CloneStories.all + SkillStories.all + CodeStories.all
        + WidgetStories.all
    }
  }
#endif
