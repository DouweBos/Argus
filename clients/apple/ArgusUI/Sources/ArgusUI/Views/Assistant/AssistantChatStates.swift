import ArgusCore
import ArgusKit
import SwiftUI

/// What the assistant is for, until the first message. Every platform's empty chat says this.
public struct AssistantGreeting: View {
  @Environment(\.theme) private var theme

  public init() {}

  public var body: some View {
    VStack(spacing: 10) {
      Image(systemName: Icon.assistant)
        .font(.scaled(size: 28, weight: .regular))
        .foregroundStyle(theme.accent)
      Text("Argus Assistant")
        .font(.scaled(size: 17, weight: .semibold))
        .foregroundStyle(theme.text)
      Text(Self.line)
        .font(.scaled(size: 13))
        .foregroundStyle(theme.textMuted)
        .multilineTextAlignment(.center)
      VStack(alignment: .leading, spacing: 4) {
        ForEach(Self.examples, id: \.self) { example in
          Text(example).font(.scaled(size: 12)).foregroundStyle(theme.textMuted)
        }
      }
      .padding(.top, 6)
    }
    .padding(24)
    .frame(maxWidth: 360)
  }

  public static let line = "Change a setting, ask how something works, or find a screen."
  public static let examples = [
    "“Switch to the light theme”",
    "“Make the editor font 14”",
    "“Where do I turn off finished banners?”",
  ]
}

/// Where the transcript goes while the chat isn't open: a device that may only look,
/// why it failed with Try again, or the spinner while it opens.
public struct AssistantChatPlaceholder: View {
  @Environment(HostStore.self) private var host
  let surface: ArgusProtocol.AssistantSurface

  public init(surface: ArgusProtocol.AssistantSurface) {
    self.surface = surface
  }

  public var body: some View {
    if !host.hasControl {
      AssistantNeedsControl()
    } else if let error = host.assistantOpenError {
      AssistantOpenFailed(message: error) {
        Task { await host.openAssistant(surface: surface) }
      }
    } else {
      ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
}

/// The chat couldn't open: why, and Try again, never an endless spinner.
public struct AssistantOpenFailed: View {
  let message: String
  let onRetry: () -> Void

  public init(message: String, onRetry: @escaping () -> Void) {
    self.message = message
    self.onRetry = onRetry
  }

  public var body: some View {
    VStack {
      Banner(
        text: message, tone: .danger, title: "Couldn't open the assistant",
        actionLabel: "Try again", actionTone: .primary, action: onRetry, wraps: true)
      Spacer(minLength: 0)
    }
    .padding(12)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

/// A device that may only look can't talk to the assistant.
public struct AssistantNeedsControl: View {
  public init() {}

  public var body: some View {
    EmptyState(
      icon: Icon.lock, title: "Needs control",
      body: "This device can watch but not change settings on this computer.")
  }
}
