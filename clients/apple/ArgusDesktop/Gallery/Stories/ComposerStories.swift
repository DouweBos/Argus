#if DEBUG
  import ArgusCore
  import ArgusKit
  import ArgusUI
  import SwiftUI

  enum ComposerStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("composer/dictation", size: CGSize(width: 520, height: 0)) { DictationStory(size: 26) },
        GalleryStory("composer/picked-elements", size: CGSize(width: 720, height: 0)) {
          AttachmentStrip(
            images: [], elements: [browser, browserNoReact, device, deviceNoCrop], setNote: { _, _ in },
            remove: { _ in }
          )
          .padding(12)
        },
        // Two picks with a note for the agent, one still waiting for its note.
        GalleryStory("composer/picked-elements/notes", size: CGSize(width: 760, height: 0)) {
          PickedNotesStory(elements: [
            noted(browser, "Make this match the secondary button, and keep the icon"),
            noted(device, "Too close to the edge on small phones"),
            browserNoReact,
          ])
          .padding(12)
        },
        // Two files on the host and one still uploading, beside a picked element.
        // A video with its first frame and length, a video whose frame couldn't be read, files, one uploading.
        GalleryStory("composer/attachments", size: CGSize(width: 900, height: 0)) {
          AttachmentStrip(
            images: [], elements: [browser], files: [
              PendingFile(
              name: "checkout-bug.mov", size: 7_400_000, path: ".argus/attachments/v/checkout-bug.mov",
              video: .fixture(duration: 83)),
            PendingFile(name: "corrupt-recording.mp4", size: 1_200_000, path: ".argus/attachments/w/corrupt-recording.mp4"),
            PendingFile(name: "Q3 onboarding spec.pdf", size: 2_480_000, path: ".argus/attachments/a/spec.pdf"),
              PendingFile(name: "crash-log.txt", size: 18_400, path: ".argus/attachments/b/crash-log.txt"),
              PendingFile(name: "design-assets.zip", size: 6_900_000),
            ], remove: { _ in }
          )
          .padding(12)
        },
        // One image marked up (its count in the corner), one rotated and cropped, one not edited yet.
        GalleryStory("composer/attachments/annotated", size: CGSize(width: 520, height: 0)) {
          AttachmentStrip(images: annotatedImages, annotate: { _ in }, remove: { _ in }).padding(12)
        },
        // `@re`: two teammates above the matching folders and files, the first selected.
        GalleryStory("composer/mention-picker/teammates", size: CGSize(width: 520, height: 0)) {
          let picker = MentionPicker.preview(
            files: mentionFiles, teammates: GalleryFixtures.teammateModels, query: "re")
          MentionSuggestionList(header: picker.header, items: picker.items, selected: 0) { _ in }.padding(12)
        },
      ] + editorStories + [
        GalleryStory(
          "composer/start/runner", size: CGSize(width: 760, height: 0),
          fixtures: [RemoteMethod.automationsRunners.rawValue: runners],
          setup: { await $0.host.loadRunners() }
        ) {
          ChatInputView(startingIn: "s-1", starter: ComposerStarter(defaultMode: "auto") { _ in true })
            .padding(.vertical, 12)
        },
        // The runner-and-model menu open on a start: runner marks as tabs, missing CLIs dimmed or offering Install.
        GalleryStory(
          "composer/start/runner-menu", size: CGSize(width: 420, height: 0),
          fixtures: [RemoteMethod.automationsRunners.rawValue: runners],
          setup: { await $0.host.loadRunners() }
        ) { RunnerMenuStory() },
        // Searching across runners: a header per runner with matching models.
        GalleryStory(
          "composer/start/runner-menu/search", size: CGSize(width: 420, height: 0),
          fixtures: [RemoteMethod.automationsRunners.rawValue: runners],
          setup: { await $0.host.loadRunners() }
        ) { RunnerMenuStory(query: "fl") },
        // A start fanned out over three runners: a slot pill each, "+" for a fourth, ×3 to go back to one.
        GalleryStory(
          "composer/start/compare", size: CGSize(width: 760, height: 0), fixtures: GalleryFixtures.composer,
          setup: { await $0.host.loadRunners() }
        ) {
          ChatInputView(
            startingIn: "s-1",
            starter: ComposerStarter(
              defaultMode: "auto", offersCompare: true,
              compareSlots: [
                CompareSlot(runnerId: "claude-code", model: "sonnet"), CompareSlot(runnerId: "codex"),
                CompareSlot(runnerId: "gemini"),
              ]
            ) { _ in true }
          )
          .padding(.vertical, 12)
        },
        // Two other accounts and every installed runner: the rows scroll instead of growing off screen.
        GalleryStory(
          "composer/limit-handoff", size: CGSize(width: 760, height: 0),
          fixtures: [RemoteMethod.automationsRunners.rawValue: runners],
          setup: { await $0.host.loadRunners() }
        ) {
          LimitHandoffCard(agentId: "a-1", accounts: handoffAccounts) {}
            .padding(12)
        },
        // An agent that stopped on its own: Resume, Start New Agent when it never got going, and a full disk.
        stoppedStory("composer/stopped/resumable", .resumable),
        stoppedStory("composer/stopped/not-resumable", .notResumable),
        stoppedStory("composer/stopped/disk-full", .diskFull),
        // A message links two other projects: the offer to give the session a worktree of each.
        GalleryStory(
          "composer/cross-project-offer", size: CGSize(width: 760, height: 0), fixtures: GalleryFixtures.crossProjectOffer,
          setup: { await $0.host.loadSessions(repoRoot: GalleryFixtures.argusRoot) }
        ) {
          CrossProjectOffer(
            sessionId: GalleryFixtures.crossProjectOfferSession, linked: GalleryFixtures.crossProjectOfferLinked
          )
          .padding(12)
        },
        // A draft with an inline span, an unclosed backtick and a fenced block, all drawn as you type.
        GalleryStory(
          "composer/code-formatting", size: CGSize(width: 760, height: 0), fixtures: GalleryFixtures.composer,
          setup: { _ in GalleryFixtures.saveCodeDraft() }
        ) {
          ChatInputView(agentId: GalleryFixtures.codeDraftAgent).padding(.vertical, 12)
        },
        // A running agent's foot: its runner's mark and model in one pill.
        GalleryStory(
          "composer/model-pill", size: CGSize(width: 760, height: 0),
          fixtures: GalleryFixtures.transcript(.idle).merging(GalleryFixtures.composer) { a, _ in a },
          setup: { await GalleryFixtures.loadModelPill($0.host) }
        ) {
          ChatInputView(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            .padding(.vertical, 12)
        },
        // An agent running on Work while the computer's default is Personal; then a start composer.
        GalleryStory(
          "composer/account-menu/running", size: CGSize(width: 520, height: 0),
          fixtures: GalleryFixtures.transcript(.idle, runningOn: "work"), setup: { await loadAccountMenu($0.host) }
        ) { AccountMenuStory(starts: false) },
        GalleryStory(
          "composer/account-menu/start", size: CGSize(width: 520, height: 0),
          fixtures: GalleryFixtures.transcript(.idle), setup: { await loadAccountMenu($0.host) }
        ) { AccountMenuStory(starts: true) },
        GalleryStory(
          "composer/overflow", size: CGSize(width: 760, height: 0),
          fixtures: GalleryFixtures.transcript(.idle, runningOn: "work"), setup: { await loadAccountMenu($0.host) }
        ) {
          ChatInputView(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            .padding(.vertical, 12)
        },
        // Due after the fifth good turn: the ask above an idle agent's composer.
        GalleryStory(
          "composer/star-prompt", size: CGSize(width: 760, height: 0), fixtures: GalleryFixtures.starPrompt,
          setup: { await loadStarPrompt($0.host) }
        ) {
          ChatInputView(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            .padding(.vertical, 12)
        },
        GalleryStory("composer/star-prompt/states", size: CGSize(width: 760, height: 0)) { StarPromptStatesStory() },
        GalleryStory(
          "composer/usage-limits", size: CGSize(width: 760, height: 0),
          fixtures: GalleryFixtures.composer.merging(GalleryFixtures.usage) { $1 },
          setup: { await $0.host.loadUsageLimits() }
        ) { UsageLimitsComposerStory() },
      ]
    }

    static let mentionFiles = [
      "docs/review-guide.md", "src/review/ReviewQueue.swift", "src/review/ReviewRow.swift", "README.md",
      "scripts/release.ts",
    ]

    private static func stoppedStory(_ id: String, _ kind: GalleryFixtures.StoppedAgentCase) -> GalleryStory {
      GalleryStory(
        id, size: CGSize(width: 760, height: 0), fixtures: GalleryFixtures.stoppedAgent(kind),
        setup: { await $0.host.loadAgentStatus(agentId: GalleryFixtures.transcriptAgent) }
      ) {
        ChatInputView(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
          .environment(\.startNewAgent, StartNewAgentAction { _ in })
          .padding(.vertical, 12)
      }
    }

    private static func loadStarPrompt(_ host: HostStore) async {
      await host.loadAgentStatus(agentId: GalleryFixtures.transcriptAgent)
      await host.loadStarPrompt()
    }

    private static func loadAccountMenu(_ host: HostStore) async {
      let agent = GalleryFixtures.transcriptAgent
      await host.loadAgentStatus(agentId: agent)
      await host.loadCapabilities(agentId: agent)
      await host.loadTranscript(agentId: agent)
      await host.refreshClaudeAccounts()
    }

    private static let handoffAccounts: [ArgusProtocol.LimitHandoffAccount] = try! ProtocolCodec.decoder.decode(
      [ArgusProtocol.LimitHandoffAccount].self,
      from: Data(
        """
        [{"account_id":"work","label":"Work","detail":"team","children":2,
          "usage":{"id":"weekly","kind":"weekly","label":"Weekly","used_percent":68,"resets_at":\(
            (Date().timeIntervalSince1970 + 2 * 86400 + 18 * 3600) * 1000)}},
         {"account_id":"side","label":"Side projects","detail":"max","children":2,
          "usage":{"id":"five_hour","kind":"five_hour","label":"5-hour","used_percent":12}}]
        """.utf8))

    /// Every built-in runner plus a gateway of the user's, half of their CLIs missing.
    private static let runners = GalleryFixtures.withRunnerIcons(runnersWithoutIcons)

    private static let runnersWithoutIcons = """
      {"runners":[
      {"id":"claude-code","display_name":"Claude Code","is_custom":false,"models":[],"available":true,
       "reported_models":\(GalleryJSON.encode(GalleryFixtures.models))},
      {"id":"codex","display_name":"Codex","is_custom":false,"models":[],"available":false,
       "unavailable_reason":"Codex CLI (`codex`) not found on PATH. Install it with `npm install -g @openai/codex` and run `codex login`."},
      {"id":"gemini","display_name":"Gemini CLI","is_custom":false,"models":[],"available":true,
       "reported_models":\(GalleryJSON.encode(GalleryFixtures.geminiModels))},
      {"id":"antigravity","display_name":"Antigravity","is_custom":false,"models":[],"available":false,
       "unavailable_reason":"Antigravity isn't installed. Install the Antigravity CLI (`agy`, 1.5 or newer) from antigravity.google."},
      {"id":"kiro","display_name":"Kiro","is_custom":false,"models":[],"available":false,
       "unavailable_reason":"Kiro isn't installed. Install Kiro CLI with `curl -fsSL https://cli.kiro.dev/install | bash`."},
      {"id":"opencode","display_name":"OpenCode","is_custom":false,"models":[],"available":true},
      {"id":"cursor","display_name":"Cursor","is_custom":false,"models":[],"available":true},
      {"id":"grok","display_name":"Grok Build","is_custom":false,"models":[],"available":false,
       "unavailable_reason":"Grok Build isn't installed. Install it with `npm install -g @xai-official/grok`."},
      {"id":"fx","display_name":"fx","is_custom":false,"models":[],"available":false,
       "unavailable_reason":"fx isn't installed. Install it with `curl -fsSL https://fx.sh/setup.sh | bash`."},
      {"id":"custom:gateway","display_name":"Team gateway","is_custom":true,"models":[],"available":true}
      ]}
      """

    /// The runner-and-model menu, drawn open on the default runner.
    private struct RunnerMenuStory: View {
      var query = ""
      @Environment(HostStore.self) private var host

      var body: some View {
        let composer = ComposerModel(
          agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession, host: host,
          starter: ComposerStarter(defaultMode: "auto", offersCompare: true) { _ in true }, style: .desktop)
        let _ = composer.pickerQuery = query
        let _ = composer.setEffort("high")
        ChromeMenuSurface(edge: .above) {
          ComposerModelMenu.entries(composer, runnerSetup: RunnerSetupAction { _ in })
        }
        .padding(12)
      }
    }

    /// The ⋮ pill's menu, drawn open on its Account submenu.
    private struct AccountMenuStory: View {
      let starts: Bool
      @Environment(HostStore.self) private var host

      var body: some View {
        let composer = ComposerModel(
          agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession, host: host,
          starter: starts ? ComposerStarter(defaultMode: "auto") { _ in true } : nil, style: .desktop)
        ChromeMenuSurface(openSubmenu: 0, edge: .above) { ComposerOverflowMenu.entries(composer) }
          .padding(12)
      }
    }

    private static var browser: PickedElement {
      PickedElement(
        source: .browser, title: "SaveButton · button.btn.primary", context: "", crop: crop(width: 240, height: 70))
    }

    private static var browserNoReact: PickedElement {
      PickedElement(source: .browser, title: "nav#main-navigation.sidebar", context: "", crop: crop(width: 120, height: 400))
    }

    private static var device: PickedElement {
      PickedElement(source: .device, title: "UIButton \"checkout\"", context: "", crop: crop(width: 300, height: 100))
    }

    private static func noted(_ element: PickedElement, _ note: String) -> PickedElement {
      var element = element
      element.note = note
      return element
    }

    private static var deviceNoCrop: PickedElement {
      PickedElement(source: .device, title: "RCTViewComponentView", context: "", crop: nil)
    }

    /// The image editor in each tool, cropped, with marks the crop cut off, and on a grabbed video frame.
    private static var editorStories: [GalleryStory] {
      let size = CGSize(width: 1000, height: 660)
      let tools: [(String, ImageEditorModel.Tool, ImageEdits)] = [
        ("composer/image-editor", .pin, ImageEditorFixtures.everything),
        ("composer/image-editor/empty", .pin, ImageEdits()),
        ("composer/image-editor/box", .box, ImageEditorFixtures.everything),
        ("composer/image-editor/arrow", .arrow, ImageEditorFixtures.everything),
        ("composer/image-editor/draw", .draw, ImageEditorFixtures.everything),
        ("composer/image-editor/redact", .redact, ImageEditorFixtures.everything),
        ("composer/image-editor/crop", .crop, ImageEditorFixtures.cropped),
        ("composer/image-editor/cropped", .pin, ImageEditorFixtures.cropped),
        ("composer/image-editor/cut-marks", .crop, ImageEditorFixtures.cutMarks),
      ]
      return tools.map { id, tool, edits in
        GalleryStory(id, size: size) {
          if let image = ImageEditorFixtures.edited(edits) {
            ImageEditorSheet(image: image, tool: tool) { _ in }.sheetSurface()
          }
        }
      } + [
        // A frame grabbed from a linked video: titled for the frame, with its video and time.
        GalleryStory("composer/image-editor/video-frame", size: size) {
          if let frame = videoFrame { ImageEditorSheet(image: frame, tool: .pin) { _ in }.sheetSurface() }
        }
      ]
    }

    private static var videoFrame: PendingImage? {
      ImageEditorFixtures.edited(
        ImageEdits(marks: [ImageMark(kind: .pin, x: 0.5, y: 0.4, note: "The cards flicker white for a frame here")]),
        source: VideoFrame.label(name: "simulator-recording.mp4", seconds: 7.3))
    }

    private static var annotatedImages: [PendingImage] {
      var turned = ImageEditorFixtures.cropped
      turned.rotateLeft()
      return [
        ImageEditorFixtures.edited(), ImageEditorFixtures.edited(turned), ImageEditorFixtures.screenshot(),
      ].compactMap(\.self)
    }

    /// A flat placeholder picture standing in for a screenshot crop.
    private static func crop(width: Int, height: Int) -> RemoteImageAttachment? {
      let image = NSImage(size: NSSize(width: width, height: height), flipped: false) { rect in
        NSColor.systemBlue.setFill()
        NSBezierPath(roundedRect: rect.insetBy(dx: 8, dy: 8), xRadius: 6, yRadius: 6).fill()
        return true
      }
      guard let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
        let png = rep.representation(using: .png, properties: [:])
      else { return nil }
      return RemoteImageAttachment(data: png.base64EncodedString(), mediaType: "image/png")
    }
  }

  /// The mic in each phase, and the banner a refused microphone leaves above the composer.
  private struct DictationStory: View {
    @Environment(\.theme) private var theme
    let size: CGFloat
    private let phases: [(String, DictationPhase)] = [
      ("Idle", .idle), ("Getting ready", .starting), ("Listening", .listening), ("Finishing", .finishing),
    ]

    var body: some View {
      VStack(alignment: .leading, spacing: 12) {
        Banner(text: DictationError.microphoneDenied.errorDescription ?? "", actionLabel: "Dismiss") {}
        ForEach(phases, id: \.0) { name, phase in
          HStack(spacing: 10) {
            DictationButton(phase: phase, size: size) {}
            Text(name).font(.scaled(size: 13)).foregroundStyle(theme.textSecondary)
          }
        }
        HStack(spacing: 10) {
          DictationButton(phase: .idle, size: size) {}.disabled(true)
          Text("Agent not running").font(.scaled(size: 13)).foregroundStyle(theme.textSecondary)
        }
        ForEach([("Voice mode off", false, false), ("Voice mode on", true, false), ("Reading a reply", true, true)], id: \.0) {
          name, isOn, speaking in
          HStack(spacing: 10) {
            VoiceModeButton(isOn: isOn, speaking: speaking, size: size) {}
            Text(name).font(.scaled(size: 13)).foregroundStyle(theme.textSecondary)
          }
        }
      }
      .padding(16)
    }
  }

  /// `/usage-limits`' panel over the chat composer, as it opens for a Claude Code agent.
  private struct UsageLimitsComposerStory: View {
    @Environment(HostStore.self) private var host

    var body: some View {
      VStack(spacing: 6) {
        ComposerUsageLimitsPanel(groups: UsageLimitFormat.groups(host.usageLimits, runner: "claude-code")) {}
          .readingColumn()
        ChatInputView(agentId: "a1")
      }
      .padding(.top, 12)
    }
  }
  /// Notes edit in place, as in the composer.
  private struct PickedNotesStory: View {
    @State var elements: [PickedElement]

    var body: some View {
      AttachmentStrip(
        images: [], elements: elements, removeElement: { id in elements.removeAll { $0.id == id } },
        setNote: { id, note in
          if let index = elements.firstIndex(where: { $0.id == id }) { elements[index].note = note }
        },
        remove: { _ in }
      )
    }
  }
  /// Starring with the host's `gh` login, then the thank-you it leaves behind.
  private struct StarPromptStatesStory: View {
    var body: some View {
      VStack(spacing: 12) {
        StarPromptCard(phase: .starring, onStar: {}, onDismiss: {})
        StarPromptCard(phase: .thanked, onStar: {}, onDismiss: {})
      }
      .padding(12)
    }
  }
#endif
