#if os(macOS)
  import AppKit
  import ArgusCore
  import SwiftUI
  import UniformTypeIdentifiers

  /// The Mac chat input, one box in the reading column: Return sends (joining
  /// a running turn), ⌥Return waits for the turn to end, ⇧Return breaks the line,
  /// `/` and `@` open keyboard-driven menus, images paste, drop or attach, and the agent's
  /// model, effort and permission mode sit in pills along its foot.
  struct MacChatInputView: View {
    @Environment(\.theme) var theme
    @Environment(HostStore.self) var host
    @Environment(ImageViewerState.self) var viewer: ImageViewerState?
    @Environment(\.runnerSetup) var runnerSetup
    @Environment(\.composerTyping) var composerTyping
    @Environment(\.composerDropInbox) var dropInbox
    @Environment(\.composerFocusRequest) var focusRequest
    @Environment(\.composerRedirect) var redirect
    @Environment(\.composerFooter) var footer
    @Environment(\.composerSimple) var simple
    @Environment(\.composerPlaceholder) var customPlaceholder
    @Environment(\.openContinuedAgent) var openContinuedAgent

    @State var composer: ComposerModel
    @State var controller: ComposerController
    @State var height = ComposerField.minHeight
    @State var isDropTarget = false
    @State var handoffAccounts: [ArgusProtocol.LimitHandoffAccount]? = []
    @State var showingSideQuestion = false
    @State var showingOverflow = false
    @State var boxWidth: CGFloat = 0
    /// The attached image open in the Annotate sheet.
    @State var annotating: UUID?

    init(
      host: HostStore, agentId: String, sessionId: String?, onAffordance: ((ChatInputAffordance) -> Void)?,
      starter: ComposerStarter?
    ) {
      let controller = ComposerController()
      let composer = ComposerModel(
        agentId: agentId, sessionId: sessionId, host: host, starter: starter, style: .desktop, editor: controller)
      composer.onAffordance = onAffordance
      _controller = State(initialValue: controller)
      _composer = State(initialValue: composer)
    }

    var body: some View {
      VStack(alignment: .leading, spacing: 6) {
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
        if composer.slashItems.isEmpty, composer.mentionItems.isEmpty, !composer.hasContent,
          !composer.followUps.isEmpty
        {
          FollowUpSuggestionRow(items: composer.followUps) { composer.acceptFollowUp($0) }
        }
        VStack(spacing: 0) {
          box
            .onGeometryChange(for: CGFloat.self, of: \.size.width) { boxWidth = $0 }
            .floatingPanel(
              isPresented: .constant(menuOpen), placement: .above, interactive: false, acceptsPointer: true
            ) { suggestions.frame(width: boxWidth) }
          if let footer {
            footer.padding(.horizontal, 14)
          }
        }
      }
      .readingColumn()
      .padding(.top, 6)
      .padding(.bottom, 14)
      .onChange(of: simple, initial: true) { _, value in composer.simple = value }
      .task(id: composer.agentId) { await composer.load() }
      .onAppear { composer.onResumedAs = { [openContinuedAgent] in openContinuedAgent?($0) } }
      // Which affordances the agent's runner supports.
      .task { await host.loadRunners() }
      // A start's runner pick: its models, and the host's warm agent on it.
      .onChange(of: composer.runner?.id) { _, runnerId in
        guard composer.starter != nil, let sessionId = composer.sessionId else { return }
        Task {
          await host.reportViewing(sessionId: sessionId, runnerId: runnerId)
          await host.loadStartOptions(sessionId: sessionId, runnerId: runnerId)
        }
      }
      .limitHandoffOffer(agentId: composer.agentId, status: composer.status, into: $handoffAccounts)
      .onChange(of: focusRequest) { _, _ in controller.focus() }
      // Reply picks a message to answer; the cursor goes where the answer is typed.
      .onChange(of: composer.quote) { _, quote in if quote != nil { controller.focus() } }
      .onDisappear { composer.stopDictation() }
      .voiceLoop(composer)
      .argusSheet(
        item: Binding(
          get: { annotating.flatMap { id in composer.images.first { $0.id == id } } },
          set: { annotating = $0?.id })
      ) { image in
        ImageEditorSheet(image: image) { composer.setEdits($0, forImage: image.id) }
      }
      .onChange(of: composer.text) { _, value in
        if value.isEmpty { height = ComposerField.minHeight }
        if composer.starter == nil { composerTyping?(composer.agentId, !value.isEmpty) }
      }
      .onChange(of: dropInbox?.generation) { _, _ in
        (dropInbox?.take() ?? []).forEach(composer.receive)
      }
    }

    private var menuOpen: Bool { !composer.slashItems.isEmpty || !composer.mentionItems.isEmpty }

    /// The `/` and `@` menus, in a panel of their own above the box: the transcript is
    /// AppKit, and draws over anything SwiftUI floats in this window. The keyboard stays here.
    @ViewBuilder private var suggestions: some View {
      if !composer.slashItems.isEmpty {
        SlashSuggestionList(items: composer.slashItems, selected: composer.menuIndex) { composer.acceptSlash($0) }
      } else if !composer.mentionItems.isEmpty {
        MentionSuggestionList(
          header: composer.mentionHeader, items: composer.mentionItems, selected: composer.menuIndex
        ) { composer.acceptMention($0) }
      }
    }

    // MARK: Box

    /// One rounded box: attachments, the text, then the agent's settings as
    /// pills and the attach and send buttons.
    private var box: some View {
      VStack(alignment: .leading, spacing: 0) {
        if let quote = composer.quote {
          ComposerQuoteChip(quote: quote) { composer.clearQuote() }
            .padding(.horizontal, 10)
            .padding(.top, 10)
        }
        if !composer.images.isEmpty || !composer.elements.isEmpty || !composer.files.isEmpty {
          AttachmentStrip(
            images: composer.images, elements: composer.elements, files: composer.files,
            removeElement: composer.removeElement, removeFile: composer.removeFile,
            setNote: { composer.setNote($1, forElement: $0) },
            annotate: { annotating = $0 }, openVideo: { composer.openVideo($0, in: viewer) }
          ) { composer.removeImage($0) }
          .padding(.horizontal, 10)
          .padding(.top, 10)
        }
        ComposerField(
          text: $composer.text, caret: $composer.caret, height: $height, isDropTarget: $isDropTarget,
          controller: controller,
          placeholder: placeholder,
          argumentHint: composer.argumentHint,
          isEnabled: composer.isEnabled,
          onKey: { composer.handle($0, redirect: redirect) },
          onDrop: composer.receive,
          onPushToTalk: { pressed in
            pressed ? composer.startDictation(via: .pushToTalk) : composer.stopDictation()
          })
          .frame(height: height)
          .padding(.horizontal, 6)
          .padding(.top, 4)
        HStack(alignment: .bottom, spacing: 6) {
          if simple { Spacer(minLength: 0) } else { controlRow }
          actions
        }
        .padding(.leading, 8)
        .padding(.trailing, 8)
        .padding(.bottom, 8)
      }
      .background(theme.surface, in: .rect(cornerRadius: Self.radius))
      .overlay {
        RoundedRectangle(cornerRadius: Self.radius)
          .strokeBorder(isDropTarget ? theme.accent : theme.border, lineWidth: 1)
      }
    }

    private static let radius: CGFloat = 16

    private var placeholder: String {
      if let listening = composer.dictation.placeholder { return listening }
      if composer.resumesOnSend { return "Message to resume the agent" }
      guard composer.isEnabled else { return "Agent is not running" }
      return composer.followUps.first.map { "\($0)  (Tab)" } ?? customPlaceholder
        ?? composer.mentionPlaceholder
    }

    /// Attach, then send — or, while the agent works, send into the turn and stop.
    private var actions: some View {
      HStack(spacing: 6) {
        if !simple {
          if composer.contextTokens > 0 {
            ContextMeter(tokens: composer.contextTokens, limit: composer.contextLimit)
          }
          if composer.starter == nil {
            VoiceModeButton(isOn: composer.voiceMode, speaking: composer.speaking, size: 26) {
              composer.toggleVoiceMode()
            }
            .disabled(!composer.isEnabled)
          }
          DictationButton(phase: composer.dictation, size: 26, help: "Dictate (hold ⌥Space)") {
            composer.toggleDictation()
          }
          .disabled(!composer.isEnabled)
        }
        Button(action: pickFiles) { Label("Attach files", systemImage: Icon.paperclip) }
          .buttonStyle(FlatIconButtonStyle(size: 26))
          .help("Attach images or files")
          .disabled(!composer.isEnabled)
        if composer.isRunning {
          if composer.hasContent {
            ComposerRoundButton(kind: .send, label: "Send") { composer.submit(redirect: redirect) }
              .help("Send (Return) — ⌥Return sends after this turn")
              .contextMenu {
                Button("Send After This Turn") { composer.submit(redirect: redirect, afterTurn: true) }
              }
          }
          ComposerRoundButton(kind: .stop, label: "Interrupt") { composer.interrupt() }
            .help("Interrupt (⌘.)")
        } else {
          ComposerRoundButton(kind: .send, label: "Send") { composer.submit(redirect: redirect) }
            .disabled(!composer.canSend(redirect: redirect) || !composer.isEnabled || composer.resuming)
            .help("Send (Return)")
        }
      }
      .frame(height: TextScale.shared(26))
    }

    /// Images the API reads attach as images; any other file as a file chip.
    private func pickFiles() {
      let panel = NSOpenPanel()
      panel.allowsMultipleSelection = true
      panel.canChooseDirectories = false
      panel.message = "Attach images or files"
      let finish: (NSApplication.ModalResponse) -> Void = { response in
        guard response == .OK else { return }
        var images: [PendingImage] = []
        var files: [(name: String, size: Int, source: AttachmentSource)] = []
        for url in panel.urls {
          if ImageAttachments.isImage(url), let image = ImageAttachments.pending(fromFile: url) {
            images.append(image)
          } else {
            files.append((url.lastPathComponent, (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0, .file(url)))
          }
        }
        composer.attach(images, via: .imageAttach)
        composer.attachFiles(files)
        controller.focus()
      }
      if let window = NSApp.keyWindow {
        panel.beginSheetModal(for: window, completionHandler: finish)
      } else {
        finish(panel.runModal())
      }
    }
  }
#endif
