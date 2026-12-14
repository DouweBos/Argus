import AppKit
import ArgusUI
import SwiftUI

/// What a message's menu opens: the edit or fork sheet for it.
enum TranscriptMessageAction: Identifiable {
  case edit(RemoteMessage)
  case fork(RemoteMessage)

  var id: String {
    switch self {
    case .edit(let message): "edit:\(message.id)"
    case .fork(let message): "fork:\(message.id)"
    }
  }
}

/// A message's own actions, at the top of its right-click menu: reply where
/// the chat takes one, copy, then edit (your own) and fork while it's live.
@MainActor
enum TranscriptMessageMenu {
  struct Entry {
    let title: String
    let symbol: String
    let perform: @MainActor () -> Void
  }

  static func entries(for message: RemoteMessage, model: TranscriptModel) -> [Entry] {
    // Nothing shown, nothing to act on: a message of tool calls alone.
    guard !message.displayBlocks.isEmpty else { return [] }
    var entries: [Entry] = []
    if let reply = model.reply, HostStore.canReply(to: message) {
      entries.append(Entry(title: "Reply", symbol: Icon.reply) { reply(message) })
    }
    if message.copyText != nil {
      entries.append(Entry(title: "Copy Message", symbol: Icon.copy) { copy(message) })
    }
    if model.actionsEnabled {
      if message.role == .user {
        entries.append(Entry(title: "Edit Message", symbol: Icon.pencil) { model.messageAction = .edit(message) })
      }
      entries.append(Entry(title: "Fork from Here", symbol: Icon.branch) { model.messageAction = .fork(message) })
    }
    return entries
  }

  static func items(_ entries: [Entry]) -> [NSMenuItem] {
    entries.map { entry in
      let item = ActionMenuItem(entry.title) { MainActor.assumeIsolated { entry.perform() } }
      item.image = NSImage(systemSymbolName: entry.symbol, accessibilityDescription: nil)
      return item
    }
  }

  /// The message's own words, blocks a blank line apart, without the linked-projects preamble.
  private static func copy(_ message: RemoteMessage) {
    guard let text = message.copyText else { return NSSound.beep() }
    TranscriptSystem.copy(text)
    let role: MacTelemetryEvent.MessageRole = message.role == .user ? .user : .assistant
    MacTelemetry.capture(.messageAction(action: .copy, role: role, success: true))
  }
}

/// The same actions on a hosted row's parts outside its text (images, the
/// bubble's padding); the text's own menu carries them too.
private struct TranscriptMessageMenuModifier: ViewModifier {
  @Environment(TranscriptModel.self) private var model

  let message: RemoteMessage

  @ViewBuilder
  func body(content: Content) -> some View {
    if message.displayBlocks.isEmpty {
      content
    } else {
      // Built when the menu opens: what it offers changes with the chat, not the row.
      content.contextMenu {
        let entries = TranscriptMessageMenu.entries(for: message, model: model)
        ForEach(Array(entries.enumerated()), id: \.offset) { _, entry in
          Button(entry.title, systemImage: entry.symbol) { entry.perform() }
        }
      }
    }
  }
}

extension View {
  func transcriptMessageMenu(_ message: RemoteMessage) -> some View {
    modifier(TranscriptMessageMenuModifier(message: message))
  }
}
