import ArgusKit
import Foundation

extension ArgusProtocol.AssistantClient {
  /// This app, so the host sends the assistant's navigation back here.
  public static var current: Self {
    #if os(macOS)
      .mac
    #else
      .ios
    #endif
  }
}

/// The Argus assistant: one ongoing chat, opened on whichever device asks.
extension HostStore {
  /// The chat's agent, started or woken; nil when the host can't.
  @discardableResult
  public func openAssistant(surface: ArgusProtocol.AssistantSurface) async -> ArgusProtocol.OpenedAssistant? {
    guard let backend else { return nil }
    assistantOpenError = nil
    do {
      let opened = try await backend.request(
        ArgusProtocol.Methods.AssistantOpen.self, .init(client: .current, surface: surface))
      assistant = opened
      await loadAssistantChanges()
      return opened
    } catch {
      // The chat's own banner says why, with Try again; not the app's banner too.
      if !Self.isQuiet(error) {
        assistantOpenError = Self.describe(error)
        hooks.errorReported(error, "assistant")
      }
      return nil
    }
  }

  /// Leaves the chat for a fresh one.
  public func resetAssistant() async {
    guard let backend else { return }
    do {
      assistant = try await backend.request(ArgusProtocol.Methods.AssistantReset.self, .init(client: .current))
      assistantChanges = [:]
    } catch {
      report(error, scope: "assistant")
    }
  }

  public func loadAssistantChanges() async {
    guard let backend,
      let result = try? await backend.request(ArgusProtocol.Methods.AssistantChanges.self, .init())
    else { return }
    assistantChanges = Dictionary(result.changes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
  }

  /// Loads the change list for a card outside the assistant's chat (a project agent's),
  /// once per change id.
  public func ensureAssistantChange(id: String) async {
    guard assistantChanges[id] == nil, !assistantChangesAskedFor.contains(id) else { return }
    assistantChangesAskedFor.insert(id)
    await loadAssistantChanges()
  }

  /// Puts back what one change replaced.
  public func undoAssistantChange(id: String) async {
    guard let backend, !assistantUndoing.contains(id) else { return }
    assistantUndoing.insert(id)
    defer { assistantUndoing.remove(id) }
    do {
      let result = try await backend.request(ArgusProtocol.Methods.AssistantUndo.self, .init(changeId: id))
      assistantChanges[id] = result.change
    } catch {
      report(error, scope: "assistant")
    }
  }

  /// Starts a follow line's catch-up run, once; the stored change then carries the run.
  public func catchUpAssistantChange(id: String) async {
    guard let backend, !assistantUndoing.contains(id) else { return }
    assistantUndoing.insert(id)
    defer { assistantUndoing.remove(id) }
    do {
      let result = try await backend.request(ArgusProtocol.Methods.AssistantCatchUp.self, .init(changeId: id))
      assistantChanges[id] = result.change
    } catch {
      report(error, scope: "assistant")
    }
  }
}
