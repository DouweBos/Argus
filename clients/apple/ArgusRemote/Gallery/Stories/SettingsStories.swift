#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// Settings, its pages and its Account page in each state, the Mac's ids.
  enum SettingsStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("settings/window", fixtures: GalleryFixtures.deviceHosts, setup: connect) {
          SettingsView()
        },
        GalleryStory("settings/appearance") { AppearanceSettingsPage() },
        GalleryStory("settings/name") { NameSettingsPage() },
        GalleryStory("settings/alerts") { AlertsSettingsPage() },
        // The common split: the Mac gets everything, this phone only what waits on you.
        GalleryStory("settings/alerts/needs-you-only", setup: { stage in stage.app.alertFinished = false }) {
          AlertsSettingsPage()
        },
        GalleryStory("settings/voice") { VoiceSettingsPage() },
        GalleryStory("settings/privacy") { PrivacySettingsPage() },
        GalleryStory("settings/connection", fixtures: GalleryFixtures.deviceHosts, setup: connect) { ConnectionSettingsPage() },
        GalleryStory("settings/agents") { AgentsSettingsPage() },
        GalleryStory(
          "settings/worktrees", fixtures: GalleryFixtures.worktreeCleanup.merging(GalleryFixtures.diskUsage) { $1 },
          setup: connect
        ) {
          WorktreesSettingsPage()
        },
        GalleryStory("settings/worktrees/disk", fixtures: GalleryFixtures.diskUsage, setup: connect) {
          DiskStory(expanded: [.freeSlots, .derivedData])
        },
        GalleryStory("settings/worktrees/disk-empty", fixtures: GalleryFixtures.diskUsageEmpty, setup: connect) {
          DiskStory(expanded: [])
        },
        GalleryStory("settings/device-hosts", fixtures: GalleryFixtures.deviceHosts, setup: connect) {
          DeviceHostsSettingsPage()
        },
        GalleryStory("settings/accounts", fixtures: GalleryFixtures.runnerAccounts) { ClaudeAccountsView() },
        GalleryStory("settings/runner-registry", fixtures: GalleryFixtures.runnerRegistry) { RunnerRegistryScreen() },
        GalleryStory("settings/computer", fixtures: computerFixtures, setup: connect) { ComputerStory() },
        slack("connected", GalleryFixtures.slackConnected),
        slack("two-workspaces", GalleryFixtures.slackTwoWorkspaces),
        slack("needs-update", GalleryFixtures.slackNeedsUpdate),
        slack("claim", GalleryFixtures.slackClaimPending),
        slack("not-connected", GalleryFixtures.slackNotConnected),
        integration(.linear, "connected"),
        integration(.figma, "not-connected"),
        GalleryStory(
          "settings/integrations/linear/needs-reauth",
          fixtures: GalleryFixtures.deviceHosts.merging(GalleryFixtures.integrationNeedsReauth) { $1 }, setup: connect
        ) { IntegrationView(kind: .linear) },
        account("signed-in", GalleryAccount(selfKind: "ios")),
        account("signed-out", GalleryAccount(phase: .signedOut, selfKind: "ios")),
        account(
          "removed", GalleryAccount(phase: .signedOut, selfKind: "ios", error: "This device was removed from your account.", removed: true)),
        account("sign-in-needed", GalleryAccount(selfKind: "ios", signInNeeded: .reset)),
        account("awaiting-approval", GalleryAccount(phase: .awaitingApproval, selfKind: "ios")),
        GalleryStory(
          "settings/account/waiting-for-computer",
          setup: { stage in
            stage.app.account.galleryFill(
              GalleryAccount(selfKind: "ios", link: .awaitingSubject(hostName: "Alex's MacBook Air", app: "Proteus runner")))
          }
        ) { AddComputerView() },
        approval("approve-runner", .confirm(sas: "482913", name: "Alex's MacBook Air", role: .host, app: "Proteus runner")),
        approval("approve-runner-waiting", .awaitingSubject(name: "Alex's MacBook Air", app: "Proteus runner")),
      ]
    }

    /// Signed in, with the account's studio Mac as the connected computer.
    @MainActor private static func connect(_ stage: GalleryStage) async {
      stage.app.account.galleryFill(GalleryAccount(selfKind: "ios"))
      stage.app.accountHosts = stage.app.account.hostIdentities
      let studio = stage.app.accountHosts.first { $0.label.contains("Studio") } ?? stage.app.accountHosts.first
      stage.app.identity = studio
      stage.app.activeHostId = studio?.deviceId
      await stage.host.refreshDeviceHosts()
    }

    private static var computerFixtures: [String: String] {
      GalleryFixtures.deviceHosts.merging(GalleryFixtures.slackConnected) { $1 }
    }

    /// The Slack screen in one of its states; the Mac's ids.
    private static func slack(_ state: String, _ fixtures: [String: String]) -> GalleryStory {
      GalleryStory(
        "settings/integrations/slack/\(state)", fixtures: GalleryFixtures.deviceHosts.merging(fixtures) { $1 },
        setup: connect
      ) { IntegrationView(kind: .slack) }
    }

    /// Linear connected and Figma not, as the Slack fixtures have them.
    private static func integration(_ kind: IntegrationKind, _ state: String) -> GalleryStory {
      GalleryStory(
        "settings/integrations/\(kind.rawValue)/\(state)",
        fixtures: GalleryFixtures.deviceHosts.merging(GalleryFixtures.slackConnected) { $1 }, setup: connect
      ) { IntegrationView(kind: kind) }
    }

    private static func account(_ state: String, _ fixture: GalleryAccount) -> GalleryStory {
      GalleryStory("settings/account/\(state)", setup: { stage in stage.app.account.galleryFill(fixture) }) {
        AccountView()
      }
    }

    /// Approving a Proteus runner from the requests list: its code, then waiting on it.
    private static func approval(_ state: String, _ flow: ApprovalFlow) -> GalleryStory {
      GalleryStory(
        "settings/account/\(state)",
        setup: { stage in stage.app.account.galleryFill(GalleryAccount(selfKind: "ios", approval: flow)) }
      ) { ApproveJoinView(request: GalleryFixtures.accountRunnerRequest) }
    }
  }

  /// The connected computer's own page.
  private struct ComputerStory: View {
    @Environment(AppStore.self) private var app

    var body: some View {
      ComputerView(deviceId: app.activeHostId ?? "")
    }
  }

  /// The Disk groups alone, loaded from fixtures, with some categories opened; the Mac's ids.
  private struct DiskStory: View {
    @Environment(HostStore.self) private var host
    let expanded: Set<ArgusProtocol.DiskCategory>
    @State private var disk: DiskUsageModel?

    var body: some View {
      SettingsPage {
        if let disk { DiskCleanupSettings(model: disk, expanded: expanded) }
      }
      .task {
        let next = DiskUsageModel(host: host)
        await next.load()
        disk = next
      }
    }
  }
#endif
