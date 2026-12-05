import ArgusUI
import SwiftUI

/// A live mirrored device: H.264 in, touches and keystrokes back out.
struct DeviceView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(\.dismiss) private var dismiss

  let deviceId: String
  let platform: RemotePlatform
  let name: String
  let isTv: Bool

  @State private var handle = DeviceVideoView.Handle()
  @State private var session = DeviceSession { watch in
    Telemetry.capture(.deviceWatched(durationMs: watch.durationMs, interacted: watch.interacted))
  }
  @State private var streams: RuntimeStreamHub?
  @State private var stageSize = CGSize.zero
  @State private var keyboardFocused = false
  @State private var lastDragPoint: CGPoint?
  @State private var busy = false
  @State private var confirmingEnd = false
  @State private var restarting = false
  @State private var showingTools = false
  /// Android reports no orientation, so the last one asked for.
  @State private var androidOrientation: RemoteDeviceOrientation = .portrait
  @State private var confirmingShutdown = false
  @State private var shuttingDown = false
  @State private var shutdownError: String?

  /// An EAS Simulator session: a billed cloud device that can't rotate.
  private var isEas: Bool { deviceId.hasPrefix("eas:") }

  /// Minimum finger travel, in points, between injected drag samples.
  private static let dragMinTravel: CGFloat = 2

  /// The host's own reading, preferred over the reply we last got: the hinge
  /// and orientation move from Device Hub or an agent as easily as from here.
  private var deviceState: RemoteDeviceState? { host.deviceStates[deviceId] }

  /// Clockwise degrees the stream has to be turned to sit upright. The
  /// framebuffer is panel-native, so a rotated device arrives sideways.
  private var rotation: Double { Double(deviceState?.display?.rotation ?? 0) }

  private var geometry: DeviceGeometry {
    DeviceGeometry(coded: session.codedSize, stage: stageSize, rotation: rotation)
  }

  var body: some View {
    VStack(spacing: 0) {
      if deviceState?.isHeldByDeviceHub == true {
        DeviceInputBlockedBanner(canRestart: host.hasControl, restarting: restarting, onRestart: restart)
          .padding(theme.space)
      }
      if let shutdownError {
        Banner(text: shutdownError, tone: .danger, onDismiss: { self.shutdownError = nil }, wraps: true)
          .padding(theme.space)
      }
      stage
      if !host.hasControl {
        ControlRequiredBanner(action: "tap and type here")
        .padding(theme.space)
      } else if let holder = otherHolder {
        // Input would be refused outright, so say who has it and offer to take
        // it rather than letting taps vanish.
        VStack(alignment: .leading, spacing: 8) {
          Banner(text: "\(holder.label) is controlling this device.", tone: .warning)
          Btn(label: "Take control", tone: .secondary, small: true) {
            Task { await host.claimDevice(deviceId: deviceId, force: true) }
          }
        }
        .padding(theme.space)
      } else if isTv {
        TVRemoteView(press: sendButton, isAndroid: platform == .android)
          .background(theme.bgSecondary)
          .overlay(alignment: .top) { Rectangle().fill(theme.border).frame(height: 1) }
        HardwareKeyCatcher(press: sendButton).frame(width: 0, height: 0)
      } else {
        buttonBar
        keyboardCapture
      }
    }
    .background(theme.bg)
    .navigationTitle(name)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      // EAS sessions end from the button bar; shutting one down is ending it.
      if host.hasControl, !isEas {
        ToolbarItem(placement: .topBarTrailing) { moreMenu }
      }
    }
    .confirmationDialog("Shut down \(name)?", isPresented: $confirmingShutdown, titleVisibility: .visible) {
      Button("Shut Down", role: .destructive, action: shutdown)
      Button("Cancel", role: .cancel) {}
    } message: {
      Text(
        heldByAgent
          ? "An agent is using this device. Shutting it down stops whatever it's running."
          : "Whatever is running on it stops.")
    }
    .confirmationDialog("End this EAS Simulator session?", isPresented: $confirmingEnd, titleVisibility: .visible) {
      Button("End session", role: .destructive, action: endSession)
      Button("Cancel", role: .cancel) {}
    } message: {
      Text("The cloud device goes away and stops billing.")
    }
    .task(id: host.connection) { await subscribe() }
    .onDisappear { session.stop() }
  }

  private var stage: some View {
    GeometryReader { geometry in
      ZStack {
        theme.mediaBg
        video
        if session.status != .streaming {
          Text(placeholder)
            .font(.footnote)
            .foregroundStyle(theme.textMuted)
            .multilineTextAlignment(.center)
            .padding(theme.space)
        }
      }
      .contentShape(Rectangle())
      // A TV is driven by the remote below, not by tapping its picture —
      // a tap there is nothing, not a click of the dpad's centre.
      .gesture(host.hasControl && !isTv ? touchGesture : nil)
      .onAppear { stageSize = geometry.size }
      .onChange(of: geometry.size) { _, size in stageSize = size }
    }
  }

  /// Sized in the stream's own axes and then turned, so a landscape device
  /// fills the width instead of being letterboxed into a portrait box.
  private var video: some View {
    let rendered = geometry.renderedSize
    return DeviceVideoView(handle: handle) { session.markStreaming() }
      .frame(width: rendered.width, height: rendered.height)
      .rotationEffect(.degrees(rotation))
  }

  private var placeholder: String {
    switch session.status {
    case .connecting: "Connecting to device"
    case .error: "Couldn't start the stream. Is the device still booted?"
    case .noVideo: "No video from this device — it's booted but not producing a stream."
    case .streaming: ""
    }
  }

  private var moreMenu: some View {
    Menu {
      Button(role: .destructive) {
        // Fresh word on whether an agent holds it, for the confirmation to say so.
        Task {
          await host.refreshDevices()
          confirmingShutdown = true
        }
      } label: {
        Label(shuttingDown ? "Shutting down" : "Shut Down", systemImage: Icon.stop)
      }
      .disabled(shuttingDown || host.connection != .ready)
    } label: {
      Label("More", systemImage: Icon.ellipsis)
    }
  }

  /// The host's last word on whether an agent holds it, for the confirmation.
  private var heldByAgent: Bool {
    host.devices.first { $0.id == deviceId }?.heldByAgent == true
  }

  private func shutdown() {
    let device =
      host.devices.first { $0.id == deviceId }
      ?? RemoteDevice(id: deviceId, platform: platform, name: name, booted: true, isTv: isTv)
    shuttingDown = true
    shutdownError = nil
    Task {
      defer { shuttingDown = false }
      do {
        // The dialog said whether an agent holds it, so the user confirmed that.
        try await host.shutdownDevice(device, force: heldByAgent)
        session.stop()
        dismiss()
      } catch {
        shutdownError = HostStore.describe(error)
      }
    }
  }

  private func restart() {
    restarting = true
    Task {
      await host.restartDevice(deviceId: deviceId, platform: platform)
      restarting = false
    }
  }

  // MARK: Input

  private var touchGesture: some Gesture {
    DragGesture(minimumDistance: 0)
      .onChanged { value in
        if lastDragPoint == nil {
          lastDragPoint = value.location
          send(value.location, phase: 0)
          return
        }
        // Throttle by distance travelled rather than by a clock: it tracks
        // what the far end actually needs to redraw.
        guard let last = lastDragPoint else { return }
        let travel = hypot(value.location.x - last.x, value.location.y - last.y)
        guard travel >= Self.dragMinTravel else { return }
        lastDragPoint = value.location
        send(value.location, phase: 1)
      }
      .onEnded { value in
        lastDragPoint = nil
        send(value.location, phase: 2)
      }
  }

  private func send(_ point: CGPoint, phase: Int) {
    guard let normalized = geometry.normalize(point) else { return }
    session.markInteracted()
    host.deviceTouch(
      deviceId: deviceId, platform: platform,
      x: normalized.x, y: normalized.y, eventType: phase)
  }

  private func sendButton(_ button: String) {
    session.markInteracted()
    host.deviceButton(deviceId: deviceId, platform: platform, button: button)
  }

  private var buttons: [(id: String, label: String, icon: String)] {
    if platform == .ios {
      return [("ios_home", "Home", Icon.home)]
    }
    return [
      ("back", "Back", Icon.androidBack),
      ("home", "Home", Icon.home),
      ("recents", "Recents", Icon.androidRecents),
    ]
  }

  private var buttonBar: some View {
    HStack(spacing: 4) {
      Spacer()
      ForEach(buttons, id: \.id) { button in
        IconBtn(systemName: button.icon, label: button.label) { sendButton(button.id) }
      }
      IconBtn(systemName: Icon.keyboard, label: "Keyboard") { keyboardFocused = true }
      IconBtn(systemName: Icon.paste, label: "Paste") { pasteClipboard() }
      if isEas {
        // Ending the session ends the device and its billing.
        IconBtn(systemName: Icon.stop, label: "End session") { confirmingEnd = true }
          .disabled(busy)
      } else {
        IconBtn(systemName: Icon.rotate, label: "Rotate") { rotate() }
          .disabled(busy)
        if DeviceToolsModel.available(platform, host.hostFeatures) {
          IconBtn(systemName: "slider.horizontal.3", label: "Tools") { showingTools = true }
        }
      }
      if let fold = deviceState?.fold {
        IconBtn(
          systemName: Icon.fold,
          label: fold.pose == .open ? "Fold device" : "Unfold device"
        ) { toggleFold(fold) }
        .disabled(busy)
      }
      Spacer()
    }
    .padding(.vertical, 8)
    .background(theme.bgSecondary)
    .overlay(alignment: .top) { Rectangle().fill(theme.border).frame(height: 1) }
    .sheet(isPresented: $showingTools) {
      DeviceToolsSheet(model: DeviceToolsModel(host: host, deviceId: deviceId, platform: platform))
    }
  }

  private func endSession() {
    busy = true
    Task {
      defer { busy = false }
      try? await host.stopEasSession(deviceId: deviceId)
    }
  }

  private func rotate() {
    let current = platform == .ios ? deviceState?.orientation ?? .portrait : androidOrientation
    let next = current.next
    busy = true
    Task {
      await host.setDeviceOrientation(
        deviceId: deviceId, platform: platform, orientation: next)
      if platform == .android { androidOrientation = next }
      busy = false
    }
  }

  private func toggleFold(_ fold: RemoteFoldState) {
    busy = true
    Task {
      await host.setDeviceFold(
        deviceId: deviceId, platform: platform,
        pose: fold.pose == .open ? .closed : .open)
      busy = false
    }
  }

  private var keyboardCapture: some View {
    DeviceKeyboardField(
      focused: $keyboardFocused,
      onText: { sendText($0) },
      onKey: { sendKey($0 == .enter ? "Enter" : "Backspace") }
    )
    .frame(width: 1, height: 1)
  }

  private func sendText(_ text: String, via: HostStore.DeviceTextSource = .typing) {
    session.markInteracted()
    host.deviceText(deviceId: deviceId, platform: platform, text: text, via: via)
  }

  private func pasteClipboard() {
    guard let text = UIPasteboard.general.string, !text.isEmpty else { return }
    sendText(text, via: .clipboard)
  }

  private func sendKey(_ character: String) {
    guard let key = KeyMap.nativeKey(platform: platform, character: character) else { return }
    session.markInteracted()
    host.deviceKeyboard(
      deviceId: deviceId, platform: platform, keyCode: key.keyCode,
      modifiers: key.modifiers, isDown: true)
    host.deviceKeyboard(
      deviceId: deviceId, platform: platform, keyCode: key.keyCode,
      modifiers: key.modifiers, isDown: false)
  }

  // MARK: Stream

  private func subscribe() async {
    guard host.connection == .ready else { return }
    let hub = streams ?? RuntimeStreamHub(store: host)
    streams = hub
    await session.run(
      deviceId: deviceId, platform: platform, host: host, claim: host.hasControl,
      attach: { [deviceId, platform] sink in
        await hub.attach(.device(deviceId, platform), sink)
      },
      sink: handle.receive)
  }

  /// The claim, when someone other than this phone holds it.
  private var otherHolder: RemoteDeviceClaim? {
    DeviceSession.otherHolder(host.deviceClaims[deviceId], connectionId: host.connectionId)
  }
}
