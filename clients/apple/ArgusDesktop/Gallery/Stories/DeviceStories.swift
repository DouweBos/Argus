#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// `/devices`: running, stopped, remote and browser devices; the device preview's Select Element.
  enum DeviceStories {
    static var all: [GalleryStory] {
      [
        GalleryStory(
          "devices/list", size: CGSize(width: 1100, height: 520), chrome: true, fixtures: GalleryFixtures.deviceList
        ) {
          DevicesScreen()
        },
        GalleryStory("devices/pair-android/discovered", size: CGSize(width: 520, height: 520)) {
          AndroidPairingSheet(
            model: AndroidPairingModel(
              step: .pair, phones: GalleryFixtures.androidPairingPhones, discoveryAvailable: true,
              pairingAddress: "192.168.1.23:37099", pairingCode: "482913"),
            discovers: false)
        },
        GalleryStory("devices/pair-android/manual", size: CGSize(width: 520, height: 460)) {
          AndroidPairingSheet(
            model: AndroidPairingModel(
              step: .pair, phones: [], discoveryAvailable: false,
              error: "The phone rejected the pairing code. Check the code, or tap Pair device with pairing code again for a new one.",
              pairingAddress: "192.168.1.23:37099", pairingCode: "482913"),
            discovers: false)
        },
        GalleryStory("devices/pair-android/connect", size: CGSize(width: 520, height: 460)) {
          AndroidPairingSheet(
            model: AndroidPairingModel(
              step: .connect, phones: GalleryFixtures.androidPairingPhones, discoveryAvailable: true,
              connectAddress: "192.168.1.23:"),
            discovers: false)
        },
        GalleryStory("devices/preview/picking", size: CGSize(width: 420, height: 640)) {
          DevicePickStory(picker: .preview(capture: PickFixture.capture, hovered: "save"))
        },
        GalleryStory("devices/preview/reading", size: CGSize(width: 420, height: 640)) {
          DevicePickStory(picker: .preview(capture: nil, hovered: nil))
        },
        GalleryStory("devices/preview/held", size: CGSize(width: 420, height: 640)) {
          DeviceHeldStory(restarting: false)
        },
        GalleryStory("devices/preview/restarting", size: CGSize(width: 420, height: 640)) {
          DeviceHeldStory(restarting: true)
        },
        GalleryStory("devices/tools/ios", size: CGSize(width: 380, height: 1180), fixtures: GalleryFixtures.deviceToolsIos) {
          DeviceToolsStory(platform: .ios)
        },
        GalleryStory(
          "devices/tools/android", size: CGSize(width: 380, height: 1180), fixtures: GalleryFixtures.deviceToolsAndroid
        ) {
          DeviceToolsStory(platform: .android)
        },
      ]
    }
  }

  /// The Tools popover's content, loaded from fixtures.
  struct DeviceToolsStory: View {
    @Environment(HostStore.self) private var store
    @Environment(\.theme) private var theme
    let platform: RemotePlatform

    var body: some View {
      DeviceToolsPanel(model: DeviceToolsModel(host: store, deviceId: "gallery-device", platform: platform))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(theme.bg)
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
        RoundedRectangle(cornerRadius: 24).fill(theme.bgSecondary)
          .aspectRatio(390.0 / 844.0, contentMode: .fit)
          .padding(theme.space)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
      .background(theme.bg)
    }
  }

  /// The panel's device toolbar over a stand-in for the stream, drawn from the capture.
  struct DevicePickStory: View {
    @Environment(\.theme) private var theme
    let picker: DeviceElementPicker

    var body: some View {
      VStack(spacing: 0) {
        RuntimeDeviceActions(platform: .ios, deviceId: "gallery-sim", sessionId: "gallery", picker: picker)
        Divider()
        GeometryReader { proxy in
          let geometry = DeviceGeometry(coded: PickFixture.screen, stage: proxy.size)
          ZStack {
            theme.bg
            screen(geometry.pictureRect)
            DevicePickOverlay(picker: picker, geometry: geometry)
          }
        }
      }
      .background(theme.bg)
    }

    private func screen(_ rect: CGRect) -> some View {
      let scale = rect.width / PickFixture.screen.width
      return ZStack(alignment: .topLeading) {
        theme.bgSecondary
        ForEach(PickFixture.capture.hierarchy.flattened().dropFirst(), id: \.id) { node in
          let r = node.rect
          Group {
            if let text = node.text {
              Text(text).font(.system(size: 15 * scale, weight: node.className == "Button" ? .semibold : .regular))
                .foregroundStyle(node.className == "Button" ? theme.onAccent : theme.text)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: node.className == "Button" ? .center : .leading)
                .background(node.className == "Button" ? theme.accent : .clear, in: .rect(cornerRadius: 10 * scale))
            } else {
              RoundedRectangle(cornerRadius: 10 * scale).fill(theme.bg)
            }
          }
          .frame(width: r.w * scale, height: r.h * scale)
          .offset(x: r.x * scale, y: r.y * scale)
        }
      }
      .frame(width: rect.width, height: rect.height)
      .clipShape(.rect(cornerRadius: 24 * scale))
      .position(x: rect.midX, y: rect.midY)
    }
  }

  /// A sign-in form as `device_element_capture` would read it.
  enum PickFixture {
    static let screen = CGSize(width: 390, height: 844)

    static let capture: Inspection.Capture = {
      func node(_ id: String, _ cls: String, _ x: Double, _ y: Double, _ w: Double, _ h: Double, text: String? = nil)
        -> Inspection.Node
      {
        var n = Inspection.Node(
          id: id, className: cls, frame: .init(x: x, y: y, w: w, h: h), absFrame: .init(x: x, y: y, w: w, h: h),
          depth: 1)
        n.text = text
        return n
      }
      var save = node("save", "Button", 24, 520, 342, 50, text: "Sign In")
      save.accessibilityIdentifier = "btn_sign_in"
      let root = Inspection.Node(
        id: "window", className: "Application", frame: .init(x: 0, y: 0, w: 390, h: 844), depth: 0,
        children: [
          node("title", "StaticText", 24, 110, 342, 40, text: "Welcome back"),
          node("email-box", "TextField", 24, 220, 342, 52),
          node("email", "StaticText", 40, 220, 300, 52, text: "you@example.com"),
          node("password-box", "SecureTextField", 24, 290, 342, 52),
          node("password", "StaticText", 40, 290, 300, 52, text: "••••••••"),
          node("forgot", "StaticText", 24, 360, 342, 30, text: "Forgot password?"),
          save,
        ])
      return Inspection.Capture(
        capturedAt: "", device: .init(deviceId: "gallery-sim", platform: "ios", width: 390, height: 844),
        hierarchy: root, nodeCount: 8, screenshot: nil)
    }()
  }
#endif
