#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// Custom widgets: the intro sheet, the Widgets screen, every template at each of
  /// its sizes, and the Assistant's change card — the same ids and fixtures as the Mac's.
  enum WidgetStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("widgets/intro", chrome: false, fixtures: GalleryFixtures.widgets, setup: load) {
          WidgetIntroStory()
        },
        GalleryStory("widgets/screen", fixtures: GalleryFixtures.widgets, setup: load) { WidgetsView() },
        GalleryStory("widgets/screen/empty", fixtures: GalleryFixtures.noWidgets, setup: load) { WidgetsView() },
        GalleryStory(
          "widgets/screen/read-only", fixtures: GalleryFixtures.widgets,
          setup: { stage in
            await load(stage)
            stage.host.capabilities = ["monitor"]
          }
        ) { WidgetsView() },
        GalleryStory(
          "widgets/change-card", screen: false, chrome: false, fixtures: GalleryFixtures.widgetChanges,
          setup: loadChanges
        ) { ChangeCardStory(id: GalleryFixtures.widgetChangeId) },
        GalleryStory(
          "widgets/change-card/pending", screen: false, chrome: false, fixtures: GalleryFixtures.widgetChanges,
          setup: loadChanges
        ) { ChangeCardStory(id: GalleryFixtures.pendingWidgetChangeId) },
      ] + GalleryFixtures.widgetTemplates.map { template in
        GalleryStory("widgets/sizes/\(template.id)", screen: false, chrome: false) {
          WidgetSizesStory(template: template)
        }
      }
    }

    @MainActor
    static func load(_ stage: GalleryStage) async {
      await stage.host.loadCustomWidgets()
      await stage.host.loadWidgetTemplates()
    }

    @MainActor
    static func loadChanges(_ stage: GalleryStage) async {
      await load(stage)
      await stage.host.loadAssistantChanges()
    }
  }

  private struct WidgetIntroStory: View {
    @Environment(HostStore.self) private var host

    var body: some View {
      WidgetIntroSheet(templates: host.widgetTemplates) {} dismiss: {}
    }
  }

  /// A template at every size it has, as the Home Screen draws them.
  private struct WidgetSizesStory: View {
    @Environment(\.theme) private var theme
    let template: ArgusProtocol.WidgetTemplate

    var body: some View {
      VStack(alignment: .leading, spacing: 16) {
        ForEach(template.sizes.ordered, id: \.self) { size in
          VStack(alignment: .leading, spacing: 6) {
            CustomWidgetCard(template, size: size)
            Text(size.title).font(.scaled(size: 11)).foregroundStyle(theme.textMuted)
          }
        }
      }
      .padding(20)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(theme.bg)
    }
  }

  private struct ChangeCardStory: View {
    @Environment(\.theme) private var theme
    let id: String

    var body: some View {
      Group {
        if let change = GalleryFixtures.widgetChangeSummary(id) { AssistantChangeCard(change: change) }
      }
      .padding(16)
      .background(theme.bg)
    }
  }
#endif
