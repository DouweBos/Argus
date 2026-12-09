#if os(macOS)
  import ArgusCore
  import SwiftUI

  /// The pills along the composer's foot: runner and model (with effort), permission mode,
  /// linked projects and overflow — each a dropdown over the agent's state.
  extension MacChatInputView {
    var controlRow: some View {
      // Wraps instead of growing: a fixed-size row widened the middle column
      // and squeezed the sidebar.
      ChipFlowLayout(spacing: 2) {
        // First: the models and effort levels on offer depend on it.
        if composer.isComparing {
          compareSlotPills
        } else {
          modelMenu
        }
        ComposerPillDivider()
        permissionMenu
        ComposerPillDivider()
        projectMenu
        if composer.hasConversation && host.supportsSideQuestion(agentId: composer.agentId) {
          ComposerPillDivider()
          sideQuestionButton
        }
        if composer.offersOverflowMenu {
          ComposerPillDivider()
          overflowMenu
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .disabled(!composer.isEnabled)
    }

    /// The runner's mark and the model; its menu also picks a start's runner and the effort.
    private var modelMenu: some View {
      ChromeMenuButton(isPresented: $composer.showingModelPicker, edge: .above) {
        ComposerModelMenu.entries(composer, runnerSetup: runnerSetup)
      } label: { open in
        ComposerPillLabel(
          icon: Icon.agent, mark: composer.effectiveRunner?.icon, title: composer.pillModelLabel, open: open)
      }
      .buttonStyle(.argusPlain)
      .fixedSize()
      .help(composer.offersRunnerTabs ? "Switch runner, model or effort" : "Switch model or effort")
      .accessibilityLabel("\(composer.effectiveRunner?.displayName ?? "Model"): \(composer.pillModelLabel)")
      .onChange(of: composer.showingModelPicker) { _, showing in
        if showing { composer.resetModelPicker() }
      }
    }

    private var overflowMenu: some View {
      ChromeMenuButton(isPresented: $showingOverflow, edge: .above) {
        ComposerOverflowMenu.entries(composer)
      } label: { open in
        ComposerPillLabel(
          icon: Icon.ellipsis, accent: composer.hasPendingAccountSwitch, chevron: false, open: open,
          iconRotation: .degrees(90))
      }
      .buttonStyle(.argusPlain)
      .fixedSize()
      .help(composer.overflowMenuLabel)
      .accessibilityLabel(composer.overflowMenuLabel)
      .onChange(of: showingOverflow) { _, showing in
        if showing { composer.onAffordance?(.overflowMenu) }
      }
    }

    private var permissionMenu: some View {
      ChromeMenuButton(edge: .above) {
        for mode in RemotePermissionMode.allCases {
          ChromeMenuItem(ComposerPermissionMode.label(mode), checked: mode == composer.permissionMode) {
            composer.setPermissionMode(mode)
          }
        }
      } label: { open in
        ComposerPillLabel(
          icon: Icon.lock, title: ComposerPermissionMode.label(composer.permissionMode), accent: composer.permissionMode != .auto,
          open: open)
      }
      .buttonStyle(.argusPlain)
      .fixedSize()
      .help("\(ComposerPermissionMode.description(composer.permissionMode)) (⇧Tab to cycle)")
    }

    private var sideQuestionButton: some View {
      let asked = host.sideQuestionsByAgent[composer.agentId]?.count ?? 0
      return Button {
        showingSideQuestion.toggle()
      } label: {
        ComposerPillLabel(
          icon: Icon.sideQuestion, title: asked == 0 ? nil : "\(asked)", accent: asked > 0, chevron: false,
          open: showingSideQuestion)
      }
      .buttonStyle(.argusPlain)
      .fixedSize()
      .help("Ask a side question without interrupting the agent")
      .accessibilityLabel("Side question")
      .popover(isPresented: $showingSideQuestion, arrowEdge: .top) {
        SideQuestionPanel(agentId: composer.agentId) { composer.onAffordance?(.sideAnswerSent) }
          .padding(14)
          .frame(width: 420)
          .frame(maxHeight: 520)
      }
    }

    private var projectMenu: some View {
      ChromeMenuButton(edge: .above) {
        if composer.linkableProjects.isEmpty {
          ChromeMenuEntry.note("No other projects")
        }
        for project in composer.linkableProjects {
          ChromeMenuItem(
            project.name, icon: .badge(project.name, key: project.repoRoot), checked: composer.linkedProjects.contains(project.repoRoot),
            keepsOpen: true
          ) {
            composer.toggleLink(project.repoRoot)
          }
        }
      } label: { open in
        ComposerPillLabel(
          icon: Icon.link, title: composer.linkedProjects.isEmpty ? nil : "\(composer.linkedProjects.count) linked",
          accent: !composer.linkedProjects.isEmpty, chevron: !composer.linkedProjects.isEmpty, open: open)
      }
      .buttonStyle(.argusPlain)
      .fixedSize()
      .help(composer.linkedProjects.isEmpty ? "Link another project to this message" : "Projects linked to this message")
      .accessibilityLabel("Link other project")
    }
  }
#endif
