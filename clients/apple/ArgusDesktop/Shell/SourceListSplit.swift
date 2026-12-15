import ArgusCore
import ArgusUI
import SwiftUI

/// A screen's own settings split, like System Settings: a source list of pages
/// on the left, the selected page on the right. Selection is the caller's route.
struct SourceListSplit<List: View, Detail: View>: View {
  @Environment(\.theme) private var theme
  @ViewBuilder var list: List
  @ViewBuilder var detail: Detail

  var body: some View {
    HStack(spacing: 0) {
      ScrollView {
        VStack(alignment: .leading, spacing: 1) { list }
          .padding(.horizontal, 8)
          .padding(.vertical, 10)
      }
      .frame(width: TextScale.shared(244))
      Rectangle().fill(theme.border).frame(width: 1)
      // One canvas under the transparent toolbar: a tinted column or form behind it reads as a stray bar.
      detail.frame(minWidth: 0, maxWidth: .infinity, maxHeight: .infinity)
        .scrollContentBackground(.hidden)
    }
  }
}

/// A small muted heading over a run of source list rows.
struct SourceListHeader: View {
  @Environment(\.theme) private var theme
  let title: String

  init(_ title: String) { self.title = title }

  var body: some View {
    Text(title)
      .font(.scaled(size: 11, weight: .semibold))
      .foregroundStyle(theme.textMuted)
      .padding(.horizontal, 8)
      .padding(.top, 12)
      .padding(.bottom, 4)
      .accessibilityAddTraits(.isHeader)
  }
}

/// One page in the source list: icon tile, title and what it's set to now.
struct SourceListRow: View {
  @Environment(\.theme) private var theme
  let title: String
  let systemImage: String
  let summary: String?
  let selected: Bool
  var warning = false
  /// A trailing mark: unsaved changes, or what holds up saving.
  var mark: Mark?
  let action: () -> Void
  @State private var hovering = false

  var body: some View {
    Button(action: action) {
      HStack(spacing: 10) {
        Image(systemName: systemImage)
          .font(.scaled(size: 12, weight: .medium))
          .foregroundStyle(selected ? theme.onAccent : theme.textSecondary)
          .frame(width: TextScale.shared(24), height: TextScale.shared(24))
          .background(
            RoundedRectangle(cornerRadius: 6).fill(selected ? theme.accent : theme.surface)
          )
          .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(selected ? .clear : theme.border))
        VStack(alignment: .leading, spacing: 1) {
          Text(title)
            .font(.scaled(size: 13, weight: selected ? .medium : .regular))
            .foregroundStyle(theme.text)
          if let summary, !summary.isEmpty {
            Text(summary)
              .font(.scaled(size: 11))
              .foregroundStyle(warning ? theme.warning : theme.textSecondary)
              .lineLimit(1)
              .truncationMode(.tail)
          }
        }
        Spacer(minLength: 0)
        if mark == .invalid {
          Image(systemName: "exclamationmark.triangle.fill")
            .font(.scaled(size: 11))
            .foregroundStyle(theme.warning)
            .help("Needs attention before it can save")
        } else if mark == .changed {
          Circle().fill(theme.accent).frame(width: 7, height: 7).help("Unsaved changes")
        }
      }
      .padding(.horizontal, 8)
      .padding(.vertical, 6)
      .background {
        if selected || hovering {
          RoundedRectangle(cornerRadius: 7).fill(selected ? theme.selection : theme.bgHover.opacity(0.6))
        }
      }
      .contentShape(.rect(cornerRadius: 7))
    }
    .buttonStyle(.argusPlain)
    .onHover { hovering = $0 }
    .accessibilityAddTraits(selected ? .isSelected : [])
    .help(summary ?? "")
  }
}

extension SourceListRow {
  enum Mark { case changed, invalid }
}

/// One of a few exclusive choices as a full row: icon, title, a line on what it
/// means, a checkmark on the picked one. Reads better than a wide segmented control.
struct ChoiceRow: View {
  @Environment(\.theme) private var theme
  let title: String
  let systemImage: String
  let caption: String
  let selected: Bool
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 12) {
        Image(systemName: systemImage)
          .font(.scaled(size: 14))
          .foregroundStyle(selected ? theme.accent : theme.textSecondary)
          .frame(width: TextScale.shared(22))
        VStack(alignment: .leading, spacing: 2) {
          Text(title).foregroundStyle(theme.text)
          Text(caption)
            .font(.scaled(.caption))
            .foregroundStyle(theme.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
        }
        Spacer(minLength: 8)
        Image(systemName: "checkmark")
          .font(.scaled(size: 12, weight: .semibold))
          .foregroundStyle(theme.accent)
          .opacity(selected ? 1 : 0)
      }
      .padding(.vertical, 2)
      .contentShape(.rect)
    }
    .buttonStyle(.argusPlain)
    .accessibilityAddTraits(selected ? .isSelected : [])
  }
}
