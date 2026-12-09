#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  enum ComposerStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("composer/start", fixtures: GalleryFixtures.composer) {
          AgentStartPane(
            repoRoot: "/Users/dev/Projects/Argus", sessionId: nil, workspace: .worktree, picksProject: true
          ) { _, _ in }
          .navigationTitle("New Session")
          .inlineNavigationTitle()
        },
        GalleryStory(
          "sessions/start-from-issue",
          fixtures: GalleryFixtures.composer.merging(GalleryFixtures.homeWithLinear) { old, _ in old }
        ) {
          AgentStartPane(
            repoRoot: "/Users/dev/Projects/Argus", sessionId: nil, workspace: .worktree,
            issues: [.linear(GalleryFixtures.linearIssue), .github(GalleryFixtures.githubIssue)], picksProject: true
          ) { _, _ in }
          .navigationTitle("New Session")
          .inlineNavigationTitle()
        },
        GalleryStory(
          "sessions/issue-picker-github",
          fixtures: GalleryFixtures.homeWithLinear, setup: { await GalleryFixtures.loadIssueSources($0.host) }
        ) {
          IssuePickerSheet(
            selection: .constant([.github(GalleryFixtures.githubIssue)]), repoRoot: GalleryFixtures.argusRoot,
            source: .github)
        },
        GalleryStory("composer/dictation") { DictationStory(size: 34) },
        // A running agent's foot: its runner's mark and model in one pill.
        GalleryStory(
          "composer/model-pill", fixtures: GalleryFixtures.transcript(.idle).merging(GalleryFixtures.composer) { a, _ in a },
          setup: { await GalleryFixtures.loadModelPill($0.host) }
        ) {
          ChatInputView(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            .padding(12)
        },
        // The runner-and-model sheet: runner marks as tabs (a missing CLI dimmed), the models, effort.
        GalleryStory(
          "composer/start/runner-menu", fixtures: GalleryFixtures.composer, setup: { await $0.host.loadRunners() }
        ) { RunnerSheetStory() },
        // A message links two other projects: the offer to give the session a worktree of each.
        GalleryStory(
          "composer/cross-project-offer", fixtures: GalleryFixtures.crossProjectOffer,
          setup: { await $0.host.loadSessions(repoRoot: GalleryFixtures.argusRoot) }
        ) {
          CrossProjectOffer(
            sessionId: GalleryFixtures.crossProjectOfferSession, linked: GalleryFixtures.crossProjectOfferLinked
          )
          .padding(16)
        },
        GalleryStory("composer/chat", fixtures: GalleryFixtures.composer) { ChatComposerStory() },
        // An agent that stopped on its own: Resume, Start New Agent when it never got going, and a full disk.
        stoppedStory("composer/stopped/resumable", .resumable),
        stoppedStory("composer/stopped/not-resumable", .notResumable),
        stoppedStory("composer/stopped/disk-full", .diskFull),
        // Due after the fifth good turn: the ask above an idle agent's composer.
        GalleryStory(
          "composer/star-prompt", fixtures: GalleryFixtures.starPrompt,
          setup: {
            await $0.host.loadAgentStatus(agentId: GalleryFixtures.transcriptAgent)
            await $0.host.loadStarPrompt()
          }
        ) {
          ChatComposerStory(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
        },
        GalleryStory("composer/star-prompt/states") {
          VStack(spacing: 12) {
            StarPromptCard(phase: .starring, onStar: {}, onDismiss: {})
            StarPromptCard(phase: .thanked, onStar: {}, onDismiss: {})
          }
          .padding(16)
        },
        // Two files on the computer and one still uploading.
        GalleryStory("composer/attachments") {
          PhoneAttachmentStrip(
            images: [],
            files: [
              PendingFile(name: "Q3 onboarding spec.pdf", size: 2_480_000, path: ".argus/attachments/a/spec.pdf"),
              PendingFile(name: "crash-log.txt", size: 18_400, path: ".argus/attachments/b/crash-log.txt"),
              PendingFile(name: "design-assets.zip", size: 6_900_000),
            ],
            onRemoveImage: { _ in }, onRemoveFile: { _ in }
          )
          .padding(16)
        },
        // An agent running on Work while the computer's default is Personal; then a start composer.
        GalleryStory(
          "composer/account-menu/running", fixtures: GalleryFixtures.transcript(.idle, runningOn: "work"),
          setup: { await loadAccountMenu($0.host) }
        ) { AccountMenuStory(starts: false) },
        GalleryStory(
          "composer/account-menu/start", fixtures: GalleryFixtures.transcript(.idle),
          setup: { await loadAccountMenu($0.host) }
        ) { AccountMenuStory(starts: true) },
        GalleryStory(
          "composer/overflow", fixtures: GalleryFixtures.transcript(.idle, runningOn: "work"),
          setup: { await loadAccountMenu($0.host) }
        ) {
          ChatComposerStory(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
        },
        GalleryStory(
          "composer/usage-limits", fixtures: GalleryFixtures.composer.merging(GalleryFixtures.usage) { $1 },
          setup: { await $0.host.loadUsageLimits() }
        ) { UsageLimitsComposerStory() },
      ]
    }

    private static func loadAccountMenu(_ host: HostStore) async {
      let agent = GalleryFixtures.transcriptAgent
      await host.loadAgentStatus(agentId: agent)
      await host.loadTranscript(agentId: agent)
      await host.refreshClaudeAccounts()
    }
  }

  /// The composer's account picker, as the phone's sheet shows it.
  private struct AccountMenuStory: View {
    let starts: Bool
    @Environment(HostStore.self) private var host

    var body: some View {
      PhoneComposerPickerSheet(
        composer: ComposerModel(
          agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession, host: host,
          starter: starts ? ComposerStarter(defaultMode: "auto") { _ in true } : nil, style: .phone),
        which: .account)
    }
  }

  /// `/usage-limits`' panel over the chat composer, as it opens for a Claude Code agent.
  private struct UsageLimitsComposerStory: View {
    @Environment(HostStore.self) private var host

    var body: some View {
      VStack(spacing: 0) {
        Spacer()
        ComposerUsageLimitsPanel(groups: UsageLimitFormat.groups(host.usageLimits, runner: "claude-code")) {}
          .padding(.horizontal, 10)
        ChatInputView(agentId: "a1")
      }
    }
  }

  /// The chat composer at the foot of an empty screen, as under a transcript.
  extension ComposerStories {
    fileprivate static func stoppedStory(_ id: String, _ kind: GalleryFixtures.StoppedAgentCase) -> GalleryStory {
      GalleryStory(
        id, fixtures: GalleryFixtures.stoppedAgent(kind),
        setup: { await $0.host.loadAgentStatus(agentId: GalleryFixtures.transcriptAgent) }
      ) {
        ChatComposerStory(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
          .environment(\.startNewAgent, StartNewAgentAction { _ in })
      }
    }
  }

  private struct ChatComposerStory: View {
    var agentId = "a1"
    var sessionId: String?

    var body: some View {
      VStack(spacing: 0) {
        Spacer()
        ChatInputView(agentId: agentId, sessionId: sessionId)
      }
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

  private struct RunnerSheetStory: View {
    @Environment(HostStore.self) private var host

    var body: some View {
      let composer = ComposerModel(
        agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession, host: host,
        starter: ComposerStarter(defaultMode: "auto", offersCompare: true) { _ in true }, style: .phone)
      let _ = composer.setEffort("high")
      PhoneModelPickerSheet(composer: composer)
    }
  }
#endif
