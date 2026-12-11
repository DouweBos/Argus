import ArgusCore
import ArgusKit
import SwiftUI

/// The `delete_paths` confirm: every path with the host's size right now, the
/// total, and anything the host refuses — one refusal blocks the whole delete.
public struct DeletePathsSheet: View {
  @Environment(\.dismiss) private var dismiss
  @Environment(\.theme) private var theme

  let label: String
  let load: () async throws -> ArgusProtocol.DeletePathsPreview
  let confirm: () -> Void

  @State private var preview: ArgusProtocol.DeletePathsPreview?
  @State private var error: String?

  public init(
    label: String, preview: ArgusProtocol.DeletePathsPreview? = nil,
    load: @escaping () async throws -> ArgusProtocol.DeletePathsPreview, confirm: @escaping () -> Void
  ) {
    self.label = label
    self.load = load
    self.confirm = confirm
    _preview = State(initialValue: preview)
  }

  private var canDelete: Bool {
    guard let preview else { return false }
    return preview.refusals.isEmpty && preview.entries.contains { $0.bytes != nil }
  }

  public var body: some View {
    #if os(macOS)
      // Title and buttons live in the sheet, the way the Mac's other confirm sheets do.
      VStack(alignment: .leading, spacing: 0) {
        Text("Delete These Files?")
          .font(.scaled(size: 15, weight: .semibold))
          .padding([.horizontal, .top], 20)
        Screen { content }
        Divider()
        HStack {
          Spacer()
          Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
          Button(label, role: .destructive) { delete() }
            .buttonStyle(.borderedProminent)
            .tint(theme.error)
            .disabled(!canDelete)
        }
        .padding(16)
      }
      .task { if preview == nil { await measure() } }
    #else
      NavigationStack {
        Screen { content }
          .navigationTitle("Delete These Files?")
          .inlineNavigationTitle()
          .toolbar {
            ToolbarItem(placement: .cancellationAction) {
              Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .confirmationAction) {
              Button(label, role: .destructive) { delete() }.disabled(!canDelete)
            }
          }
          .task { if preview == nil { await measure() } }
      }
    #endif
  }

  private func delete() {
    dismiss()
    confirm()
  }

  @ViewBuilder private var content: some View {
    if let error {
      Banner(text: error, tone: .danger, title: "Couldn't measure these", wraps: true)
    } else if let preview {
      if !preview.refusals.isEmpty {
        Banner(
          text: DeletePathsText.refusals(preview.refusals), tone: .danger,
          title: "Argus won't delete any of these", wraps: true
        )
        .textSelection(.enabled)
      }
      if !preview.entries.isEmpty {
        SettingsGroup(footer: DeletePathsText.footer) {
          ForEach(preview.entries, id: \.path) { DeletePathRow(entry: $0) }
          SettingsRow(DeletePathsText.total(preview), description: nil)
        }
      }
    } else {
      HStack(spacing: 8) {
        ProgressView().controlSize(.small)
        MutedText("Measuring")
      }
      .accessibilityElement(children: .combine)
    }
  }

  private func measure() async {
    do {
      preview = try await load()
    } catch {
      self.error = HostStore.describe(error)
    }
  }
}

struct DeletePathRow: View {
  @Environment(\.theme) private var theme
  let entry: ArgusProtocol.DeletePathsEntry

  var body: some View {
    HStack(spacing: 10) {
      SettingsRowIcon(entry.bytes == nil ? Icon.check : Icon.folder)
      Text(entry.path)
        .font(.scaled(size: 12).monospaced())
        .foregroundStyle(entry.bytes == nil ? theme.textMuted : theme.text)
        .lineLimit(1)
        .truncationMode(.middle)
        .textSelection(.enabled)
        .help(entry.path)
      Spacer(minLength: 8)
      Text(entry.bytes.map(WorktreeCleanupFormat.bytes) ?? "Already gone")
        .font(.scaled(size: 12).monospacedDigit())
        .foregroundStyle(theme.textSecondary)
        .fixedSize()
    }
    .accessibilityElement(children: .combine)
  }
}

enum DeletePathsText {
  static let footer =
    "Deleted for good, not moved to the Trash: the Trash keeps the space in use. Sizes were measured just now."

  static func total(_ preview: ArgusProtocol.DeletePathsPreview) -> String {
    let n = preview.entries.filter { $0.bytes != nil }.count
    guard n > 0 else { return "Everything here is already gone" }
    return "\(n) item\(n == 1 ? "" : "s"), frees \(WorktreeCleanupFormat.bytes(preview.totalBytes))"
  }

  static func refusals(_ refusals: [ArgusProtocol.DeletePathsRefusal]) -> String {
    refusals.map { $0.path.isEmpty ? "This proposal \($0.reason)." : "\($0.path) \($0.reason)." }
      .joined(separator: "\n")
  }

  /// What a finished cleanup did, for the decided card.
  static func result(
    freedBytes: Double, deleted: Int, missing: Int, failed: [(path: String, error: String)]
  ) -> String {
    var lines = ["Freed \(WorktreeCleanupFormat.bytes(freedBytes)) from \(deleted) item\(deleted == 1 ? "" : "s")."]
    if missing > 0 { lines.append("\(missing) already gone.") }
    lines += failed.map { "Couldn't delete \($0.path): \($0.error)." }
    return lines.joined(separator: "\n")
  }
}
