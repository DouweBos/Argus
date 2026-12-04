import ArgusKit
import Foundation

/// The one-time "Star Argus on GitHub" card, over `star_prompt.get` / `star_prompt.respond`.
/// The host counts turns and keeps the answer, so one client's answer clears every other's card.
extension HostStore {
  public nonisolated static var starPromptClient: ArgusProtocol.StarPromptClient {
    #if os(macOS)
      .mac
    #else
      .ios
    #endif
  }

  public func loadStarPrompt() async {
    guard let backend else { return }
    guard
      let state = try? await backend.request(
        .starPromptGet, ArgusProtocol.MethodsTypes.StarPromptGetParams(), as: ArgusProtocol.StarPromptState.self)
    else { return }
    starPromptDue = state.due
  }

  /// Nil when the host couldn't be reached; the card stays up to try again.
  @discardableResult
  public func respondStarPrompt(_ action: ArgusProtocol.StarPromptAction) async -> ArgusProtocol.StarPromptResponse? {
    guard let backend else { return nil }
    do {
      let response = try await backend.request(
        .starPromptRespond,
        ArgusProtocol.MethodsTypes.StarPromptRespondParams(action: action, client: Self.starPromptClient),
        as: ArgusProtocol.StarPromptResponse.self)
      starPromptDue = response.state.due
      return response
    } catch {
      if !Self.isQuiet(error) { hooks.errorReported(error, "star_prompt") }
      return nil
    }
  }
}
