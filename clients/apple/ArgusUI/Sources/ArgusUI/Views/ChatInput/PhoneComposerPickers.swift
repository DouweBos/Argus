#if os(iOS)
  import ArgusCore
  import ArgusKit
  import SwiftUI

  /// Which sheet the phone composer's chip row has open.
  public enum PhoneComposerPicker: String, Identifiable {
    case model, account, mode, project, sideQuestion
    public var id: String { rawValue }
  }

  /// The pills along the phone composer's foot, as the Mac's: permission mode and
  /// overflow drop a menu in place; runner and model, linked projects and side
  /// questions open a sheet.
  struct PhoneComposerPills: View {
    enum Style { case full, compact, wrapped }

    let composer: ComposerModel
    @Binding var picker: PhoneComposerPicker?
    let style: Style
    @Environment(HostStore.self) private var host

    private var asked: Int { host.sideQuestionsByAgent[composer.agentId]?.count ?? 0 }

    var body: some View {
      Group {
        switch style {
        case .full: HStack(spacing: 2) { pills(compact: false) }
        case .compact: HStack(spacing: 2) { pills(compact: true) }
        case .wrapped: ChipFlowLayout(spacing: 4, lineSpacing: 0) { pills(compact: true, dividers: false) }
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .disabled(!composer.isEnabled)
    }

    @ViewBuilder
    private func pills(compact: Bool, dividers: Bool = true) -> some View {
        modelPill(compact: compact)
        if dividers { ComposerPillDivider() }
        modeMenu(compact: compact)
        if dividers { ComposerPillDivider() }
        Button { picker = .project } label: {
          ComposerPillLabel(
            icon: Icon.link, title: composer.linkedProjects.isEmpty ? nil : "\(composer.linkedProjects.count) linked",
            accent: !composer.linkedProjects.isEmpty, chevron: !composer.linkedProjects.isEmpty)
        }
        .buttonStyle(.argusPlain)
        .accessibilityLabel(composer.linkedProjects.isEmpty ? "Link project" : "\(composer.linkedProjects.count) linked")
        if composer.hasConversation && host.supportsSideQuestion(agentId: composer.agentId) {
          if dividers { ComposerPillDivider() }
          Button { picker = .sideQuestion } label: {
            ComposerPillLabel(
              icon: Icon.sideQuestion, title: asked == 0 ? nil : "\(asked)", accent: asked > 0, chevron: false)
          }
          .buttonStyle(.argusPlain)
          .accessibilityLabel("Side question")
        }
        if composer.offersOverflowMenu {
          if dividers { ComposerPillDivider() }
          overflowMenu
        }
    }

    private var overflowMenu: some View {
      Menu {
        // A Menu doesn't report opening; its rows appear on the first open only, so that's what counts.
        Group { if composer.offersAccounts { accountMenu } }
          .onAppear { composer.onAffordance?(.overflowMenu) }
      } label: {
        ComposerPillLabel(
          icon: Icon.ellipsis, accent: composer.hasPendingAccountSwitch, chevron: false, iconRotation: .degrees(90))
      }
      .menuIndicator(.hidden)
      .accessibilityLabel(composer.overflowMenuLabel)
    }

    private var accountMenu: some View {
      Menu {
        Picker("Account", selection: Binding(get: { composer.checkedAccountId }, set: composer.setAccount)) {
          if composer.offersFollowDefault {
            Button {} label: {
              Text(composer.followDefaultLabel)
              if let hint = composer.defaultAccountName { Text(hint) }
            }
            .tag(ComposerModel.followDefaultAccount)
          }
          ForEach(composer.accounts, id: \.id) { account in
            Button {} label: {
              Label(account.displayName, systemImage: Icon.person)
              if let hint = composer.accountHint(account.id) { Text(hint) }
            }
            .tag(account.id)
          }
        }
        .pickerStyle(.inline)
      } label: {
        Label("Account", systemImage: Icon.person)
        if let account = composer.effectiveAccountName { Text(account) }
      }
    }

    /// The runner's mark and the model; its sheet also picks a start's runner and the effort.
    private func modelPill(compact: Bool) -> some View {
      Button { picker = .model } label: {
        ComposerPillLabel(
          icon: Icon.agent, mark: composer.effectiveRunner?.icon, title: composer.pillModelLabel, chevron: !compact)
      }
      .buttonStyle(.argusPlain)
      .accessibilityLabel("\(composer.effectiveRunner?.displayName ?? "Model"): \(composer.pillModelLabel)")
    }

    private func modeMenu(compact: Bool) -> some View {
      Menu {
        Picker("Permission mode", selection: Binding(get: { composer.permissionMode }, set: composer.setPermissionMode)) {
          ForEach(RemotePermissionMode.allCases, id: \.self) { mode in
            Button {} label: {
              Text(ComposerPermissionMode.label(mode))
              Text(ComposerPermissionMode.description(mode))
            }
            .tag(mode)
          }
        }
        .pickerStyle(.inline)
      } label: {
        ComposerPillLabel(
          icon: Icon.lock, title: ComposerPermissionMode.label(composer.permissionMode),
          accent: composer.permissionMode != .auto, chevron: !compact)
      }
      .menuIndicator(.hidden)
      .accessibilityLabel("Permission mode: \(ComposerPermissionMode.label(composer.permissionMode))")
    }
  }

  public struct PhoneComposerPickerSheet: View {
    let composer: ComposerModel
    let which: PhoneComposerPicker

    public init(composer: ComposerModel, which: PhoneComposerPicker) {
      self.composer = composer
      self.which = which
    }

    public var body: some View {
      switch which {
      case .model:
        PhoneModelPickerSheet(composer: composer)
      case .account:
        PickerSheet(
          title: "Account",
          options: (composer.offersFollowDefault
            ? [
              .init(
                value: ComposerModel.followDefaultAccount, label: composer.followDefaultLabel,
                hint: composer.defaultAccountName)
            ] : [])
            + composer.accounts.map {
              .init(
                value: $0.id, label: $0.displayName,
                hint: [composer.accountHint($0.id), $0.subtitle.isEmpty ? nil : $0.subtitle].compactMap { $0 }
                  .joined(separator: " · ").nilIfEmpty)
            },
          selected: [composer.checkedAccountId]
        ) { composer.setAccount($0) }
      case .mode:
        PickerSheet(
          title: "Permission mode",
          options: RemotePermissionMode.allCases.map {
            .init(
              value: $0.rawValue, label: ComposerPermissionMode.label($0),
              hint: ComposerPermissionMode.description($0))
          },
          selected: [composer.permissionMode.rawValue]
        ) { value in
          guard let picked = RemotePermissionMode(rawValue: value) else { return }
          composer.setPermissionMode(picked)
        }
      case .project:
        PickerSheet(
          title: "Linked projects",
          options: composer.linkableProjects.map { .init(value: $0.repoRoot, label: $0.name, hint: $0.repoRoot) },
          selected: Set(composer.linkedProjects),
          multi: true,
          emptyMessage: "No other projects"
        ) { composer.toggleLink($0) }
      case .sideQuestion:
        SideQuestionPanel(agentId: composer.agentId) { composer.onAffordance?(.sideAnswerSent) }
          .padding()
          .presentationDetents([.medium, .large])
      }
    }
  }
#endif
