import ArgusCore
import ArgusKit
import Foundation

/// Sending, queueing and starting, the draft's load and save, and attachments.
extension ComposerModel {
  /// A running agent takes the message mid-turn; `afterTurn` queues it until the turn ends.
  public func submit(redirect: ComposerStarter? = nil, afterTurn: Bool = false) {
    guard isEnabled, !dictation.isActive, !isUploadingFiles,
      hasContent || sendTarget(redirect: redirect)?.needsContent == false
    else { return }
    let typed = trimmedText

    // Handled here rather than sent to the CLI, as on the desktop.
    if images.isEmpty, elements.isEmpty, files.isEmpty, linkedProjects.isEmpty, let local = SlashCommandMenu.local(typed),
      local != .showUsageLimits || !usageLimitGroups.isEmpty
    {
      // Never sent, so the host won't clear the shared draft on its own.
      clearComposer(hostClears: false)
      switch local {
      case .togglePlan:
        setPermissionMode(permissionMode == .plan ? .auto : .plan)
      case .setModel(let model):
        if starter != nil {
          draftModel = model
        } else {
          Task { await host.setModel(agentId: agentId, model: model) }
        }
      case .openModelPicker:
        showingModelPicker = true
      case .showUsageLimits:
        onAffordance?(.usageLimits)
        showingUsageLimits = true
      }
      return
    }
    showingUsageLimits = false

    var display = typed.isEmpty && !images.isEmpty && files.isEmpty ? "(see attached images)" : typed
    if let mentions = PendingFile.mentions(files) {
      display = display.isEmpty ? mentions : "\(display)\n\n\(mentions)"
    }
    let crops = elements.compactMap(\.crop)
    let marked = images.enumerated().filter { !$0.element.edits.visibleMarks.isEmpty || $0.element.source != nil }
    if !marked.isEmpty {
      if marked.contains(where: { !$0.element.edits.visibleMarks.isEmpty }) { onAffordance?(.imageAnnotated) }
      let notes = marked.map {
        ImageMarks.notes($0.element.edits.visibleMarks, index: crops.count + $0.offset + 1, source: $0.element.source)
      }
      display = ([display.isEmpty ? "(see the annotated image)" : display] + notes).joined(separator: "\n\n")
    }
    var message = display
    if !elements.isEmpty {
      onAffordance?(elements.contains { !$0.trimmedNote.isEmpty } ? .pickedElementsNoted : .pickedElements)
      message = PickedElement.body(typed: display, elements: elements)
      display = PickedElement.display(typed: display, elements: elements)
    }
    let body = message.isEmpty ? "" : LinkedProjects.buildPreamble(paths: linkedProjects, message: message)
    // Shown instead of the context blocks; the preamble stays, the transcript draws it as chips.
    let shown = elements.isEmpty ? nil : LinkedProjects.buildPreamble(paths: linkedProjects, message: display)
    for image in images where !image.edits.isEmpty { ImageEditor.onSend?(image.edits, image.source != nil) }
    // An image that can't be redrawn goes out as attached, its notes still naming the spots;
    // never one with a redaction, whose hidden pixels would go with it.
    let attachments =
      crops
      + images.compactMap {
        ImageMarks.flatten($0.attachment, edits: $0.edits) ?? ($0.edits.redactions.isEmpty ? $0.attachment : nil)
      }
    if let target = sendTarget(redirect: redirect) {
      guard canSend(redirect: redirect) else { return }
      return start(with: target, body: body, display: display, images: attachments)
    }
    if resumesOnSend {
      return resumeThenSend(message: body, images: attachments, displayText: shown)
    }
    let queue = afterTurn && isRunning
    let quote = quote
    clearComposer()
    clearLinks()
    clearQuote()

    Task {
      if queue {
        // The bubble keeps the preamble: the transcript draws it as linked-project chips.
        await host.queueMessage(
          agentId: agentId, message: body, images: attachments, displayText: shown ?? body, quote: quote)
      } else {
        await host.sendMessage(
          agentId: agentId, message: body, images: attachments, displayText: shown, isRetry: false, quote: quote)
      }
    }
  }

  /// Starts the agent; the draft stays put until it has.
  private func start(
    with target: ComposerStarter, body: String, display: String, images attachments: [RemoteImageAttachment]
  ) {
    starting = true
    // Redirected from a live agent, the new one takes this one's settings.
    let live = starter == nil
    let request = ComposerStart(
      message: body, displayText: display, images: offersImagesAndEffort ? attachments : [],
      permissionMode: draftMode ?? (live ? permissionMode : nil),
      model: draftModel ?? (live ? status?.model : nil),
      effort: offersImagesAndEffort ? draftEffort ?? (live ? host.effortByAgent[agentId] : nil) : nil,
      runnerId: runner?.id, accountId: starter != nil && offersAccounts ? draftAccount : nil,
      compareSlots: isComparing ? compareSlots : [])
    Task {
      let started = await target.start(request)
      starting = false
      guard started else { return }
      // Went to a new agent, so the host won't clear this one's shared draft on its own.
      clearComposer(hostClears: false)
      clearLinks()
      draftMode = nil
      draftModel = nil
      draftEffort = nil
      draftAccount = nil
      compareSlots = []
    }
  }

  /// `hostClears`: a send the host accepts empties the shared draft itself and tells the other devices.
  func clearComposer(hostClears: Bool = true) {
    shared.quiet = true
    editor?.reset()
    text = ""
    caret = 0
    shared.quiet = false
    images = []
    elements = []
    files = []
    preferences.remove(PreferenceKey.draft(agentId: agentId))
    draftImages.remove(agentId: agentId)
    draftImages.remove(agentId: agentId, kind: PickedElement.draftKind)
    draftImages.remove(agentId: agentId, kind: ImageMarks.draftKind)
    draftImages.remove(agentId: agentId, kind: ImageMarks.sourcesDraftKind)
    draftImages.remove(agentId: agentId, kind: SharedDraftCache.imageIdsKind)
    sharedDraftCleared(hostClears: hostClears)
    if style == .desktop { editor?.focus() }
  }

  /// A link rides one message, like the desktop — not every one after it.
  func clearLinks() {
    linkedProjects = []
    preferences.remove(PreferenceKey.linkedProjects(agentId: agentId))
  }

  // MARK: Draft

  /// Restores this device's copy of the draft at once, merges the host's, then fetches what
  /// the menus and pickers offer.
  public func load() async {
    // A quote picked in another chat doesn't follow you here.
    host.clearReplyQuote(except: starter == nil ? agentId : nil)
    shared.quiet = true
    text = preferences.string(PreferenceKey.draft(agentId: agentId)) ?? ""
    caret = text.utf16.count
    shared.quiet = false
    images = draftImages.load(agentId: agentId).compactMap(ImageAttachments.pending(restoring:))
    let edits = draftImages.load(ImageEdits.self, agentId: agentId, kind: ImageMarks.draftKind)
    // Matched by position; an image that failed to restore would shift them onto the wrong one.
    if edits.count == images.count {
      for index in images.indices { images[index].edits = edits[index] }
    }
    let sources = draftImages.load(String?.self, agentId: agentId, kind: ImageMarks.sourcesDraftKind)
    if sources.count == images.count {
      for index in images.indices { images[index].source = sources[index] }
    }
    let ids = draftImages.load(UUID.self, agentId: agentId, kind: SharedDraftCache.imageIdsKind)
    if ids.count == images.count {
      for index in images.indices { images[index].id = ids[index] }
    }
    elements = draftImages.load(PickedElement.self, agentId: agentId, kind: PickedElement.draftKind)
    linkedProjects = preferences.decode(PreferenceKey.linkedProjects(agentId: agentId), as: [String].self) ?? []
    if style == .desktop { editor?.focus() }
    loadSharedCache()
    await startSharing()
    // Files first: capabilities wait on the CLI's first turn. Teammates need no session: the Assistant mentions them too.
    if let sessionId {
      mentionFiles = await host.listFiles(sessionId: sessionId)
      mentionDirectories = MentionPicker.directories(of: mentionFiles)
    }
    mentionTeammates = await host.mentionableTeammates().map(MentionPicker.Teammate.init)
    if let sessionId {
      // The account picker reads the session's pin and the account list.
      if host.claudeAccounts == nil { await host.refreshClaudeAccounts() }
      if host.claudeAccountId(forSessionId: sessionId) == nil,
        let repoRoot = host.repoRoot(forSessionId: sessionId), host.sessionsByRepo[repoRoot] == nil
      {
        await host.loadSessions(repoRoot: repoRoot)
      }
    }
    guard starter == nil else {
      if let sessionId { await host.loadStartOptions(sessionId: sessionId, runnerId: nil) }
      return
    }
    // Offers `/usage-limits`; whatever the snapshot already holds will do.
    if host.usageLimits == nil { await host.loadUsageLimits(refresh: false) }
    await host.loadQueue(agentId: agentId)
    await host.loadCapabilities(agentId: agentId)
  }

  // MARK: Images

  /// Picked, pasted or shot images; `affordance` reports how, when the host can't tell.
  public func attach(_ pending: [PendingImage], via affordance: ChatInputAffordance? = nil) {
    guard !pending.isEmpty else { return }
    if let affordance { onAffordance?(affordance) }
    images.append(contentsOf: pending)
    saveImages()
    sharedImagesAdded(pending)
  }

  public func removeImage(_ id: UUID) {
    images.removeAll { $0.id == id }
    saveImages()
    sharedImageRemoved(id)
  }

  public func setEdits(_ edits: ImageEdits, forImage id: UUID) {
    guard let index = images.firstIndex(where: { $0.id == id }), images[index].edits != edits else { return }
    images[index].edits = edits
    saveImages()
    sharedEditsChanged(edits, forImage: id)
  }

  /// Images ride the draft as its text does, so a switch away or a relaunch keeps them, edits included.
  func saveImages() {
    draftImages.save(images.map(\.attachment), agentId: agentId)
    draftImages.save(images.map(\.id), agentId: agentId, kind: SharedDraftCache.imageIdsKind)
    let edits = images.contains { !$0.edits.isEmpty } ? images.map(\.edits) : []
    draftImages.save(edits, agentId: agentId, kind: ImageMarks.draftKind)
    let sources = images.contains { $0.source != nil } ? images.map(\.source) : []
    draftImages.save(sources, agentId: agentId, kind: ImageMarks.sourcesDraftKind)
  }

  // MARK: Files

  /// Non-image files: a chip each while it reaches the session's machine, dropped if it can't.
  public func attachFiles(_ picked: [(name: String, size: Int, source: AttachmentSource)]) {
    guard !picked.isEmpty else { return }
    onAffordance?(.fileAttach)
    for item in picked {
      let pending = PendingFile(name: item.name, size: item.size)
      files.append(pending)
      Task {
        let path = await host.hostPath(
          forAttachment: item.name, size: item.size, source: item.source, sessionId: sessionId)
        guard let index = files.firstIndex(where: { $0.id == pending.id }) else { return }
        if let path {
          files[index].path = path
        } else {
          files.remove(at: index)
        }
      }
    }
  }

  public func removeFile(_ id: UUID) {
    files.removeAll { $0.id == id }
  }

  // MARK: Elements

  public func attach(_ element: PickedElement) {
    elements.append(element)
    saveElements()
    sharedElementsChanged()
  }

  public func removeElement(_ id: UUID) {
    elements.removeAll { $0.id == id }
    saveElements()
    sharedElementsChanged()
  }

  public func setNote(_ note: String, forElement id: UUID) {
    guard let index = elements.firstIndex(where: { $0.id == id }), elements[index].note != note else { return }
    elements[index].note = note
    saveElements()
    sharedElementsChanged()
  }

  func saveElements() {
    draftImages.save(elements, agentId: agentId, kind: PickedElement.draftKind)
  }

  /// Image files attach; any other file becomes an `@`-mention at the caret.
  func receive(_ drop: ComposerDrop) {
    guard isEnabled else { return }
    switch drop {
    case .element(let element):
      attach(element)
    case .images(let pending, let pasted):
      attach(pending, via: pasted ? .imagePaste : .imageDrop)
    case .frames(let frames):
      attach(frames)
    case .files(let urls):
      attach(urls.filter(ImageAttachments.isImage).compactMap(ImageAttachments.pending(fromFile:)), via: .imageDrop)
      let others = urls.filter { !ImageAttachments.isImage($0) }
      guard !others.isEmpty else { break }
      onAffordance?(.fileMention)
      // A session on another machine gets the files uploaded first.
      Task {
        let dropped = await host.hostPaths(forDropped: others, sessionId: sessionId)
        guard !dropped.paths.isEmpty else { return }
        let edit = MentionPicker.insertingFileMentions(dropped.paths, into: text, caret: editor?.caret ?? caret)
        replaceText(edit.text, caret: edit.caret)
      }
    }
    editor?.focus()
  }
}
