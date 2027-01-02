import SwiftUI

/// A transcript image's frame before it shows: the spinner, the failed state
/// with Retry, or an agent message's image the computer won't serve
/// (spec/components/transcript-image.md). Sized by its caller.
struct TranscriptImagePlaceholder: View {
  enum Kind {
    case loading
    case failed(retry: () -> Void)
    case unavailable
  }

  @Environment(\.theme) private var theme
  let kind: Kind

  var body: some View {
    RoundedRectangle(cornerRadius: theme.radiusSmall)
      .fill(theme.bgHover)
      .overlay {
        switch kind {
        case .loading: ProgressView().controlSize(.small)
        case .failed(let retry): failure(retry)
        case .unavailable: unavailable
        }
      }
  }

  /// The line and button when there's room, the warning and a retry icon when there isn't.
  private func failure(_ retry: @escaping () -> Void) -> some View {
    ViewThatFits {
      VStack(spacing: 6) {
        line("Couldn't load image")
        Btn(label: "Retry", tone: .secondary, small: true, icon: Icon.refresh, action: retry)
          .fixedSize()
      }
      .padding(8)
      VStack(spacing: 6) {
        warning
        IconBtn(systemName: Icon.refresh, label: "Retry", size: 13, action: retry)
      }
    }
    .accessibilityElement(children: .contain)
    .accessibilityLabel("Couldn't load image")
  }

  /// No Retry: asking again would get the same answer.
  private var unavailable: some View {
    ViewThatFits {
      line("Image not available").padding(8)
      warning
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Image not available")
  }

  private func line(_ text: String) -> some View {
    HStack(spacing: 6) {
      Image(systemName: Icon.warning)
        .foregroundStyle(theme.warning)
      Text(text)
        .foregroundStyle(theme.textSecondary)
    }
    .font(.scaled(.caption))
  }

  private var warning: some View {
    Image(systemName: Icon.warning)
      .font(.scaled(.caption))
      .foregroundStyle(theme.warning)
  }
}
