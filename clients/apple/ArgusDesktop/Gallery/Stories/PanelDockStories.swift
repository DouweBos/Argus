#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// Side panel tabs at the shapes each dock gives them: wide and short along
  /// the bottom, narrow and tall on the right. Mac-only, as the dock is.
  enum PanelDockStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("panel/bottom/inspect", size: CGSize(width: 1100, height: 300)) { InspectStory() },
        GalleryStory("panel/bottom/device", size: CGSize(width: 1100, height: 320)) {
          DevicePickStory(picker: DeviceElementPicker())
        },
        GalleryStory("panel/right/inspect", size: CGSize(width: 420, height: 800)) { InspectStory() },
        // The window's detail column: the centre with the panel docked each way, its tab strip's dock button showing.
        GalleryStory("panel/right/layout", size: CGSize(width: 1100, height: 640), setup: openPanel) {
          LayoutStory(dock: .right)
        },
        GalleryStory("panel/bottom/layout", size: CGSize(width: 1100, height: 640), setup: openPanel) {
          LayoutStory(dock: .bottom)
        },
        // An empty panel on a chat that published an Artifact: it's one click from the empty state.
        GalleryStory(
          "panel/right/artifacts", size: CGSize(width: 420, height: 640), fixtures: GalleryFixtures.transcript(.artifact),
          setup: openArtifactsPanel
        ) {
          SidePanel(sessionId: GalleryFixtures.transcriptSession)
        },
      ]
    }
  }

  /// The panel off a session, open and empty: its strip and its "Nothing open" buttons.
  @MainActor private func openPanel(_ stage: GalleryStage) async {
    stage.model.panels.setOpen(true, session: nil)
  }

  @MainActor private func openArtifactsPanel(_ stage: GalleryStage) async {
    await TranscriptStories.load(stage.host)
    stage.model.panels.setOpen(true, session: GalleryFixtures.transcriptSession)
  }

  /// The detail column as `MainWindow` lays it out, with a stand-in for the centre.
  private struct LayoutStory: View {
    @Environment(\.theme) private var theme
    let dock: PanelDock
    @State private var width = Double(SidePanelModel.idealWidth)
    @State private var height = Double(SidePanelModel.idealHeight)

    var body: some View {
      DockedPanelSplit(
        dock: dock, width: $width, height: $height, centreMinWidth: MainWindow.contentMinWidth, showsPanel: true
      ) {
        EmptyState(icon: "bubble.left.and.text.bubble.right", title: "Agent", body: "The session's transcript and composer.")
      } panel: {
        SidePanel(sessionId: nil)
      }
      .background(theme.bg)
    }
  }

  /// The inspector on the sign-in form, its button selected.
  private struct InspectStory: View {
    @State private var model: InspectionModel = {
      let model = InspectionModel()
      model.galleryShow(PickFixture.capture, deviceKey: "gallery-sim", selected: "save")
      return model
    }()

    var body: some View {
      InspectionView(deviceKey: "gallery-sim", sessionId: "gallery", model: model)
    }
  }
#endif
