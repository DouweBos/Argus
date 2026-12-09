#if os(macOS)
  import SwiftUI

  /// A menu's search field; its text lives with the caller, which rebuilds the rows from it.
  public struct ChromeMenuSearch {
    public var placeholder: String
    public var text: Binding<String>

    public init(_ placeholder: String, text: Binding<String>) {
      self.placeholder = placeholder
      self.text = text
    }
  }

  /// One icon-only tab; `help` names it, since the icon alone doesn't.
  public struct ChromeMenuTab: Identifiable {
    public var id: String
    public var icon: ChromeIcon
    public var help: String
    public var selected: Bool
    /// Dimmed and inert, but still explains itself on hover.
    public var disabled: Bool
    public var action: () -> Void

    public init(
      id: String, icon: ChromeIcon, help: String, selected: Bool = false, disabled: Bool = false,
      action: @escaping () -> Void
    ) {
      self.id = id
      self.icon = icon
      self.help = help
      self.selected = selected
      self.disabled = disabled
      self.action = action
    }
  }

  public struct ChromeMenuTabs {
    public var tabs: [ChromeMenuTab]
    /// An action at the far end of the row, e.g. a mode the tabs lead into.
    public var trailing: ChromeMenuTab?

    public init(_ tabs: [ChromeMenuTab], trailing: ChromeMenuTab? = nil) {
      self.tabs = tabs
      self.trailing = trailing
    }
  }

  /// The search field, focused as the menu opens so typing filters straight away.
  struct ChromeMenuSearchRow: View {
    let search: ChromeMenuSearch
    @FocusState private var focused: Bool

    var body: some View {
      ChromeSearchField(search.placeholder, text: search.text)
        .focused($focused)
        .padding(.horizontal, 4)
        .padding(.vertical, 5)
        .frame(minWidth: TextScale.shared(260), alignment: .leading)
        .onAppear { focused = true }
    }
  }

  struct ChromeMenuTabsRow: View {
    let tabs: ChromeMenuTabs

    var body: some View {
      HStack(spacing: 2) {
        ForEach(tabs.tabs) { ChromeMenuTabButton(tab: $0) }
        Spacer(minLength: 8)
        if let trailing = tabs.trailing { ChromeMenuTabButton(tab: trailing) }
      }
      .padding(.horizontal, 2)
      .padding(.vertical, 3)
    }
  }

  struct ChromeMenuTabButton: View {
    @Environment(\.theme) private var theme
    let tab: ChromeMenuTab
    @State private var hovering = false

    var body: some View {
      Button(action: tab.action) {
        icon
          .foregroundStyle(tab.selected || hovering && !tab.disabled ? theme.text : theme.textSecondary)
          .opacity(tab.disabled ? 0.4 : 1)
          .frame(width: TextScale.shared(30), height: TextScale.shared(30))
          .background {
            if tab.selected || hovering && !tab.disabled {
              RoundedRectangle(cornerRadius: 7).fill(tab.selected ? theme.selection : theme.bgHover)
            }
          }
          .contentShape(.rect)
      }
      .buttonStyle(.argusPlain)
      .disabled(tab.disabled)
      .onHover { hovering = $0 }
      .help(tab.help)
      .accessibilityLabel(tab.help)
      .accessibilityAddTraits(tab.selected ? .isSelected : [])
    }

    @ViewBuilder private var icon: some View {
      switch tab.icon {
      case .runner(let mark): RunnerIcon(mark, size: TextScale.shared(17))
      case .symbol(let name): Image(systemName: name).font(.scaled(size: 13))
      default: ChromeIconView(tab.icon)
      }
    }
  }
#endif
