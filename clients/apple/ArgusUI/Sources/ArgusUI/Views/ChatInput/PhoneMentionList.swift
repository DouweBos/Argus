import SwiftUI

/// The phone's `@` menu: matching teammates, then directories and files, or one directory's
/// entries while browsing, led by "Link" for the directory itself.
public struct PhoneMentionList: View {
  @Environment(\.theme) private var theme
  let header: String
  let items: [MentionPicker.Item]
  let pick: (MentionPicker.Item) -> Void

  public init(header: String, items: [MentionPicker.Item], pick: @escaping (MentionPicker.Item) -> Void) {
    self.header = header
    self.items = items
    self.pick = pick
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(header)
        .font(.scaled(size: 10, weight: .bold))
        .foregroundStyle(theme.textMuted)
        .lineLimit(1)
        .truncationMode(.head)
        .padding(.top, 6)
      PhoneMenuScroll {
        VStack(alignment: .leading, spacing: 0) {
          ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
            if let title = MentionPicker.Item.sectionTitle(at: index, in: items) {
              Text(title)
                .font(.scaled(size: 10, weight: .bold))
                .foregroundStyle(theme.textMuted)
                .padding(.top, 6)
            }
            Button {
              pick(item)
            } label: {
              row(item)
            }
            .buttonStyle(.argusPlain)
          }
        }
      }
    }
    .padding(.horizontal, 8)
    .padding(.bottom, 4)
    .background(theme.bgTertiary)
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
  }

  private func row(_ item: MentionPicker.Item) -> some View {
    HStack(spacing: 6) {
      Group {
        if let teammate = item.teammate {
          TeammateAvatar(teammate: teammate.teammate, size: 18)
        } else if item.isLinkAction {
          Image(systemName: Icon.link).font(.scaled(size: 11)).foregroundStyle(theme.textMuted)
        } else {
          FileTypeIcon(path: item.display, isDirectory: item.isDirectory, size: 14)
        }
      }
      .frame(width: item.teammate == nil ? 14 : 18)
      Text(item.isLinkAction ? "Link \(item.display)" : item.display)
        .font(.scaled(size: 14))
        .foregroundStyle(item.isLinkAction ? theme.accent : theme.text)
        .lineLimit(1)
      if let hint = item.hint, !hint.isEmpty {
        Text(hint)
          .font(.scaled(size: 11))
          .foregroundStyle(theme.textMuted)
          .lineLimit(1)
          .truncationMode(.head)
      }
      Spacer(minLength: 0)
      if item.isDirectory, !item.isLinkAction {
        Image(systemName: Icon.chevronRight)
          .font(.scaled(size: 10, weight: .semibold))
          .foregroundStyle(theme.textMuted)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.vertical, 6)
    .contentShape(Rectangle())
  }
}
