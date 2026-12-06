import ArgusCore
import ArgusUI
import SwiftUI

/// "Link this Mac with a code": when this Mac can't join the account itself,
/// its host links the way `argus-host login` does — it shows a code, you add
/// it on your phone, and both sides compare the 6-digit code.
struct MacHostLinkSection: View {
  @Environment(DesktopModel.self) private var model
  @Environment(\.theme) private var theme
  @State private var link = HostLinkModel(surface: .mac)

  var body: some View {
    SettingsGroup(
      "Link this Mac with a code",
      footer: "On your phone: Settings → Account → Add a computer, then type this code. Codes last 10 minutes."
    ) {
      if let reset = link.reset {
        SettingsError(
          text: "This account was reset\(reset.byName.map { " from “\($0)”" } ?? ""). Link this Mac's host again to keep reaching it.")
      }
      switch link.state {
      case .none, .idle:
        HStack {
          Text("Put this Mac's host on your account.").foregroundStyle(.secondary)
          Spacer()
          Button("Get a Code") { Task { await link.start(model.localBackend) } }
            .buttonStyle(.accent)
            .disabled(model.localBackend == nil)
        }
      case .awaitingClaim(let claim):
        HStack {
          Text(claim.userCode)
            .font(.scaled(size: 24, weight: .semibold, design: .monospaced))
            .textSelection(.enabled)
          Spacer()
          ProgressView().controlSize(.small)
          Button("Cancel") { Task { await link.cancel() } }.buttonStyle(.secondary)
        }
      case .awaitingFirst:
        HStack {
          Text("Your account is empty. Make this Mac the first on it?")
          Spacer()
          Button("Make It the First") { Task { await link.confirm(true) } }
            .buttonStyle(.accent)
          Button("Cancel") { Task { await link.cancel() } }.buttonStyle(.secondary)
        }
      case .awaitingSas(let sas):
        VStack(alignment: .leading, spacing: 8) {
          Text(
            "\(AccountMemberText.title(name: sas.approverName, app: sas.approverAppLabel)) is adding this Mac. Only confirm if it shows the same code:"
          )
            .foregroundStyle(.secondary)
          Text(AccountMemberText.groupedCode(sas.sas))
            .font(.scaled(size: 28, weight: .semibold, design: .monospaced))
          HStack {
            Button("Codes Match") { Task { await link.confirm(true) } }
              .buttonStyle(.accent)
            Button("They Don't Match", role: .destructive) { Task { await link.confirm(false) } }
              .buttonStyle(.secondary)
          }
        }
      case .awaitingApproval:
        HStack {
          ProgressView().controlSize(.small)
          Text("Waiting for your phone to finish").foregroundStyle(.secondary)
        }
      case .linked(let linked):
        Label(
          linked.resumed == true ? "Already linked to your account" : "This Mac's host is on your account.",
          systemImage: "checkmark.circle")
          .foregroundStyle(theme.success)
      case .error(let error):
        HStack {
          SettingsError(text: error.message)
          Spacer()
          Button("Try Again") { Task { await link.start(model.localBackend) } }
            .buttonStyle(.accent)
        }
      case .unknown:
        EmptyView()
      }
      SettingsError(text: link.failure)
    }
    .task { await link.load(model.localBackend) }
    .onDisappear { link.stopPolling() }
  }
}
