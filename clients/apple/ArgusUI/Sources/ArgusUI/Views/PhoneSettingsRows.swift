#if os(iOS)
  import SwiftUI

  /// One of several choices in a settings group: an optional symbol, a title
  /// with a caption under it, and a checkmark on the picked one.
  public struct PhoneChoiceRow: View {
    @Environment(\.theme) private var theme
    @Environment(\.isEnabled) private var isEnabled
    let title: String
    let caption: String?
    let systemImage: String?
    /// A template image in place of `systemImage`, e.g. a runner's mark.
    let image: Image?
    let selected: Bool
    let action: () -> Void

    public init(
      _ title: String, caption: String? = nil, systemImage: String? = nil, image: Image? = nil, selected: Bool,
      action: @escaping () -> Void
    ) {
      self.title = title
      self.caption = caption
      self.systemImage = systemImage
      self.image = image
      self.selected = selected
      self.action = action
    }

    public var body: some View {
      Button(action: action) {
        HStack(alignment: caption == nil ? .center : .top, spacing: 12) {
          if let image {
            image.resizable().scaledToFit()
              .frame(width: TextScale.shared(18), height: TextScale.shared(18))
              .foregroundStyle(selected ? theme.accent : theme.text)
              .frame(width: TextScale.shared(24))
              .padding(.top, caption == nil ? 0 : 1)
          } else if let systemImage {
            Image(systemName: systemImage)
              .font(.scaled(size: 15))
              .foregroundStyle(selected ? theme.accent : theme.textSecondary)
              .frame(width: TextScale.shared(24))
              .padding(.top, caption == nil ? 0 : 1)
          }
          VStack(alignment: .leading, spacing: 2) {
            Text(title)
              .font(.scaled(size: 15))
              .foregroundStyle(isEnabled ? theme.text : theme.textMuted)
            if let caption {
              Text(caption)
                .font(.scaled(size: 12.5))
                .foregroundStyle(theme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
            }
          }
          Spacer(minLength: 8)
          Image(systemName: "checkmark")
            .font(.scaled(size: 14, weight: .semibold))
            .foregroundStyle(theme.accent)
            .opacity(selected ? 1 : 0)
            .frame(maxHeight: .infinity, alignment: .center)
        }
        .padding(SettingsLayout.rowPadding)
        .frame(minHeight: 44)
        .contentShape(.rect)
      }
      .buttonStyle(.settingsRow)
      .settingsRowFlush()
      .accessibilityAddTraits(selected ? .isSelected : [])
    }
  }

  /// A group's last row that adds to it, like Add Projects: an accent plus and title.
  public struct PhoneAddRow: View {
    @Environment(\.theme) private var theme
    let title: String
    let action: () -> Void

    public init(_ title: String, action: @escaping () -> Void) {
      self.title = title
      self.action = action
    }

    public var body: some View {
      Button(action: action) {
        HStack(spacing: 12) {
          Image(systemName: "plus.circle.fill")
            .font(.scaled(size: 17))
            .frame(width: TextScale.shared(24))
          Text(title).font(.scaled(size: 15))
          Spacer(minLength: 0)
        }
        .foregroundStyle(theme.accent)
        .padding(SettingsLayout.rowPadding)
        .frame(minHeight: 44)
        .contentShape(.rect)
      }
      .buttonStyle(.settingsRow)
      .settingsRowFlush()
    }
  }

  /// A whole-row action in a settings group, such as Run Now or Delete.
  public struct PhoneActionRow: View {
    @Environment(\.theme) private var theme
    @Environment(\.isEnabled) private var isEnabled
    let title: String
    let systemImage: String?
    let destructive: Bool
    let action: () -> Void

    public init(_ title: String, systemImage: String? = nil, destructive: Bool = false, action: @escaping () -> Void) {
      self.title = title
      self.systemImage = systemImage
      self.destructive = destructive
      self.action = action
    }

    public var body: some View {
      Button(action: action) {
        HStack(spacing: 12) {
          if let systemImage {
            Image(systemName: systemImage)
              .font(.scaled(size: 15))
              .frame(width: TextScale.shared(24))
          }
          Text(title).font(.scaled(size: 15))
          Spacer(minLength: 0)
        }
        .foregroundStyle(isEnabled ? (destructive ? theme.error : theme.accent) : theme.textMuted)
        .padding(SettingsLayout.rowPadding)
        .frame(minHeight: 44)
        .contentShape(.rect)
      }
      .buttonStyle(.settingsRow)
      .settingsRowFlush()
    }
  }

  /// Something in scope, such as a project: its symbol, name and an optional
  /// hint, then any trailing control and a remove button.
  public struct PhoneScopeRow<Trailing: View>: View {
    @Environment(\.theme) private var theme
    let title: String
    let hint: String?
    let systemImage: String
    let onRemove: (() -> Void)?
    let trailing: Trailing

    public init(
      _ title: String, hint: String? = nil, systemImage: String, onRemove: (() -> Void)?,
      @ViewBuilder trailing: () -> Trailing
    ) {
      self.title = title
      self.hint = hint
      self.systemImage = systemImage
      self.onRemove = onRemove
      self.trailing = trailing()
    }

    public var body: some View {
      HStack(spacing: 12) {
        Image(systemName: systemImage)
          .font(.scaled(size: 15))
          .foregroundStyle(theme.textSecondary)
          .frame(width: TextScale.shared(24))
        VStack(alignment: .leading, spacing: 1) {
          Text(title).font(.scaled(size: 15)).foregroundStyle(theme.text).lineLimit(1)
          if let hint { Text(hint).font(.scaled(size: 12)).foregroundStyle(theme.textMuted).lineLimit(1) }
        }
        .layoutPriority(1)
        Spacer(minLength: 8)
        trailing
        if let onRemove {
          Button(action: onRemove) {
            Image(systemName: "minus.circle.fill")
              .font(.scaled(size: 19))
              .symbolRenderingMode(.palette)
              .foregroundStyle(theme.onAccent, theme.error)
              .frame(width: 32, height: 32)
              .contentShape(.rect)
          }
          .buttonStyle(.argusPlain)
          .accessibilityLabel("Remove \(title)")
        }
      }
      .frame(minHeight: 30)
    }
  }

  extension PhoneScopeRow where Trailing == EmptyView {
    public init(_ title: String, hint: String? = nil, systemImage: String, onRemove: (() -> Void)?) {
      self.init(title, hint: hint, systemImage: systemImage, onRemove: onRemove) { EmptyView() }
    }
  }

  /// A group's only row while it has nothing in it.
  public struct PhoneEmptyRow: View {
    @Environment(\.theme) private var theme
    let title: String
    let message: String

    public init(_ title: String, message: String) {
      self.title = title
      self.message = message
    }

    public var body: some View {
      VStack(spacing: 4) {
        Text(title).font(.scaled(size: 15, weight: .medium)).foregroundStyle(theme.text)
        Text(message)
          .font(.scaled(size: 13))
          .foregroundStyle(theme.textSecondary)
          .multilineTextAlignment(.center)
          .fixedSize(horizontal: false, vertical: true)
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, 14)
    }
  }
#endif
