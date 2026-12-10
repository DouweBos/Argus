import ArgusCore
import SwiftUI

/// One layer of a branch stack: indented by depth, its branch, commit count, pull request and what it needs.
/// The same row on the Mac's context card and the phone's changes screen.
public struct StackLayerRow: View {
  @Environment(\.theme) private var theme
  let layer: SessionBranchStack.Layer
  let name: String
  var selected: Bool

  /// `name` is what to call the branch, when the list states a shared prefix once.
  public init(layer: SessionBranchStack.Layer, name: String? = nil, selected: Bool = false) {
    self.layer = layer
    self.name = name ?? layer.branch
    self.selected = selected
  }

  public var body: some View {
    HStack(spacing: 6) {
      Image(systemName: layer.isCurrent ? "smallcircle.filled.circle" : Icon.branch)
        .font(.scaled(size: 10))
        .foregroundStyle(layer.isCurrent ? theme.accent : theme.textSecondary)
        .frame(width: 14)
      Text(name)
        .font(.scaled(size: 12, weight: selected || layer.isCurrent ? .semibold : .regular))
        .foregroundStyle(theme.text)
        .lineLimit(1)
        .truncationMode(.middle)
      Spacer(minLength: 4)
      if let note = layer.healthNote {
        Label(note, systemImage: Icon.warning)
          .labelStyle(.iconOnly)
          .font(.scaled(size: 10))
          .foregroundStyle(theme.warning)
          .help(note)
      }
      if let pr = layer.pullRequest {
        Text("#\(pr.number)")
          .font(.scaled(size: 11).monospacedDigit())
          .foregroundStyle(theme.textSecondary)
      }
      Text("\(layer.commitCount)")
        .font(.scaled(size: 11).monospacedDigit())
        .foregroundStyle(theme.textSecondary)
        .help("\(layer.commitCount) commit\(layer.commitCount == 1 ? "" : "s")")
    }
    .padding(.leading, CGFloat(layer.depth) * 12)
    .accessibilityElement(children: .combine)
    .accessibilityLabel(accessibilityText)
  }

  private var accessibilityText: String {
    var parts = [layer.branch, "\(layer.commitCount) commit\(layer.commitCount == 1 ? "" : "s")"]
    if layer.isCurrent { parts.append("checked out") }
    if let pr = layer.pullRequest { parts.append("pull request \(pr.number)") }
    if let note = layer.healthNote { parts.append(note) }
    return parts.joined(separator: ", ")
  }
}

extension SessionBranchStack.Layer {
  /// The scope menu's line for the layer: `feature-2 · 3 commits · #128 · Needs restack`.
  public var menuTitle: String {
    var parts = [String(repeating: "  ", count: depth) + branch, "\(commitCount) commit\(commitCount == 1 ? "" : "s")"]
    if let pr = pullRequest { parts.append("#\(pr.number)") }
    if let note = healthNote { parts.append(note) }
    return parts.joined(separator: " · ")
  }
}
