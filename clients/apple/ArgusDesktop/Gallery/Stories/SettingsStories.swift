#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// The Settings window, its Accounts page, its Argus Account page in each state, and the custom runner editor.
  enum SettingsStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("settings/window", size: CGSize(width: 960, height: 680), setup: { stage in
          stage.model.settingsTab = .appearance
          stage.model.account.galleryFill(GalleryAccount(selfKind: "mac"))
        }) {
          SettingsWindow()
        },
        GalleryStory("settings/appearance", size: page) { AppearanceSettingsTab() },
        GalleryStory("settings/general", size: CGSize(width: 760, height: 900)) { GeneralStage() },
        GalleryStory("settings/keyboard", size: CGSize(width: 760, height: 1500)) { KeyboardSettingsTab(prefs: keyboardPrefs) },
        GalleryStory(
          "settings/worktrees", size: CGSize(width: 760, height: 1760),
          fixtures: GalleryFixtures.worktreeCleanup.merging(GalleryFixtures.diskUsage) { $1 }
        ) {
          WorktreesSettingsTab().environment(HostSettingsModel())
        },
        GalleryStory("settings/worktrees/disk", size: CGSize(width: 760, height: 1040), fixtures: GalleryFixtures.diskUsage) {
          DiskStage(expanded: [.freeSlots, .derivedData])
        },
        GalleryStory("settings/worktrees/disk-empty", size: CGSize(width: 760, height: 520), fixtures: GalleryFixtures.diskUsageEmpty) {
          DiskStage(expanded: [])
        },
        GalleryStory("settings/accounts", size: CGSize(width: 760, height: 1000), fixtures: GalleryFixtures.runnerAccounts) {
          AccountsSettingsTab().environment(HostSettingsModel())
        },
        GalleryStory("settings/runner-registry", size: CGSize(width: 760, height: 1500), fixtures: GalleryFixtures.runnerRegistry) {
          RunnerRegistryView()
        },
        GalleryStory("settings/runner-registry/added", size: CGSize(width: 760, height: 420), fixtures: GalleryFixtures.runnerRegistry) {
          SettingsPage { RunnerRegistrySection() }
        },
        GalleryStory("settings/agents", size: CGSize(width: 760, height: 1000), fixtures: GalleryFixtures.runnerAccounts) {
          AgentsStage()
        },
        GalleryStory("settings/device-hosts", size: CGSize(width: 760, height: 560)) {
          DeviceHostsStage()
        },
        GalleryStory("settings/voice", size: CGSize(width: 760, height: 520)) {
          SettingsPage { VoiceSettingsGroup() }
        },
        GalleryStory("settings/drafted-messages/conventions", size: CGSize(width: 760, height: 300)) {
          DraftedMessagesStage(style: .conventions)
        },
        GalleryStory("settings/drafted-messages/custom", size: CGSize(width: 760, height: 420)) {
          DraftedMessagesStage(style: .custom)
        },
        GalleryStory("settings/usage-model-filter", size: CGSize(width: 760, height: 620)) {
          UsageModelFilterStory()
        },
        account("signed-in", GalleryAccount(selfKind: "mac")),
        account("host-elsewhere", GalleryAccount(selfKind: "mac", hostElsewhere: true)),
        account("signed-out", GalleryAccount(phase: .signedOut, selfKind: "mac")),
        account(
          "removed", GalleryAccount(phase: .signedOut, selfKind: "mac", error: "This device was removed from your account.", removed: true)),
        account("sign-in-needed", GalleryAccount(selfKind: "mac", signInNeeded: .reset)),
        account("awaiting-approval", GalleryAccount(phase: .awaitingApproval, selfKind: "mac")),
        account(
          "waiting-for-computer",
          GalleryAccount(selfKind: "mac", link: .awaitingSubject(hostName: "Alex's MacBook Air", app: "Proteus runner"))),
        approval("approve-runner", .confirm(sas: "482913", name: "Alex's MacBook Air", role: .host, app: "Proteus runner")),
        approval("approve-runner-waiting", .awaitingSubject(name: "Alex's MacBook Air", app: "Proteus runner")),
        slack("connected", GalleryFixtures.slackConnected),
        slack("two-workspaces", GalleryFixtures.slackTwoWorkspaces),
        slack("needs-update", GalleryFixtures.slackNeedsUpdate),
        slack("disconnected", GalleryFixtures.slackDisconnected),
        slack("claim", GalleryFixtures.slackClaimPending),
        slack("not-connected", GalleryFixtures.slackNotConnected),
        slack("app-created", GalleryFixtures.slackAppCreated),
        customRunner("acp-agent", acpDraft),
        customRunner("gateway", gatewayDraft),
        GalleryStory("settings/remote/mcp-clients", size: CGSize(width: 760, height: 560)) {
          SettingsPage {
            RemoteMcpSection(
              status: mcpStatus, busy: false, setEnabled: { _ in }, decide: { _, _ in },
              setAccess: { _, _ in }, revoke: { _ in })
          }
        },
        projectSheet("mac-only", repoFile: false, section: .setup),
        projectSheet("layered", repoFile: true, section: .setup),
        projectSheet("overridden", repoFile: true, section: .run),
        projectSheet("teardown", repoFile: true, section: .teardown),
        projectSheet("worktree-pool", repoFile: true, section: .worktreePool),
        projectSheet("disk-cleanup", repoFile: true, section: .diskCleanup),
        projectSheet("branch-protection", repoFile: true, section: .branchProtection),
        projectSheet("agent", repoFile: true, section: .agent),
        projectSheet("icon", repoFile: true, section: .icon),
      ]
    }

    /// A project's config: setup from the checked-in `.argus.json`, run commands changed on this Mac.
    private static func projectSheet(
      _ state: String, repoFile: Bool, section: ProjectSettingsSection
    ) -> GalleryStory {
      let root = "/Users/sam/Projects/storefront"
      return GalleryStory("project-settings/sheet/\(state)", size: CGSize(width: 920, height: 660)) {
        let settings = ProjectSettingsModel(repoRoot: root)
        settings.galleryFill(
          .init(
            config: projectConfig,
            repoFile: repoFile,
            repoKeys: repoFile ? ["setup", "teardown", "run", "protected_branches"] : [],
            hostKeys: repoFile ? ["run", "browser_url"] : Array(projectConfig.keys)),
          branchPrefix: "sam/")
        return ProjectSettingsSheet(repoRoot: root, settings: settings, section: section)
      }
    }

    private static let projectConfig: [String: JSONValue] = [
      "icon": .string("assets/app-icons/AppIconBlue.png"),
      "setup": .object([
        "copy": .array([.string("node_modules"), .string("ios/Pods")]),
        "symlink": .array([.string(".env.local")]),
        "commands": .array([.string("pnpm install --frozen-lockfile"), .string("docker compose up -d")]),
      ]),
      "teardown": .object([
        "commands": .array([.string("docker compose down -v"), .string("dropdb --if-exists storefront_$ARGUS_SLOT")])
      ]),
      "run": .array([
        .object(["title": .string("Web"), "command": .string("pnpm dev"), "restartOnRerun": .bool(true)]),
        .object(["title": .string("iOS"), "command": .string("pnpm ios"), "requires": .array([.string("Web")])]),
        .object(["title": .string("Storybook"), "command": .string("pnpm storybook")]),
      ]),
      "browser_url": .string("http://localhost:3000"),
      "worktree_pool": .object(["keep": .array([.string("node_modules"), .string("ios/Pods"), .string(".build")])]),
      "disk_cleanup": .object([
        "disposable": .array([
          .object(["glob": .string("*.profraw"), "older_than_days": .number(7)]),
          .object(["glob": .string("coverage/")]),
          .object(["glob": .string("ios/build/"), "older_than_days": .number(14)]),
        ])
      ]),
      "protected_branches": .array([.string("main"), .string("release")]),
      "protect_default_branch": .bool(true),
      "new_agent_workspace": .string("worktree"),
    ]

    private static let acpDraft = CustomRunnerDraft(
      runnerId: "custom:vibe", displayName: "Mistral Vibe", baseRunnerId: CustomRunnerDraft.acpBaseId,
      env: ["MISTRAL_API_KEY": "0000"], models: [],
      defaultModel: nil,
      acp: .init(
        command: "vibe-acp", args: [], installHint: "Install it with `uv tool install mistral-vibe`.",
        loginHint: "Run `vibe` in a terminal once to sign in."))

    private static let gatewayDraft = CustomRunnerDraft(
      runnerId: "custom:apex", displayName: "Apex", baseRunnerId: "claude-code",
      env: ["ANTHROPIC_BASE_URL": "https://api.callstack.ai", "ANTHROPIC_AUTH_TOKEN": "sk-0000"],
      models: [.init(id: "callstack/Apex", displayName: "Apex")], defaultModel: "callstack/Apex")

    private static let baseRunners: [ArgusProtocol.RegisteredRunner] = [
      ("claude-code", "Claude Code"), ("codex", "Codex"), ("gemini", "Gemini CLI"), ("opencode", "OpenCode"),
    ].map { id, name in
      .init(
        id: id, displayName: name,
        capabilities: .init(
          supportsMcp: true, supportsTranscriptFork: true, supportsSetModel: true,
          supportsSetPermissionMode: true, supportsSetEffort: true, supportsInterrupt: true,
          supportsSideQuestion: true),
        isCustom: false, models: [], icon: GalleryFixtures.runnerIcon(id))
    }

    private static func customRunner(_ state: String, _ draft: CustomRunnerDraft) -> GalleryStory {
      GalleryStory("settings/custom-runner/\(state)", size: CGSize(width: 760, height: 560)) {
        CustomRunnerEditorStage(draft: draft, baseRunners: baseRunners)
      }
    }

    private static let page = CGSize(width: 760, height: 900)

    /// Settings → Integrations with Slack in one of its states.
    private static func slack(_ state: String, _ fixtures: [String: String]) -> GalleryStory {
      GalleryStory("settings/integrations/slack/\(state)", size: CGSize(width: 760, height: 1250), fixtures: fixtures) {
        IntegrationsStage()
      }
    }

    private struct IntegrationsStage: View {
      @State private var host = HostSettingsModel()

      var body: some View {
        IntegrationsSettingsTab()
          .environment(host)
          .onAppear { host.galleryFill(ArgusProtocol.AppSettings()) }
      }
    }

    /// One sign-in waiting, a connected supervised client, two idle ones.
    private static var mcpStatus: ArgusProtocol.RemoteStatus {
      let now = Date().timeIntervalSince1970 * 1000
      let hour = 3_600_000.0
      return .init(
        enabled: true,
        endpoints: [.init(kind: .cloudflare, url: "wss://sam-mbp.argus.houwert.dev", priority: 0)],
        publicUrl: "wss://sam-mbp.argus.houwert.dev",
        managedTunnel: .init(phase: .running, url: "wss://sam-mbp.argus.houwert.dev"),
        legacyTunnels: [], notifyWhenFocused: false, mcpClients: true,
        mcpGrants: [
          .init(grantId: "g1", clientName: "Claude Code", access: .control, createdAt: now - 26 * hour, lastUsedAt: now, connected: true),
          .init(grantId: "g2", clientName: "Codex", access: .monitor, createdAt: now - 72 * hour, lastUsedAt: now - 2 * hour, connected: false),
          .init(grantId: "g3", clientName: "Release bot", access: .admin, createdAt: now - 400 * hour, lastUsedAt: now - 75 * hour, connected: false),
        ],
        mcpRequests: [
          .init(requestId: "r1", clientName: "ChatGPT", requestedAccess: .monitor, matchCode: "482913", redirectHost: "chatgpt.com", createdAt: now)
        ],
        mcpUrls: ["https://sam-mbp.argus.houwert.dev/mcp", "http://127.0.0.1:47615/mcp"],
        devices: [], connectedDeviceIds: [])
    }

    /// Settings → Agents as a host answers it, the idle timeout set.
    /// Notifications with "finished" banners off, as someone watching the Mac's own windows might set it,
    /// and the usage warning moved down to 80%.
    /// Inbox moved onto New Session's ⌘N (a conflict), Push on ⌃⌘K, App Home on macOS's ⌘H.
    @MainActor private static var keyboardPrefs: AppPreferences {
      let suite = "argus-gallery-keyboard"
      let defaults = UserDefaults(suiteName: suite) ?? .standard
      defaults.removePersistentDomain(forName: suite)
      let prefs = AppPreferences(defaults: defaults)
      prefs.shortcutKeymap.bind(ShortcutCommand.inbox.id, to: KeyChord("n", .command))
      prefs.shortcutKeymap.bind(ShortcutCommand.git(.push).id, to: KeyChord("k", [.control, .command]))
      prefs.shortcutKeymap.bind(ShortcutCommand.home.id, to: KeyChord("h", .command))
      return prefs
    }

    private struct GeneralStage: View {
      @State private var host = HostSettingsModel()

      var body: some View {
        GeneralSettingsTab()
          .environment(host)
          .onAppear { host.galleryFill(.init(notifyNeedsYou: true, notifyFinished: false, usageWarningPercent: 80)) }
      }
    }

    /// Two Macs and a Linux box for Android, one of them unreachable.
    private struct DeviceHostsStage: View {
      var body: some View {
        SettingsPage {
          DeviceHostsSection(hosts: [
            .init(id: "rh0a1b2c3d", label: "Studio Mac mini", status: .connected, target: "studio"),
            .init(
              id: "rh5c2e9a10", identityFile: "/Users/dev/.ssh/buildbox", label: "Linux build box", port: 2222,
              status: .connected, target: "dev@buildbox.lan"),
            .init(
              error: "Couldn't reach the host over SSH.", id: "rh9f8e7d6c", label: "lab-mac-pro-simulator-farm.local",
              status: .unreachable, target: "lab-mac-pro"),
          ])
        }
        .environment(HostSettingsModel())
      }
    }

    private struct AgentsStage: View {
      @State private var host = HostSettingsModel()

      var body: some View {
        AgentsSettingsTab()
          .environment(host)
          .onAppear { host.galleryFill(.init(warmAgents: 1, agentIdleTimeoutMinutes: 60, quitWithAgentsRunning: .keep)) }
      }
    }

    private struct DraftedMessagesStage: View {
      @State private var host = HostSettingsModel()
      let style: ArgusProtocol.AppSettingsCommitMessageStyle

      var body: some View {
        SettingsPage { CommitMessageStyleSection() }
          .environment(host)
          .onAppear {
            host.galleryFill(
              .init(
                commitMessageStyle: style,
                commitMessageInstructions: "Conventional Commits with a scope, imperative mood, no body."))
          }
      }
    }

    /// Settings → Agents' Usage lists: one rule counted only, two left out.
    private struct UsageModelFilterStory: View {
      @State private var host = HostSettingsModel()

      var body: some View {
        SettingsPage { UsageModelFilterSection() }
          .environment(host)
          .onAppear {
            let rule = ArgusProtocol.UsageModelRule.init(runner:model:)
            host.galleryFill(
              ArgusProtocol.AppSettings(
                usageModelFilter: .init(
                  include: [],
                  exclude: [rule(nil, "claude-haiku-4-5"), rule("codex", "gpt-5.5-codex-mini")])),
              runners: [("claude-code", "Claude Code"), ("codex", "Codex"), ("opencode", "OpenCode")].map {
                ArgusProtocol.RegisteredRunner(
                  id: $0.0, displayName: $0.1,
                  capabilities: .init(
                    supportsMcp: true, supportsTranscriptFork: false, supportsSetModel: true,
                    supportsSetPermissionMode: true, supportsSetEffort: false, supportsInterrupt: true,
                    supportsSideQuestion: false),
                  isCustom: false, models: [])
              })
          }
      }
    }

    private static func account(_ state: String, _ fixture: GalleryAccount) -> GalleryStory {
      GalleryStory(
        "settings/account/\(state)", size: CGSize(width: 760, height: 1400),
        setup: { stage in stage.model.account.galleryFill(fixture) }
      ) {
        AccountSettingsTab()
      }
    }

    /// Approving a Proteus runner from the requests list: its code, then waiting on it.
    private static func approval(_ state: String, _ flow: ApprovalFlow) -> GalleryStory {
      GalleryStory(
        "settings/account/\(state)", size: CGSize(width: 440, height: 220),
        setup: { stage in stage.model.account.galleryFill(GalleryAccount(selfKind: "mac", approval: flow)) }
      ) {
        AccountApprovalPanel(request: GalleryFixtures.accountRunnerRequest)
      }
    }
  }

  private struct CustomRunnerEditorStage: View {
    @State var draft: CustomRunnerDraft
    let baseRunners: [ArgusProtocol.RegisteredRunner]

    var body: some View {
      Form {
        CustomRunnerEditor(
          draft: $draft, baseRunners: baseRunners, saving: false, error: nil, onSave: {}, onDelete: {})
      }
      .formStyle(.grouped)
    }
  }

  /// The Disk groups alone, loaded from fixtures, with some categories opened.
  private struct DiskStage: View {
    @Environment(DesktopModel.self) private var model
    let expanded: Set<ArgusProtocol.DiskCategory>
    @State private var disk: DiskUsageModel?

    var body: some View {
      SettingsPage {
        if let disk { DiskCleanupSettings(model: disk, expanded: expanded) }
      }
      .task {
        let next = DiskUsageModel(host: model.store)
        await next.load()
        disk = next
      }
    }
  }
#endif
