#if os(iOS)
  import ArgusCore
  import ArgusKit
  import SwiftUI

  /// The phone's runner-and-model picker, as the Mac's menu: a search across runners,
  /// a start's runner tabs, the browsed runner's models, then effort.
  public struct PhoneModelPickerSheet: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    @Bindable var composer: ComposerModel

    public init(composer: ComposerModel) {
      self.composer = composer
    }

    private var searching: Bool { !composer.pickerQuery.trimmingCharacters(in: .whitespaces).isEmpty }

    /// A runner whose CLI is missing can be browsed, to say how to install it, but not picked.
    private var browsedUnavailable: RemoteRunner? {
      guard !searching, let runner = composer.pickerGroup(runnerId: composer.browsedRunnerId)?.runner,
        !runner.isAvailable
      else { return nil }
      return runner
    }

    public var body: some View {
      NavigationStack {
        List {
          if composer.offersRunnerTabs, !searching {
            PhoneRunnerTabs(composer: composer) { dismiss() }
              .listRowInsets(EdgeInsets(top: 4, leading: 10, bottom: 4, trailing: 10))
              .listRowBackground(Color.clear)
          }
          if let runner = browsedUnavailable {
            note(runner.pickerHint ?? "\(runner.displayName) isn't installed on the computer.")
          } else if composer.pickerGroups.isEmpty {
            note(searching ? "No matches" : "No agent has reported its models yet.")
          } else {
            ForEach(composer.pickerGroups) { group in
              Section {
                rows(group)
              } header: {
                if searching, let runner = group.runner {
                  Label { Text(runner.displayName) } icon: { RunnerIcon(runner.icon, size: 13) }
                }
              }
            }
          }
          if !composer.effortLevels.isEmpty, !searching {
            Section {
              NavigationLink {
                PhoneEffortList(composer: composer) { dismiss() }
              } label: {
                LabeledContent("Effort", value: ComposerEffort.label(composer.effort))
                  .font(.scaled(size: 15))
              }
              .listRowBackground(theme.bgSecondary)
            }
          }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(theme.bg)
        .searchable(
          text: $composer.pickerQuery, placement: .navigationBarDrawer(displayMode: .always),
          prompt: composer.offersRunnerTabs ? "Search agents and models" : "Search models")
        .navigationTitle("Model")
        .inlineNavigationTitle()
        .toolbar {
          ToolbarItem(placement: .confirmationAction) {
            Button("Done") { dismiss() }.foregroundStyle(theme.accent)
          }
        }
      }
      .presentationDetents([.medium, .large])
      .presentationDragIndicator(.visible)
      .onAppear { composer.resetModelPicker() }
    }

    @ViewBuilder
    private func rows(_ group: ModelPickerGroup) -> some View {
      let runnerId = group.runner?.id ?? composer.effectiveRunnerId
      if group.models.isEmpty {
        row(
          "Default model", hint: nil, picked: runnerId == composer.effectiveRunnerId && composer.pickedModel == nil
        ) { composer.pick(model: nil, runnerId: runnerId) }
      }
      ForEach(group.models, id: \.value) { model in
        row(ModelPicker.title(model), hint: ModelPicker.hint(model), picked: composer.isPicked(model, runnerId: runnerId)) {
          composer.pick(model: model.value, runnerId: runnerId)
        }
      }
    }

    private func row(_ title: String, hint: String?, picked: Bool, pick: @escaping () -> Void) -> some View {
      Button {
        pick()
        dismiss()
      } label: {
        HStack(spacing: 8) {
          Text(title).font(.scaled(size: 15)).foregroundStyle(theme.text)
          Spacer(minLength: 8)
          if let hint { Text(hint).font(.scaled(size: 13)).foregroundStyle(theme.textMuted) }
          Image(systemName: Icon.check)
            .font(.scaled(size: 13, weight: .bold))
            .foregroundStyle(theme.accent)
            .opacity(picked ? 1 : 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 6)
        .contentShape(Rectangle())
      }
      .buttonStyle(.argusPlain)
      .listRowBackground(picked ? theme.selection : theme.bgSecondary)
      .accessibilityAddTraits(picked ? .isSelected : [])
    }

    private func note(_ text: String) -> some View {
      Text(text)
        .font(.scaled(size: 13))
        .foregroundStyle(theme.textMuted)
        .listRowBackground(theme.bgSecondary)
    }
  }

  /// Every runner by its mark; a missing CLI's tab is dimmed and says how to install it.
  private struct PhoneRunnerTabs: View {
    @Environment(\.theme) private var theme
    let composer: ComposerModel
    let close: () -> Void

    var body: some View {
      HStack(spacing: 4) {
        ScrollView(.horizontal, showsIndicators: false) {
          HStack(spacing: 4) {
            ForEach(composer.host.runners) { runner in
              tab(selected: runner.id == composer.browsedRunnerId, dimmed: !runner.isAvailable) {
                composer.pickerRunnerId = runner.id
              } label: {
                RunnerIcon(runner.icon, size: TextScale.shared(19))
              }
              .accessibilityLabel(runner.isAvailable ? runner.displayName : "\(runner.displayName), not installed")
            }
          }
        }
        if composer.offersCompare {
          tab(selected: false, dimmed: false) {
            composer.beginCompare()
            close()
          } label: {
            Image(systemName: Icon.compare).font(.scaled(size: 15))
          }
          .accessibilityLabel("Compare runners")
        }
      }
    }

    private func tab(
      selected: Bool, dimmed: Bool, action: @escaping () -> Void, @ViewBuilder label: () -> some View
    ) -> some View {
      Button(action: action) {
        label()
          .foregroundStyle(selected ? theme.text : theme.textSecondary)
          .opacity(dimmed ? 0.4 : 1)
          .frame(width: TextScale.shared(40), height: TextScale.shared(40))
          .background {
            if selected { RoundedRectangle(cornerRadius: 10).fill(theme.selection) }
          }
          .contentShape(.rect)
      }
      .buttonStyle(.argusPlain)
      .accessibilityAddTraits(selected ? .isSelected : [])
    }
  }

  /// The model's effort levels, pushed from the picker's Effort row.
  private struct PhoneEffortList: View {
    @Environment(\.theme) private var theme
    let composer: ComposerModel
    let close: () -> Void

    var body: some View {
      List {
        ForEach([String?.none] + composer.effortLevels.map(Optional.some), id: \.self) { level in
          Button {
            composer.setEffort(level)
            close()
          } label: {
            HStack {
              Text(ComposerEffort.label(level)).font(.scaled(size: 15)).foregroundStyle(theme.text)
              Spacer()
              if level == composer.effort {
                Image(systemName: Icon.check).font(.scaled(size: 13, weight: .bold)).foregroundStyle(theme.accent)
              }
            }
            .padding(.vertical, 6)
            .contentShape(Rectangle())
          }
          .buttonStyle(.argusPlain)
          .listRowBackground(theme.bgSecondary)
        }
      }
      .listStyle(.plain)
      .scrollContentBackground(.hidden)
      .background(theme.bg)
      .navigationTitle("Effort")
      .inlineNavigationTitle()
    }
  }
#endif
