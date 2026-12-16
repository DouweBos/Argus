import ArgusCore
import SwiftUI

/// Where reference cards get their content: the app looks each entity up in its own stores. A card
/// whose `card` is nil after `load` is gone; before it, it holds its place.
public struct ReferenceCardResolver {
  let card: @MainActor (EntityReference) -> AnyView?
  let load: @MainActor (EntityReference) async -> Void
  let open: @MainActor (EntityReference) -> Void

  public init(
    card: @escaping @MainActor (EntityReference) -> AnyView?,
    load: @escaping @MainActor (EntityReference) async -> Void,
    open: @escaping @MainActor (EntityReference) -> Void
  ) {
    self.card = card
    self.load = load
    self.open = open
  }
}

extension EnvironmentValues {
  /// Unset, `ReferenceCards` draws nothing and the links stay pills.
  @Entry public var referenceCards: ReferenceCardResolver?
  /// Under a run's report, whose proposal cards needn't link back to that run.
  @Entry public var referenceCardsInRunReport = false
}

/// The agents, sessions, proposals, PRs, issues and runs a message links to, one live card each,
/// six before "N more". Report blocks that list proposals or sessions draw them the same way.
public struct ReferenceCards: View {
  @Environment(\.referenceCards) private var resolver
  let references: [EntityReference]
  let topGap: CGFloat
  @State private var expanded = false

  /// `topGap` sets the cards apart from the text above them, only when there are cards.
  public init(_ references: [EntityReference], topGap: CGFloat = 0) {
    self.references = references
    self.topGap = topGap
  }

  private var shown: [EntityReference] {
    expanded ? references : Array(references.prefix(EntityReference.maxCards))
  }

  public var body: some View {
    if let resolver, !references.isEmpty {
      VStack(alignment: .leading, spacing: 8) {
        ForEach(shown) { reference in
          ReferenceCardSlot(reference: reference, resolver: resolver)
        }
        if !expanded, references.count > EntityReference.maxCards {
          Button("\(references.count - EntityReference.maxCards) more") { expanded = true }
            .buttonStyle(.accentLink)
            .font(.scaled(size: 13, weight: .medium))
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.top, topGap)
    }
  }
}

/// One card: its content, the placeholder that holds its height until the lookup answers, or the
/// muted row that says it's gone.
struct ReferenceCardSlot: View {
  let reference: EntityReference
  let resolver: ReferenceCardResolver
  @State private var looked = false

  /// A pull request card listing live checks opens on its Checks tab.
  private var opening: EntityReference {
    guard case .pullRequest(let repo, let number) = reference.target,
      HostStore.ciChecksRowsShowing(repo: repo, number: number)
    else { return reference }
    return reference.opening(.checks)
  }

  var body: some View {
    Group {
      if let card = resolver.card(reference) {
        ReferenceCardChrome(reference: reference, open: { resolver.open(opening) }) { card }
      } else if looked {
        ReferenceGoneRow(reference: reference)
      } else {
        ReferencePlaceholder(kind: reference.kind)
      }
    }
    .task(id: reference.key) {
      await resolver.load(reference)
      looked = true
    }
  }
}

/// Opens the card's screen from anywhere on it. A proposal and an issue bring their own card; the
/// rest sit in one.
struct ReferenceCardChrome<Content: View>: View {
  let reference: EntityReference
  let open: () -> Void
  @ViewBuilder let content: Content

  var body: some View {
    switch reference.kind {
    case .proposal:
      // Its own buttons and note field win over the card's tap.
      content
        .contentShape(.rect)
        .onTapGesture(perform: open)
        .clickable()
        .accessibilityAction(named: "Open", open)
    case .issue:
      Button(action: open) { content }.buttonStyle(.argusPlain)
    case .ciRun:
      // Its job rows open themselves; the card brings its own surface and tap.
      content
    case .pullRequest:
      // Its live check rows win over the card's tap.
      Card { content }
        .contentShape(.rect)
        .onTapGesture(perform: open)
        .clickable()
        .accessibilityAction(named: "Open", open)
    default:
      Card(onTap: open) { content }
    }
  }
}

/// What holds a card's place while its data is asked for, so the transcript doesn't jump.
struct ReferencePlaceholder: View {
  @Environment(\.theme) private var theme
  let kind: EntityReference.Kind

  static func height(_ kind: EntityReference.Kind) -> CGFloat {
    switch kind {
    case .agent, .session: 62
    case .pullRequest, .run: 74
    case .ciRun: 112
    case .issue: 118
    case .proposal: 150
    }
  }

  var body: some View {
    RoundedRectangle(cornerRadius: theme.radius)
      .fill(theme.bgSecondary)
      .overlay(RoundedRectangle(cornerRadius: theme.radius).stroke(theme.borderSubtle, lineWidth: 1))
      .frame(height: Self.height(kind))
      .frame(maxWidth: .infinity)
      .accessibilityLabel("Loading")
  }
}

/// A link to something this computer no longer has: its kind, the link's text, and why there's no card.
struct ReferenceGoneRow: View {
  @Environment(\.theme) private var theme
  let reference: EntityReference

  var body: some View {
    HStack(spacing: 6) {
      Image(systemName: reference.link.kind.symbol)
      if !reference.label.isEmpty {
        Text(reference.label).lineLimit(1).truncationMode(.middle)
        Text("·")
      }
      Text("No longer available").lineLimit(1)
    }
    .font(.scaled(size: 12))
    .foregroundStyle(theme.textMuted)
    .padding(.horizontal, 10)
    .padding(.vertical, 6)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.bgSecondary.opacity(0.5), in: RoundedRectangle(cornerRadius: theme.radiusSmall))
    .accessibilityElement(children: .combine)
  }
}
