import ArgusUI
import SwiftUI

/// The device UI inspector: the captured screen on top, the hierarchy and the
/// selected node's metadata below it — the renderer's `InspectionPanel` and
/// the metadata panel it swaps in for the log, stacked for a narrow column
/// and side by side in a wide, short one (the side panel docked at the bottom).
struct InspectionView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var store
  @Environment(DesktopModel.self) private var desktop
  let deviceKey: String?
  /// Where Attach to Chat sends the selection; nil outside a session.
  var sessionId: String?

  @State private var model: InspectionModel
  /// Row or stack; nil until the content is measured, so it isn't built one way and then rebuilt the other.
  @State private var wide: Bool?
  /// The tree-and-metadata pane, then the metadata, in each layout (the keys the splits used before).
  @AppStorage("split.inspection.panes") private var panes = 440.0
  @AppStorage("split.inspection.panes.wide") private var panesWide = 620.0
  @AppStorage("split.inspection.metadata") private var metadata = 240.0
  @AppStorage("split.inspection.metadata.wide") private var metadataWide = 280.0

  /// `model` is the gallery's, with a capture already in it; otherwise the view makes its own.
  /// `@State` keeps the first one a view gets, as it did with a property initializer.
  init(deviceKey: String?, sessionId: String? = nil, model: InspectionModel? = nil) {
    self.deviceKey = deviceKey
    self.sessionId = sessionId
    _model = State(wrappedValue: model ?? InspectionModel())
  }

  /// Wide enough for the screen, the tree and the metadata in a row rather than a stack. A row
  /// stays one down to 1.4 : 1, so a drag hovering at the threshold doesn't rebuild the panes back and forth.
  nonisolated static func isWide(_ size: CGSize, wasWide: Bool = false) -> Bool {
    guard size.height > 0 else { return wasWide }
    return size.width > size.height * (wasWide ? 1.4 : 1.6)
  }

  var body: some View {
    VStack(spacing: 0) {
      header
      Divider()
      if !model.breadcrumbs.isEmpty {
        breadcrumbs
        Divider()
      }
      if let error = model.captureError {
        Label(error, systemImage: Icon.warning)
          .font(.scaled(.caption))
          .foregroundStyle(theme.error)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 10)
          .padding(.vertical, 6)
          .background(theme.errorSoft)
      }
      content.frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .background(theme.bg)
    .task(id: "\(deviceKey ?? "")|\(store.connection == .ready)") {
      model.attach(backend: store.backend, deviceKey: deviceKey)
    }
  }

  @ViewBuilder
  private var content: some View {
    if let snapshot = model.active, let root = model.treeRoot {
      Group {
        if wide == nil {
          Color.clear
        } else {
          let row = wide == true
          // One split per level whose axis follows the shape, so the panes keep their state when it flips;
          // each axis keeps its own sizes.
          ResizableSplit(
            axis: row ? .horizontal : .vertical, pinned: .second, pinnedMin: row ? 360 : 200,
            pinnedMax: row ? 1400 : .greatestFiniteMagnitude, otherMin: row ? 200 : 180,
            size: row ? $panesWide : $panes
          ) {
            InspectionOverlay(model: model, snapshot: snapshot, root: root)
          } second: {
            ResizableSplit(
              axis: row ? .horizontal : .vertical, pinned: .second, pinnedMin: row ? 180 : 100,
              pinnedMax: row ? 600 : .greatestFiniteMagnitude, otherMin: row ? 160 : 100,
              size: row ? $metadataWide : $metadata
            ) {
              InspectionTreeView(model: model, root: root)
            } second: {
              InspectionMetadataView(model: model)
            }
          }
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .onGeometryChange(for: CGSize.self) { $0.size } action: { size in
        let next = Self.isWide(size, wasWide: wide ?? false)
        if next != wide { wide = next }
      }
    } else if let prompt = model.launchPrompt {
      InspectionLauncherView(model: model, prompt: prompt)
    } else if model.capturing {
      ContentUnavailableView {
        ProgressView()
      } description: {
        Text("Reading the live view and layer tree from inside the running app.")
      }
    } else {
      EmptyState(
        icon: "square.3.layers.3d", title: "Inspect a live screen",
        body:
          deviceKey == nil
          ? "Pick an iOS simulator, boot it in Simulate, then come back and press Inspect."
          : "Read the running app's native view tree: real classes, colors, fonts and text."
      ) {
        Button("Inspect", action: inspect).disabled(deviceKey == nil)
      }
    }
  }

  private var header: some View {
    HStack(spacing: 8) {
      Button(action: inspect) {
        Label(inspectLabel, systemImage: model.active == nil ? Icon.search : Icon.refresh)
      }
      .disabled(model.capturing || model.launching || deviceKey == nil)
      if model.snapshots.count > 1 {
        Picker("Snapshot", selection: snapshotBinding) {
          ForEach(Array(model.snapshots.enumerated()), id: \.element.id) { index, snapshot in
            Text("Snapshot \(index + 1) · \(Self.time(snapshot.capture.capturedAt))")
              .tag(snapshot.id)
          }
        }
        .labelsHidden()
        .fixedSize()
      }
      Spacer(minLength: 0)
      if model.active != nil {
        Button(action: attachSelection) { Label("Attach to Chat", systemImage: Icon.elementPick) }
          .disabled(model.selectedNode == nil || sessionId == nil)
          .help(
            sessionId == nil
              ? "Open a session to attach elements to its chat"
              : model.selectedNode == nil
                ? "Click an element on the screen, then attach it to the chat"
                : "Attach the selected element to the chat")
      }
      if let capture = model.active?.capture {
        Text(
          "\(capture.device.platform.uppercased()) · \(Inspection.format(capture.device.width)) × \(Inspection.format(capture.device.height)) · \(capture.nodeCount) nodes"
        )
        .font(.scaled(.caption).monospacedDigit())
        .foregroundStyle(theme.textMuted)
        .lineLimit(1)
      }
    }
    .controlSize(.small)
    .padding(.horizontal, 10)
    .frame(height: 32)
  }

  private var breadcrumbs: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 4) {
        Button {
          model.focus(nil)
        } label: {
          Label("Full tree", systemImage: Icon.close)
        }
        .help("Exit focused view")
        ForEach(model.breadcrumbs) { node in
          Image(systemName: Icon.chevronRight)
            .font(.scaled(size: 8, weight: .semibold))
            .foregroundStyle(theme.textMuted)
          let focused = node.id == model.focusedRootId
          Button {
            if focused { model.select(node.id) } else { model.focus(node.id) }
          } label: {
            Text(node.className).fontWeight(focused ? .semibold : .regular)
          }
          .foregroundStyle(focused ? theme.accent : theme.text)
        }
      }
      .buttonStyle(.argusBorderless)
      .font(.scaled(size: 11, design: .monospaced))
      .padding(.horizontal, 10)
    }
    .frame(height: 26)
  }

  private var inspectLabel: String {
    if model.capturing { return model.active == nil ? "Inspecting" : "Refreshing" }
    return model.active == nil ? "Inspect" : "Refresh"
  }

  private var snapshotBinding: Binding<UUID> {
    Binding(
      get: { model.active?.id ?? UUID() },
      set: { model.selectSnapshot($0) })
  }

  private func attachSelection() {
    guard let sessionId, let element = model.pickedElement() else { return }
    desktop.attachToChat(element, sessionId: sessionId, via: .device)
  }

  private func inspect() {
    Task { await model.capture() }
  }

  /// `HH:mm:ss` from the ISO timestamp, as the renderer shows it.
  private static func time(_ iso: String) -> String {
    let chars = Array(iso)
    return chars.count >= 19 ? String(chars[11..<19]) : iso
  }
}
