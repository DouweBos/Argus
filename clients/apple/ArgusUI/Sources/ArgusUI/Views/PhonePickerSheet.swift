#if os(iOS)
  import SwiftUI

  /// Things to add to a scope, such as projects not yet in it: tap to check,
  /// Select All / Clear, search once the list is long, and Add for the checked ones.
  public struct PhonePickerSheet: View {
    public struct Item: Identifiable, Hashable {
      public var id: String
      public var label: String
      public var hint: String?
      public var systemImage: String

      public init(id: String, label: String, hint: String? = nil, systemImage: String) {
        self.id = id
        self.label = label
        self.hint = hint
        self.systemImage = systemImage
      }
    }

    /// More than this many and the sheet offers a search field.
    public static let searchThreshold = 8

    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    let title: String
    let items: [Item]
    let emptyTitle: String
    let emptyMessage: String
    let onAdd: ([String]) -> Void

    @State private var picked: [String] = []
    @State private var query = ""

    public init(
      title: String, items: [Item], emptyTitle: String, emptyMessage: String, onAdd: @escaping ([String]) -> Void
    ) {
      self.title = title
      self.items = items
      self.emptyTitle = emptyTitle
      self.emptyMessage = emptyMessage
      self.onAdd = onAdd
    }

    private var shown: [Item] {
      let needle = query.trimmingCharacters(in: .whitespaces)
      guard !needle.isEmpty else { return items }
      return items.filter { $0.label.localizedCaseInsensitiveContains(needle) }
    }

    public var body: some View {
      NavigationStack {
        list
          .navigationTitle(title)
          .navigationBarTitleDisplayMode(.inline)
          .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) {
              Button(picked.isEmpty ? "Add" : "Add \(picked.count)") {
                onAdd(items.map(\.id).filter(picked.contains))
                dismiss()
              }
              .disabled(picked.isEmpty)
            }
          }
      }
      .presentationDetents([.medium, .large])
    }

    @ViewBuilder
    private var list: some View {
      if items.isEmpty {
        EmptyState(icon: "checkmark.circle", title: emptyTitle, body: emptyMessage)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .background(theme.bg.ignoresSafeArea())
      } else if items.count > Self.searchThreshold {
        rows.searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always))
      } else {
        rows
      }
    }

    private var rows: some View {
      List {
        Section {
          ForEach(shown) { row($0) }
        } header: {
          header
        }
      }
      .scrollContentBackground(.hidden)
      .background(theme.bg.ignoresSafeArea())
    }

    private var header: some View {
      let ids = shown.map(\.id)
      let everything = !ids.isEmpty && ids.allSatisfy(picked.contains)
      return HStack(spacing: 8) {
        Text("\(picked.count) of \(items.count) selected").monospacedDigit()
        Spacer(minLength: 6)
        if ids.count > 1 {
          Button(everything ? "Clear" : "Select All") {
            if everything {
              picked.removeAll { ids.contains($0) }
            } else {
              picked.append(contentsOf: ids.filter { !picked.contains($0) })
            }
          }
          .font(.scaled(.footnote).weight(.medium))
          .buttonStyle(.argusBorderless)
        }
      }
      .textCase(nil)
    }

    private func row(_ item: Item) -> some View {
      let on = picked.contains(item.id)
      return Button {
        if on { picked.removeAll { $0 == item.id } } else { picked.append(item.id) }
      } label: {
        HStack(spacing: 12) {
          Image(systemName: item.systemImage)
            .font(.scaled(size: 15))
            .foregroundStyle(theme.textSecondary)
            .frame(width: TextScale.shared(24))
          VStack(alignment: .leading, spacing: 1) {
            Text(item.label).foregroundStyle(theme.text).lineLimit(1)
            if let hint = item.hint {
              Text(hint).font(.scaled(.caption)).foregroundStyle(theme.textMuted).lineLimit(1)
            }
          }
          Spacer(minLength: 6)
          Image(systemName: on ? "checkmark.circle.fill" : "circle")
            .font(.scaled(size: 20))
            .foregroundStyle(on ? theme.accent : theme.textMuted)
        }
        .contentShape(.rect)
      }
      .buttonStyle(.argusPlain)
      .listRowBackground(theme.surface)
      .accessibilityAddTraits(on ? .isSelected : [])
    }
  }

  /// What's in a scope, one row each with a remove button, then Add which
  /// opens a `PhonePickerSheet` of the rest. `trailing` adds a control per row.
  public struct PhoneScopeGroup<Trailing: View>: View {
    let title: String?
    let footer: String?
    /// Plural, for "Add Projects" and the sheet's title.
    let noun: String
    let items: [PhonePickerSheet.Item]
    @Binding var selection: [String]
    let editable: Bool
    let emptyMessage: String
    let trailing: (PhonePickerSheet.Item) -> Trailing

    @State private var adding = false

    /// `items` is everything that could be in scope, including what is.
    public init(
      _ title: String? = nil, footer: String? = nil, noun: String, items: [PhonePickerSheet.Item],
      selection: Binding<[String]>, editable: Bool, emptyMessage: String,
      @ViewBuilder trailing: @escaping (PhonePickerSheet.Item) -> Trailing
    ) {
      self.title = title
      self.footer = footer
      self.noun = noun
      self.items = items
      self._selection = selection
      self.editable = editable
      self.emptyMessage = emptyMessage
      self.trailing = trailing
    }

    private var inScope: [PhonePickerSheet.Item] {
      selection.compactMap { id in items.first { $0.id == id } }
    }

    public var body: some View {
      SettingsGroup(title, footer: footer) {
        if inScope.isEmpty {
          PhoneEmptyRow("No \(noun.lowercased())", message: emptyMessage)
        }
        ForEach(inScope) { item in
          PhoneScopeRow(
            item.label, hint: item.hint, systemImage: item.systemImage,
            onRemove: editable ? { withAnimation { selection.removeAll { $0 == item.id } } } : nil
          ) { trailing(item) }
        }
        if editable {
          PhoneAddRow("Add \(noun)") { adding = true }
        }
      }
      .argusSheet(isPresented: $adding) {
        PhonePickerSheet(
          title: "Add \(noun)", items: items.filter { !selection.contains($0.id) },
          emptyTitle: "All added", emptyMessage: "Every one of them is already in scope."
        ) { picked in
          withAnimation { selection.append(contentsOf: picked) }
        }
      }
    }
  }

  extension PhoneScopeGroup where Trailing == EmptyView {
    public init(
      _ title: String? = nil, footer: String? = nil, noun: String, items: [PhonePickerSheet.Item],
      selection: Binding<[String]>, editable: Bool, emptyMessage: String
    ) {
      self.init(
        title, footer: footer, noun: noun, items: items, selection: selection, editable: editable,
        emptyMessage: emptyMessage
      ) { _ in EmptyView() }
    }
  }
#endif
