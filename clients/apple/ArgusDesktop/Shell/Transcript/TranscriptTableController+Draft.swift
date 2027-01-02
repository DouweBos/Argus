import AppKit
import ArgusCore
import Observation

/// The reply an agent is writing, rendered as its finished message will be.
struct TranscriptDraft {
  let source: String
  let rendered: TranscriptRendered
  /// When the reply started, for its header line.
  let startedAt: Double
  /// Whether it starts a day or a run, settled when it starts.
  let mark: TranscriptTime.Mark?
}

/// Streamed replies: a text cell above the foot that grows with each `agent.draft`
/// batch, re-measured and re-drawn alone, never through a SwiftUI update of the
/// whole transcript. Thinking streams in the foot's working indicator.
extension TranscriptTableController {
  static let draftId = "draft"

  func isDraft(_ index: Int) -> Bool {
    draft != nil && index == rowCount - 2
  }

  /// Laid out by AppKit rather than SwiftUI.
  func drawnAsText(_ index: Int) -> Bool {
    isDraft(index) || plainText(index) != nil
  }

  /// Follows `store`'s draft for whichever agent this table shows.
  func followDrafts(in store: HostStore) {
    self.store = store
    observeDraft()
  }

  private func observeDraft() {
    guard let store else { return }
    let key = agentKey
    let current = withObservationTracking {
      store.draftsByAgent[key]
    } onChange: { [weak self] in
      DispatchQueue.main.async { self?.observeDraft() }
    }
    show(current)
  }

  func syncDraft() {
    show(store?.draftsByAgent[agentKey])
  }

  private func show(_ next: AgentReplyDraft?) {
    guard !agentKey.isEmpty, table.numberOfRows > 0 else { return }
    let thinking = next?.kind == .thinking
    if thinking != thinkingShown {
      thinkingShown = thinking
      footerResized()
    }
    guard let next, next.kind == .text, !next.text.isEmpty else {
      endDraft()
      return
    }
    draftEnding = false
    guard draft?.source != next.text else { return }
    let inserting = draft == nil
    let rendered = TranscriptPerfLog.time("draft.render") { Self.render(next.text) }
    let startedAt = draft?.startedAt ?? Date().timeIntervalSince1970 * 1000
    let mark = draft.map(\.mark) ?? markDraft(startedAt: startedAt)
    draft = TranscriptDraft(source: next.text, rendered: rendered, startedAt: startedAt, mark: mark)
    revisions[Self.draftId, default: 0] += 1
    let index = rowCount - 2
    let moved = measure([index], always: true)
    keepingPlace {
      if inserting {
        table.insertRows(at: IndexSet(integer: index))
      } else {
        configureVisibleCell(index)
        note(moved)
      }
    }
  }

  /// Gone from the store: the message that replaces it usually lands in the
  /// same pass, so it waits for that update rather than leaving a gap.
  private func endDraft() {
    guard let draft, !draftEnding else { return }
    if HostStore.draftLanded(draft.source, in: Array(segments.messages.suffix(3))) {
      removeDraft()
      return
    }
    draftEnding = true
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
      guard let self, self.draftEnding else { return }
      self.removeDraft()
    }
  }

  private func removeDraft() {
    guard draft != nil else { return }
    let index = rowCount - 2
    forgetDraft()
    keepingPlace { table.removeRows(at: IndexSet(integer: index)) }
  }

  func forgetDraft() {
    draft = nil
    draftEnding = false
    heights.forget(Self.draftId)
  }

  /// Whether this update carries the message the draft was becoming.
  func landed(_ draft: TranscriptDraft, in change: TranscriptSegments.Change) -> Bool {
    let indices = Array(change.inserted) + change.reloaded
    let messages = indices.filter { segments.segments.indices.contains($0) }.flatMap { segments.segments[$0].messages }
    return HostStore.draftLanded(draft.source, in: messages)
  }

  /// The thinking tail came or went under the working verb.
  private func footerResized() {
    let index = rowCount - 1
    revisions["footer", default: 0] += 1
    configureVisibleCell(index)
    keepingPlace { note(measure([index], always: true)) }
  }

  func configure(_ cell: TranscriptTextCell, draft: TranscriptDraft) {
    let revision = revision(Self.draftId)
    if cell.rowId != Self.draftId || cell.revision != revision || cell.environmentKey != environmentKey {
      cell.show(
        draft.rendered, unit: Self.draftId, id: Self.draftId, revision: revision, environmentKey: environmentKey,
        tip: "")
      apply(decor: decor(rowCount - 2), to: cell)
    }
    cell.reserve = reserve
    if cell.text.links !== environment.transcriptLinks { cell.text.links = environment.transcriptLinks }
    if cell.text.selection !== selection { cell.text.selection = selection }
    // Nothing to edit, fork or copy a link to until it's a message.
    cell.shown = nil
  }

  /// Markdown as a finished reply renders it, but a diagram stays its source:
  /// drawing Mermaid on every batch would cost a render per keystroke. Image
  /// lines stay text too until the reply lands, as the phone's draft does.
  static func render(_ text: String) -> TranscriptRendered {
    let rendered = TranscriptMarkdown.render(markdown: text)
    guard rendered.hasDiagram || !rendered.images.isEmpty else { return rendered }
    return TranscriptRendered(
      parts: rendered.parts.map { part in
        switch part {
        case .diagram(let source):
          .code(language: "mermaid", text: TranscriptMarkdown.code(source, language: "mermaid"))
        case .images(_, let line):
          .prose(
            NSAttributedString(
              string: line,
              attributes: [
                .font: TranscriptStyle.body, .foregroundColor: TranscriptStyle.text,
                .paragraphStyle: TranscriptStyle.paragraph(),
              ]))
        case .prose, .code:
          part
        }
      })
  }
}
