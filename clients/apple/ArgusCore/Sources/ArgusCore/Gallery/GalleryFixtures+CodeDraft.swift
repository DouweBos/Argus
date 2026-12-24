import ArgusKit
import Foundation

extension GalleryFixtures {
  /// An agent of its own, so its saved draft never lands in another composer story.
  public static let codeDraftAgent = "gallery-code-draft"

  /// Prose, inline spans (one unclosed), a plain fenced block and one with a language hint.
  public static let codeDraft = """
    Run `pnpm lint` before you push, and leave the half `open one.
    ```
    triple backtick bounding box
    ```
    ```ts
    const hint = 'bar' | true | 12345 | function()
    // also does multilines
    ```
    Then ping me.
    """

  /// Saves `codeDraft` as `codeDraftAgent`'s draft, which its composer opens with.
  public static func saveCodeDraft() {
    Preferences().set(codeDraft, for: PreferenceKey.draft(agentId: codeDraftAgent))
  }
}
