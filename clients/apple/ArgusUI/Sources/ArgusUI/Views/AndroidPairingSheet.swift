import ArgusCore
import SwiftUI

/// Pair and connect an Android phone over Wi-Fi: pick it from the network or
/// type its address, enter the code it shows, then connect.
public struct AndroidPairingSheet: View {
  @Environment(\.dismiss) private var dismiss
  @Environment(\.theme) private var theme
  @Bindable var model: AndroidPairingModel
  /// Polls the network for phones; off in gallery stories.
  let discovers: Bool
  let onConnected: (String) -> Void

  public init(
    model: AndroidPairingModel, discovers: Bool = true, onConnected: @escaping (String) -> Void = { _ in }
  ) {
    self.model = model
    self.discovers = discovers
    self.onConnected = onConnected
  }

  static let steps = [
    "On the phone, open Settings, then Developer options, and turn on Wireless debugging.",
    "Tap Pair device with pairing code.",
    "Pick the phone below, or type the IP address and port it shows, then enter the 6-digit code.",
  ]

  private var primaryLabel: String {
    switch model.step {
    case .pair: model.busy ? "Pairing" : "Pair"
    case .connect: model.busy ? "Connecting" : "Connect"
    case .done: "Done"
    }
  }

  private var primaryEnabled: Bool {
    switch model.step {
    case .pair: model.canPair
    case .connect: model.canConnect
    case .done: true
    }
  }

  private func primary() {
    switch model.step {
    case .pair: Task { await model.pair() }
    case .connect:
      Task {
        await model.connect()
        if let serial = model.connectedSerial { onConnected(serial) }
      }
    case .done: dismiss()
    }
  }

  // MARK: Shared pieces

  @ViewBuilder
  private var phoneList: some View {
    switch model.discoveryAvailable {
    case .some(false):
      MutedText("Phones on this network can't be found automatically here. Type the address the phone shows.")
    case .some(true) where model.phones.isEmpty:
      HStack(spacing: 8) {
        ProgressView().controlSize(.small)
        MutedText("Looking for phones with Wireless debugging on")
      }
    case .some(true):
      VStack(spacing: 0) {
        ForEach(model.phones) { phone in
          phoneRow(phone)
          if phone.id != model.phones.last?.id { Divider() }
        }
      }
    case .none:
      EmptyView()
    }
  }

  private func phoneRow(_ phone: AndroidPairingModel.Phone) -> some View {
    HStack(spacing: 10) {
      Image(systemName: Icon.pairPhone)
        .foregroundStyle(theme.textMuted)
        .frame(width: 20)
      VStack(alignment: .leading, spacing: 2) {
        Text(phone.label).font(.scaled(size: 13, weight: .medium)).foregroundStyle(theme.text)
        Text(phone.pairingAddress.map { "Ready to pair · \($0)" } ?? phone.connectAddress.map { "Paired · \($0)" } ?? "")
          .font(.scaled(size: 11).monospacedDigit())
          .foregroundStyle(theme.textMuted)
          .lineLimit(1)
      }
      Spacer(minLength: 8)
      Btn(
        label: phone.pairingAddress != nil ? "Pair" : "Connect", tone: .secondary, small: true, hugs: true
      ) { choose(phone) }
      .disabled(model.busy)
    }
    .padding(.vertical, 8)
  }

  private func choose(_ phone: AndroidPairingModel.Phone) {
    model.choose(phone)
    if model.step == .connect { primary() }
  }

  private var stepHint: String {
    switch model.step {
    case .pair: "The address and code are under Pair device with pairing code."
    case .connect:
      "Paired. Now enter the IP address and port at the top of the Wireless debugging screen; it's a different port from pairing."
    case .done: "Connected. The phone is in the device list and streams like one on a cable."
    }
  }

  // MARK: Layout

  #if os(macOS)
    public var body: some View {
      VStack(alignment: .leading, spacing: 14) {
        VStack(alignment: .leading, spacing: 4) {
          Text("Pair Android Phone").font(.scaled(.headline))
          MutedText("Mirror and drive a phone over Wi-Fi, no cable needed.")
        }
        if model.step != .done {
          instructions
          phoneList
        }
        form
        if let error = model.error {
          Text(error).font(.scaled(size: 12)).foregroundStyle(theme.error).textSelection(.enabled)
            .fixedSize(horizontal: false, vertical: true)
        }
        footer
      }
      .padding(20)
      .frame(width: 520)
      .fixedSize(horizontal: false, vertical: true)
      .task { if discovers { await model.discover() } }
    }

    private var instructions: some View {
      VStack(alignment: .leading, spacing: 4) {
        ForEach(Array(Self.steps.enumerated()), id: \.offset) { index, step in
          HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text("\(index + 1).").font(.scaled(size: 12).monospacedDigit()).foregroundStyle(theme.textMuted)
            Text(step).font(.scaled(size: 12)).foregroundStyle(theme.text)
              .fixedSize(horizontal: false, vertical: true)
          }
        }
      }
    }

    @ViewBuilder
    private var form: some View {
      VStack(alignment: .leading, spacing: 6) {
        switch model.step {
        case .pair:
          HStack(spacing: 8) {
            ThemedTextField(
              placeholder: "IP address and port", text: $model.pairingAddress, mono: true, input: .code)
            ThemedTextField(
              placeholder: "Pairing code", text: $model.pairingCode, keyboard: .decimalPad, mono: true,
              input: .code, onSubmit: primary
            )
            .frame(width: 130)
          }
        case .connect:
          ThemedTextField(
            placeholder: "IP address and port", text: $model.connectAddress, mono: true, input: .code,
            onSubmit: primary)
        case .done:
          Label(model.connectedSerial ?? "Connected", systemImage: Icon.done)
            .font(.scaled(size: 13, weight: .medium))
            .foregroundStyle(theme.success)
        }
        MutedText(stepHint)
      }
    }

    private var footer: some View {
      HStack(spacing: 8) {
        if model.step == .pair {
          Button("Already Paired") { model.skipToConnect() }
            .buttonStyle(.accentLink)
            .disabled(model.busy)
        }
        if model.busy { ProgressView().controlSize(.small) }
        Spacer()
        if model.step != .done {
          Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
        }
        Button(primaryLabel, action: primary)
          .buttonStyle(.borderedProminent)
          .keyboardShortcut(.defaultAction)
          .disabled(!primaryEnabled)
      }
    }
  #else
    public var body: some View {
      NavigationStack {
        Screen {
          if let error = model.error {
            Banner(text: error, tone: .danger, wraps: true)
          }
          if model.step != .done {
            Field(label: "ON THE PHONE") {
              VStack(alignment: .leading, spacing: 6) {
                ForEach(Array(Self.steps.enumerated()), id: \.offset) { index, step in
                  BodyText("\(index + 1). \(step)")
                }
              }
            }
            if model.discoveryAvailable != nil {
              Field(label: "ON THIS NETWORK") { phoneList }
            }
          }
          form
        }
        .navigationTitle("Pair Android Phone")
        .inlineNavigationTitle()
        .toolbar {
          if model.step != .done {
            ToolbarItem(placement: .cancellationAction) {
              Button("Cancel") { dismiss() }
            }
          }
          ToolbarItem(placement: .confirmationAction) {
            Button(primaryLabel, action: primary).disabled(!primaryEnabled)
          }
        }
        .task { if discovers { await model.discover() } }
      }
    }

    @ViewBuilder
    private var form: some View {
      switch model.step {
      case .pair:
        Field(label: "PAIR", caption: stepHint) {
          ThemedTextField(placeholder: "IP address and port", text: $model.pairingAddress, mono: true, input: .code)
          ThemedTextField(
            placeholder: "6-digit pairing code", text: $model.pairingCode, keyboard: .decimalPad, mono: true,
            input: .code)
        }
        Btn(label: "Already paired? Connect", tone: .ghost, small: true) { model.skipToConnect() }
          .disabled(model.busy)
      case .connect:
        Field(label: "CONNECT", caption: stepHint) {
          ThemedTextField(placeholder: "IP address and port", text: $model.connectAddress, mono: true, input: .code)
        }
      case .done:
        Field(label: "CONNECTED", caption: stepHint) {
          Label(model.connectedSerial ?? "Connected", systemImage: Icon.done)
            .foregroundStyle(theme.success)
        }
      }
    }
  #endif
}
