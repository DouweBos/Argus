#if os(iOS)
  import ArgusCore
  import SwiftUI

  /// The phone chat input, the Mac's box: menus and suggestions above, then one
  /// rounded card with the attachments, the field, and the agent's settings as
  /// pills beside attach and send. With a starter it's a start composer, and a
  /// `composerFooter` strip tucks under the card.
  struct PhoneChatInputView: View {
    @Environment(\.theme) private var theme
    @Environment(HostStore.self) private var host
    @Environment(ImageViewerState.self) private var viewer: ImageViewerState?
    @Environment(\.composerRedirect) private var redirect
    @Environment(\.composerFooter) private var footer
    @Environment(\.composerSimple) private var simple
    @Environment(\.composerPlaceholder) private var customPlaceholder
    @Environment(\.openContinuedAgent) private var openContinuedAgent

    @State private var composer: ComposerModel
    @State private var controller: PastingTextController
    @State private var handoffAccounts: [ArgusProtocol.LimitHandoffAccount]? = []
    @State private var picker: PhoneComposerPicker?
    @State private var showingAttachMenu = false
    @State private var inputHeight = PastingTextView.collapsedHeight
    @State private var editingImage: UUID?

    init(host: HostStore, agentId: String, sessionId: String?, onAffordance: ((ChatInputAffordance) -> Void)?) {
      let controller = PastingTextController()
      let composer = ComposerModel(
        agentId: agentId, sessionId: sessionId, host: host, style: .phone, editor: controller)
      composer.onAffordance = onAffordance
      _controller = State(initialValue: controller)
      _composer = State(initialValue: composer)
    }

    /// Over a composer the caller holds, as a start composer does to set its runner.
    init(composer: ComposerModel, controller: PastingTextController) {
      _controller = State(initialValue: controller)
      _composer = State(initialValue: composer)
    }

    var body: some View {
      VStack(alignment: .leading, spacing: 8) {
        if let at = ChatInputView.pendingLimitResume(composer.status) {
          Banner(text: Labels.limitResumeBanner(at), actionLabel: "Cancel") {
            Task { await host.dismissLimitResume(agentId: composer.agentId) }
          }
        }
        if LimitHandoffCard.shows(
          accounts: handoffAccounts, status: composer.status, runners: host.continueRunners(agentId: composer.agentId))
        {
          LimitHandoffCard(agentId: composer.agentId, accounts: handoffAccounts ?? []) { handoffAccounts = [] }
        }
        if let notice = composer.stopNotice {
          StoppedAgentCard(composer: composer, notice: notice)
        }
        if !simple, composer.starter == nil, !composer.linkedProjects.isEmpty {
          CrossProjectOffer(sessionId: composer.sessionId, linked: composer.linkedProjects)
        }
        if !simple, composer.starter == nil, !composer.hasContent, composer.status?.status == .idle {
          StarPromptBanner()
        }
        if let failure = composer.dictation.failure {
          Banner(text: failure, actionLabel: "Dismiss") { composer.dismissDictationError() }
        }
        if let error = composer.runnerSwitchError {
          Banner(text: error, actionLabel: "Dismiss") { composer.dismissRunnerSwitchError() }
        }
        if let hint = composer.runnerSwitchHint {
          RunnerSwitchHint(hint)
        }
        if composer.showingUsageLimits, !composer.usageLimitGroups.isEmpty {
          ComposerUsageLimitsPanel(groups: composer.usageLimitGroups) { composer.showingUsageLimits = false }
        }
        if !composer.slashItems.isEmpty {
          PhoneSlashList(commands: composer.slashItems) { composer.acceptSlash($0) }
        } else if !composer.mentionItems.isEmpty {
          PhoneMentionList(header: composer.mentionHeader, items: composer.mentionItems) {
            composer.acceptMention($0)
          }
        } else if !composer.hasContent, !composer.followUps.isEmpty {
          FollowUpSuggestionRow(items: composer.followUps) { composer.acceptFollowUp($0) }
        }

        VStack(spacing: 0) {
          box
          if let footer { footer.padding(.horizontal, 12) }
        }
      }
      // An iPad or unfolded phone keeps the Mac's column instead of stretching the card edge to edge.
      .frame(maxWidth: ReadingColumn.maxWidth)
      .frame(maxWidth: .infinity)
      .padding(.horizontal, 10)
      .padding(.top, 6)
      .padding(.bottom, 8)
      // Runs to the bottom edge, so it fills the home-indicator strip as the keyboard moves.
      .background(theme.bg.ignoresSafeArea(edges: .bottom))
      .onChange(of: simple, initial: true) { _, value in composer.simple = value }
      .task(id: composer.agentId) { await composer.load() }
      .onAppear { composer.onResumedAs = { [openContinuedAgent] in openContinuedAgent?($0) } }
      .onDisappear { composer.stopDictation() }
      // Reply picks a message to answer; the keyboard comes up for the answer.
      .onChange(of: composer.quote) { _, quote in if quote != nil { controller.focus() } }
      .voiceLoop(composer)
      // Which affordances the agent's runner supports.
      .task { await host.loadRunners() }
      .limitHandoffOffer(agentId: composer.agentId, status: composer.status, into: $handoffAccounts)
      .onChange(of: composer.text) { _, value in
        // Collapse outright. Re-measuring an emptied text view has proved too
        // easy to get wrong, and the answer for no text is never in doubt.
        if value.isEmpty { inputHeight = PastingTextView.collapsedHeight }
      }
      .onChange(of: composer.showingModelPicker) { _, showing in
        guard showing else { return }
        composer.showingModelPicker = false
        picker = .model
      }
      .argusSheet(item: $picker) { PhoneComposerPickerSheet(composer: composer, which: $0) }
    }

    private static let radius: CGFloat = 18

    private var box: some View {
      VStack(alignment: .leading, spacing: 0) {
        if let quote = composer.quote {
          ComposerQuoteChip(quote: quote) { composer.clearQuote() }
            .padding(.horizontal, 10)
            .padding(.top, 10)
        }
        if !composer.images.isEmpty || !composer.files.isEmpty {
          attachmentStrip
            .padding(.horizontal, 10)
            .padding(.top, 10)
        }
        if simple {
          // One line: the field, then attach and send beside it.
          HStack(alignment: .bottom, spacing: 4) {
            field
            actions
          }
          .padding(.leading, 8)
          .padding(.trailing, 8)
          .padding(.vertical, 8)
        } else {
          field
            .padding(.horizontal, 8)
            .padding(.top, 6)
          // Pills beside the actions on one line when they fit, then without chevrons; otherwise
          // on a full-width row of their own that wraps, since beside the actions it'd stack one per line.
          ViewThatFits(in: .horizontal) {
            HStack(alignment: .bottom, spacing: 4) { pills(.full); actions }
            HStack(alignment: .bottom, spacing: 4) { pills(.compact); actions }
            VStack(alignment: .trailing, spacing: 6) { pills(.wrapped); actions }
          }
          .padding(.leading, 6)
          .padding(.trailing, 8)
          .padding(.bottom, 8)
        }
      }
      .background(theme.surface, in: .rect(cornerRadius: Self.radius))
      .overlay { RoundedRectangle(cornerRadius: Self.radius).strokeBorder(theme.border, lineWidth: 1) }
    }

    private var field: some View {
      ZStack(alignment: .topLeading) {
        PastingTextView(
          text: $composer.text, caret: $composer.caret, height: $inputHeight, controller: controller,
          onPasteImages: { pasted in
            guard composer.offersImagesAndEffort else { return }
            composer.attach(pasted.compactMap(ImageAttachments.pending(image:)), via: .imagePaste)
          })
        if let ghost = placeholder {
          ghost
            .font(.scaled(size: 15))
            .padding(.horizontal, 6)
            .padding(.vertical, 8)
            .allowsHitTesting(false)
        }
      }
      .frame(height: inputHeight)
    }

    private func pills(_ style: PhoneComposerPills.Style) -> some View {
      PhoneComposerPills(composer: composer, picker: $picker, style: style)
    }

    /// Attach, then send — or, while the agent works, send into the turn and stop.
    private var actions: some View {
      HStack(spacing: 6) {
        if !simple, composer.contextTokens > 0 {
          ContextMeter(tokens: composer.contextTokens, limit: composer.contextLimit)
        }
        if !simple, composer.starter == nil {
          VoiceModeButton(isOn: composer.voiceMode, speaking: composer.speaking, size: 34) {
            composer.toggleVoiceMode()
          }
          .disabled(!composer.isEnabled)
        }
        if !simple {
          DictationButton(phase: composer.dictation, size: 34) { composer.toggleDictation() }
            .disabled(!composer.isEnabled)
        }
        if composer.offersImagesAndEffort {
          Button { showingAttachMenu = true } label: { Label("Attach", systemImage: Icon.paperclip) }
            .buttonStyle(FlatIconButtonStyle(size: 34))
            .disabled(!composer.isEnabled)
            // On the button, so the menu's popover points at it rather than the composer's middle.
            .phoneAttach(
              isPresented: $showingAttachMenu, onAttach: { composer.attach($0, via: .imageAttach) },
              onAttachFiles: { composer.attachFiles($0) })
        }
        if composer.isRunning {
          if composer.hasContent {
            // Long-press offers waiting for the turn to end instead.
            ComposerRoundButton(kind: .send, label: "Send") { composer.submit() }
              .contextMenu {
                Button("Send After This Turn", systemImage: "clock") { composer.submit(afterTurn: true) }
              }
              .accessibilityAction(named: "Send After This Turn") { composer.submit(afterTurn: true) }
          }
          ComposerRoundButton(kind: .stop, label: "Interrupt") { composer.interrupt() }
        } else if composer.starting || composer.resuming {
          ProgressView()
            .frame(width: TextScale.shared(ComposerRoundButton.side), height: TextScale.shared(ComposerRoundButton.side))
            .accessibilityLabel(composer.resuming ? "Resuming" : "Starting")
        } else {
          ComposerRoundButton(kind: .send, label: composer.starter == nil ? "Send" : "Start agent") {
            composer.submit(redirect: redirect)
          }
          .disabled(!composer.isEnabled || !composer.canSend(redirect: redirect))
        }
      }
      .frame(height: TextScale.shared(ComposerRoundButton.side))
    }

    private var attachmentStrip: some View {
      PhoneAttachmentStrip(
        images: composer.images, files: composer.files, onRemoveImage: composer.removeImage,
        onRemoveFile: composer.removeFile, onEditImage: { editingImage = $0 },
        onOpenVideo: { composer.openVideo($0, in: viewer) }
      )
      .imageEditor(
        item: Binding(
          get: { editingImage.flatMap { id in composer.images.first { $0.id == id } } },
          set: { editingImage = $0?.id })
      ) { composer.setEdits($0, forImage: $1) }
    }

    /// "Message" while empty; otherwise a command's argument hint or the rest of a follow-up, as ghost text.
    private var placeholder: Text? {
      if composer.text.isEmpty {
        if let listening = composer.dictation.placeholder { return Text(listening).foregroundStyle(theme.textMuted) }
        let ghost =
          composer.resumesOnSend
          ? "Message to resume the agent"
          : !composer.isEnabled
          ? "Agent is not running"
          : (redirect ?? composer.starter)?.placeholder ?? customPlaceholder
            ?? composer.mentionPlaceholder
        return Text(ghost).foregroundStyle(theme.textMuted)
      }
      guard let hint = composer.argumentHint else { return nil }
      return Text("\(Text(composer.text).foregroundStyle(.clear))\(Text(hint).foregroundStyle(theme.textMuted))")
    }
  }
#endif
