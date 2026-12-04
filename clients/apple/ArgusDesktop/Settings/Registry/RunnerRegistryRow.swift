import ArgusCore
import ArgusUI
import SwiftUI

/// One ACP Registry agent: what it is, its license and source, and the one
/// thing to do with it (Add, Update, Remove or Retry).
struct RunnerRegistryRow: View {
  @Environment(\.theme) private var theme
  @Environment(\.openURL) private var openURL
  let agent: ArgusProtocol.RunnerRegistryAgent
  let busy: Bool
  let perform: (RunnerRegistryAction) -> Void
  @State private var confirmingRemove = false

  var body: some View {
    HStack(alignment: .top, spacing: 12) {
      RunnerIcon(agent.mark, size: 18)
        .foregroundStyle(theme.textSecondary)
        .padding(.top, 1)
      VStack(alignment: .leading, spacing: 3) {
        HStack(spacing: 6) {
          Text(agent.name).font(.scaled(size: 13, weight: .medium)).foregroundStyle(theme.text)
          Text(agent.versionLabel).font(.scaled(.caption).monospacedDigit()).foregroundStyle(theme.textMuted)
          if agent.unverified {
            Badge(label: "Unverified", tone: .warning)
              .help("The registry gives no checksum for this download, so Argus can't verify it.")
          }
        }
        if !agent.description.isEmpty {
          Text(agent.description)
            .font(.scaled(size: 11.5))
            .foregroundStyle(theme.textSecondary)
            .lineLimit(2)
            .fixedSize(horizontal: false, vertical: true)
        }
        HStack(spacing: 6) {
          if !agent.metaLabel.isEmpty {
            Text(agent.metaLabel).foregroundStyle(theme.textMuted)
          }
          if let url = agent.repositoryURL {
            Button("Repository") { openURL(url) }
              .buttonStyle(.argusPlain)
              .foregroundStyle(theme.accent)
              .help(url.absoluteString)
          }
        }
        .font(.scaled(.caption))
        if let error = agent.error, agent.status == .failed {
          Text(error)
            .font(.scaled(.caption))
            .foregroundStyle(theme.error)
            .fixedSize(horizontal: false, vertical: true)
            .textSelection(.enabled)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      trailing
    }
    .confirmationDialog("Remove \(agent.name)?", isPresented: $confirmingRemove) {
      Button("Remove", role: .destructive) { perform(.remove) }
    } message: {
      Text("Its runner goes away and its downloaded files are deleted. Sessions already on it stop working.")
    }
  }

  @ViewBuilder private var trailing: some View {
    HStack(spacing: 6) {
      switch agent.control {
      case .installing:
        ProgressView().controlSize(.small)
        Text("Installing").font(.scaled(.caption)).foregroundStyle(theme.textMuted)
      case .unavailable:
        Text("Not for this Mac").font(.scaled(.caption)).foregroundStyle(theme.textMuted)
      case .retry(let action):
        Button("Retry") { perform(action) }.disabled(busy)
      case .action(.remove):
        Button("Remove") { confirmingRemove = true }.disabled(busy)
      case .action(let action):
        Button(action.title) { perform(action) }.disabled(busy)
      }
      if agent.isAdded, agent.control != .action(.remove), agent.control != .installing {
        Menu {
          Button("Remove", role: .destructive) { confirmingRemove = true }
        } label: {
          Image(systemName: "ellipsis")
        }
        .menuStyle(.borderlessButton)
        .clickable()
        .fixedSize()
        .disabled(busy)
        .accessibilityLabel("\(agent.name) actions")
      }
    }
  }
}
