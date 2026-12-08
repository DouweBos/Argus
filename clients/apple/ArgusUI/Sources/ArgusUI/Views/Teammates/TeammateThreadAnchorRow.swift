import ArgusCore
import SwiftUI

extension EnvironmentValues {
  /// Opens a teammate thread's replies from its anchor in the conversation; nil hides the affordance.
  @Entry public var openTeammateThread: ((RemoteMessageThreadAnchor) -> Void)? = nil
}

/// A Slack, Linear or handoff thread in a teammate's conversation: the
/// message that started it, by whoever sent it, and its replies under it.
public struct TeammateThreadAnchorRow: View {
  @Environment(\.theme) private var theme
  @Environment(\.openURL) private var openURL
  @Environment(\.openTeammateThread) private var openThread
  let message: RemoteMessage
  let anchor: RemoteMessageThreadAnchor

  public init(message: RemoteMessage, anchor: RemoteMessageThreadAnchor) {
    self.message = message
    self.anchor = anchor
  }

  public var body: some View {
    HStack(alignment: .top, spacing: 10) {
      Image(systemName: anchor.surface.icon ?? Icon.chat)
        .font(.scaled(size: 13, weight: .medium))
        .foregroundStyle(theme.textSecondary)
        .frame(width: 30, height: 30)
        .background(theme.bgSecondary, in: RoundedRectangle(cornerRadius: theme.radiusSmall))
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 4) {
        header
        Text(verbatim: message.textBlocks.joined(separator: "\n"))
          .font(.scaled(.body))
          .foregroundStyle(theme.text)
          .lineLimit(8)
          .textSelection(.enabled)
          .frame(maxWidth: .infinity, alignment: .leading)
        if let openThread {
          TeammateThreadReplies(anchor: anchor) { openThread(anchor) }
            .padding(.top, 2)
        }
      }
    }
    .padding(.vertical, 8).padding(.horizontal, 10)
    .background {
      RoundedRectangle(cornerRadius: theme.radius)
        .fill(anchor.open ? theme.selection : .clear)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private var header: some View {
    HStack(spacing: 6) {
      author
      if let surface = anchor.surface.label {
        Text(surface).foregroundStyle(theme.textSecondary)
      }
      if let at = message.timestamp {
        Text(Self.time(at)).foregroundStyle(theme.textMuted)
      }
    }
    .font(.scaled(.footnote))
    .lineLimit(1)
  }

  @ViewBuilder private var author: some View {
    let name = Text(message.author ?? "You").fontWeight(.semibold).foregroundStyle(theme.text)
    if let url = MessageAuthorBadge.link(message.authorUrl) {
      Button { openURL(url) } label: { name }
        .buttonStyle(.argusPlain)
        .help(url.absoluteString)
        .accessibilityAddTraits(.isLink)
    } else {
      name
    }
  }

  /// Today's time alone; an older message says its day too.
  static func time(_ millis: Double) -> String {
    let date = Date(timeIntervalSince1970: millis / 1000)
    return Calendar.current.isDateInToday(date)
      ? date.formatted(date: .omitted, time: .shortened)
      : date.formatted(.dateTime.month(.abbreviated).day().hour().minute())
  }
}

/// "3 replies · last reply 2m ago" under an anchor; an unread thread gets the accent dot.
public struct TeammateThreadReplies: View {
  @Environment(\.theme) private var theme
  let anchor: RemoteMessageThreadAnchor
  let action: () -> Void
  @State private var hovering = false

  public init(anchor: RemoteMessageThreadAnchor, action: @escaping () -> Void) {
    self.anchor = anchor
    self.action = action
  }

  public var body: some View {
    Button(action: action) {
      // A minute is the label's finest unit.
      TimelineView(.periodic(from: .now, by: 60)) { context in
        let parts = TeammateTimeline.replyParts(anchor, now: context.date)
        HStack(spacing: 6) {
          if anchor.unread {
            Circle().fill(theme.accent).frame(width: 7, height: 7).accessibilityLabel("Unread")
          }
          Text(parts.count)
            .fontWeight(anchor.unread ? .bold : .semibold)
            .foregroundStyle(theme.accent)
          if let last = parts.last {
            Text(last).foregroundStyle(theme.textSecondary)
          }
          Image(systemName: Icon.chevronRight)
            .font(.scaled(size: 9, weight: .semibold))
            .foregroundStyle(theme.textMuted)
            .opacity(hovering || anchor.open ? 1 : 0)
        }
        .font(.scaled(.footnote))
        .lineLimit(1)
        .padding(.horizontal, 6).padding(.vertical, 3)
        .background {
          RoundedRectangle(cornerRadius: theme.radiusSmall)
            .fill(hovering ? theme.bgHover : .clear)
        }
        .contentShape(.rect)
      }
    }
    .buttonStyle(.argusPlain)
    .padding(.leading, -6)
    .onHover { hovering = $0 }
    .accessibilityLabel(TeammateTimeline.replyLabel(anchor))
    .accessibilityHint("Opens the thread")
  }
}
