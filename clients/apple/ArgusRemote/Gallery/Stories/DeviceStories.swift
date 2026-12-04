#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// The phone's Devices list, the Mac's ids.
  enum DeviceStories {
    static var all: [GalleryStory] {
      [
        GalleryStory(
          "devices/list", fixtures: GalleryFixtures.deviceList, setup: { await $0.host.refreshDevices() }
        ) {
          DevicesView()
        },
        GalleryStory("devices/preview/held") { DeviceHeldStory(restarting: false) },
        GalleryStory("devices/preview/restarting") { DeviceHeldStory(restarting: true) },
        GalleryStory("devices/tools/ios", fixtures: GalleryFixtures.deviceToolsIos) {
          DeviceToolsStory(platform: .ios)
        },
        GalleryStory("devices/tools/android", fixtures: GalleryFixtures.deviceToolsAndroid) {
          DeviceToolsStory(platform: .android)
        },
      ]
    }
  }

  /// The device screen's Tools sheet, loaded from fixtures.
  struct DeviceToolsStory: View {
    @Environment(HostStore.self) private var host
    let platform: RemotePlatform

    var body: some View {
      DeviceToolsSheet(model: DeviceToolsModel(host: host, deviceId: "gallery-device", platform: platform))
    }
  }

  /// DeviceHub holds the simulator: the banner over a stand-in for its still-moving picture.
  struct DeviceHeldStory: View {
    @Environment(\.theme) private var theme
    let restarting: Bool

    var body: some View {
      VStack(spacing: 0) {
        DeviceInputBlockedBanner(canRestart: true, restarting: restarting) {}
          .padding(theme.space)
        theme.mediaBg
      }
      .background(theme.bg)
    }
  }
#endif
