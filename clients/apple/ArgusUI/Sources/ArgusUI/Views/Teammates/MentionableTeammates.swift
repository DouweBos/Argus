import ArgusCore
import SwiftUI

/// Hands the transcript the teammates a person's `@handle` can name, loading them once if nothing has yet.
struct MentionableTeammates: ViewModifier {
  let store: TeammatesStore

  func body(content: Content) -> some View {
    content
      .environment(\.mentionableTeammates, store.mentionTargets)
      .task { if !store.loaded { await store.refresh() } }
  }
}

extension View {
  /// `@handle` pills in what a person typed, for every transcript under this view.
  public func mentionableTeammates(from store: TeammatesStore) -> some View {
    modifier(MentionableTeammates(store: store))
  }
}
