#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// Custom widgets: the phones' intro sheet, Settings › Widgets, every template at
  /// each of its sizes, and the Assistant's change card. The same ids and fixtures
  /// as the iOS gallery's `WidgetStories`.
  enum WidgetStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("widgets/intro", size: CGSize(width: 430, height: 820), fixtures: GalleryFixtures.widgets, setup: load) {
          WidgetIntroStory()
        },
        GalleryStory(
          "widgets/screen", size: CGSize(width: 960, height: 1500), fixtures: GalleryFixtures.widgets,
          setup: { stage in
            stage.model.settingsTab = .widgets
            await load(stage)
          }
        ) { SettingsWindow() },
        GalleryStory(
          "widgets/screen/empty", size: CGSize(width: 760, height: 1000), fixtures: GalleryFixtures.noWidgets, setup: load
        ) { WidgetsSettingsTab() },
        GalleryStory(
          "widgets/screen/read-only", size: CGSize(width: 760, height: 900), fixtures: GalleryFixtures.widgets,
          setup: { stage in
            await load(stage)
            stage.host.capabilities = ["monitor"]
          }
        ) { WidgetsSettingsTab() },
        GalleryStory(
          "widgets/change-card", size: CGSize(width: 420, height: 0), fixtures: GalleryFixtures.widgetChanges,
          setup: loadChanges
        ) { ChangeCardStory(id: GalleryFixtures.widgetChangeId) },
        GalleryStory(
          "widgets/change-card/pending", size: CGSize(width: 420, height: 0), fixtures: GalleryFixtures.widgetChanges,
          setup: loadChanges
        ) { ChangeCardStory(id: GalleryFixtures.pendingWidgetChangeId) },
      ] + GalleryFixtures.widgetTemplates.map { template in
        GalleryStory("widgets/sizes/\(template.id)", size: CGSize(width: 900, height: 0)) {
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
        .frame(width: 430, height: 820)
    }
  }

  /// A template at every size it has, as the Home Screen draws them.
  private struct WidgetSizesStory: View {
    @Environment(\.theme) private var theme
    let template: ArgusProtocol.WidgetTemplate

    var body: some View {
      HStack(alignment: .top, spacing: 20) {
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
