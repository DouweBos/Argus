import ArgusCore
import ArgusKit
import SwiftUI

/// Markdown, rendered as SwiftUI text.
///
/// Block structure is split here; inline formatting and links go through
/// `AttributedString(markdown:)`, which already handles emphasis, code spans
/// and autolinks correctly — hand-rolling that again would only add bugs.
public struct MarkdownView: View {
  @Environment(\.theme) private var theme
  @Environment(\.openFileLink) private var openFileLink
  @Environment(\.linearMedia) private var linearMedia
  @Environment(\.markdownDocument) private var document
  @Environment(\.mentionableTeammates) private var teammates
  @Environment(\.agentMessageImages) private var agentImages
  let text: String
  var baseSize: CGFloat = 15
  /// What a person typed: only `@paths` link as files, as on the Mac.
  var mentions = false
  /// The teammates a person's message named when sent: they stay its pills, by id.
  var recorded: [RemoteMessageMention]?

  public init(text: String, baseSize: CGFloat = 15, mentions: Bool = false, recorded: [RemoteMessageMention]? = nil) {
    self.text = text
    self.baseSize = baseSize
    self.mentions = mentions
    self.recorded = recorded
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      ForEach(Array(MarkdownBlock.parse(text).enumerated()), id: \.offset) { _, block in
        // Every block at its full height: a lazy stack or a list cell can offer less, and the text gets cut.
        view(for: block).fixedSize(horizontal: false, vertical: true)
      }
    }
    .modifier(LinkHandling(document: document))
    .entityPills(
      in: mentions ? TeammateMentions.linked(text, recorded: recorded, teammates: teammates).text : text, theme: theme)
  }

  @ViewBuilder
  private func view(for block: MarkdownBlock) -> some View {
    switch block {
    case .heading(let level, let text):
      inline(text)
        .font(.scaled(size: headingSize(level), weight: .bold))
        .padding(.top, 2)
        .id(document == nil ? nil : MarkdownTarget.anchor(for: text))
    case .paragraph(let text):
      if document == nil, let agentImages, let segments = AgentImageLine.segments(text) {
        VStack(alignment: .leading, spacing: 8) {
          ForEach(Array(segments.enumerated()), id: \.offset) { _, segment in
            switch segment {
            case .text(let text): inline(text).font(.scaled(size: baseSize))
            case .images(let images, _):
              AgentMessageImages(agentKey: agentImages.agentKey, images: images, siblings: agentImages.images)
            }
          }
        }
      } else if document != nil, let images = MarkdownImageLine.images(in: text) {
        FlowImages(images: images)
      } else if linearMedia != nil, text.contains("uploads.linear.app") {
        VStack(alignment: .leading, spacing: 8) {
          ForEach(Array(LinearMediaLink.segments(text).enumerated()), id: \.offset) { _, segment in
            switch segment {
            case .text(let text): inline(text).font(.scaled(size: baseSize))
            case .media(let link): LinearMediaEmbed(link: link)
            }
          }
        }
      } else {
        inline(text).font(.scaled(size: baseSize))
      }
    case .code(let language, let body):
      // What a person typed stays as written; a diagram is something an agent or a file drew.
      if !mentions, language?.lowercased() == "mermaid" {
        MermaidDiagramView(source: body)
      } else {
        CodeBlockView(language: language, code: body)
      }
    case .quote(let text):
      HStack(alignment: .top, spacing: 8) {
        Rectangle().fill(theme.borderStrong).frame(width: 3)
        inline(text).font(.scaled(size: baseSize))
      }
      .fixedSize(horizontal: false, vertical: true)
    case .list(let items, let ordered, let start, let levels):
      let markers = MarkdownBlock.listMarkers(
        count: items.count, ordered: ordered, start: start, levels: levels)
      VStack(alignment: .leading, spacing: 4) {
        ForEach(Array(items.enumerated()), id: \.offset) { index, item in
          HStack(alignment: .top, spacing: 6) {
            if let task = MarkdownTask.split(item) {
              Image(systemName: task.checked ? "checkmark.square.fill" : "square")
                .font(.scaled(size: baseSize))
                .foregroundStyle(task.checked ? theme.accent : theme.textMuted)
                .accessibilityLabel(task.checked ? "Done" : "To do")
              inline(task.text).font(.scaled(size: baseSize))
            } else {
              Text(markers[index].marker)
                .font(.scaled(size: baseSize))
                .foregroundStyle(theme.textMuted)
              inline(item).font(.scaled(size: baseSize))
            }
          }
          .padding(.leading, CGFloat(markers[index].depth) * 16)
          // Wraps rather than truncating when a lazy stack offers it one line's height.
          .fixedSize(horizontal: false, vertical: true)
        }
      }
    case .table(let columns, let rows):
      MarkdownTable(columns: columns, rows: rows, inline: inline)
    case .rule:
      Rectangle().fill(theme.border).frame(height: 1)
    }
  }

  private func headingSize(_ level: Int) -> CGFloat {
    switch level {
    case 1: 19
    case 2: 17
    default: 15
    }
  }

  private func inline(_ source: String) -> Text {
    var options = AttributedString.MarkdownParsingOptions()
    options.interpretedSyntax = .inlineOnlyPreservingWhitespace
    // A teammate's `@handle` a person typed is a pill to its page, never a file.
    let (linked, gone) =
      mentions ? TeammateMentions.linked(source, recorded: recorded, teammates: teammates) : (source, [])
    guard var attributed = try? AttributedString(markdown: linked, options: options) else {
      return Text(source).foregroundColor(theme.text)
    }
    attributed = attributed.linkified(files: openFileLink != nil, mentions: mentions, skipping: gone)
    // A web image stays a link, never loaded.
    for run in attributed.runs where run.link == nil {
      if let url = run.imageURL, ["http", "https"].contains(url.scheme?.lowercased()) { attributed[run.range].link = url }
    }
    if !mentions || linked != source, let pills = EntityPillText.text(attributed, size: baseSize, theme: theme) {
      return pills
    }
    // On the runs themselves: the text colour below would otherwise paint links like the rest.
    // Underlined too, since Muted's accent is the text colour.
    for run in attributed.runs where run.link != nil {
      attributed[run.range].foregroundColor = theme.accent
      attributed[run.range].underlineStyle = .single
    }
    return Text(attributed).foregroundColor(theme.text)
  }
}

/// A previewed document's links resolve against its own path; elsewhere, file links as before.
private struct LinkHandling: ViewModifier {
  let document: MarkdownDocument?

  func body(content: Content) -> some View {
    if let document {
      content.environment(\.openURL, OpenURLAction { url in
        guard let target = MarkdownTarget.resolve(url.absoluteString, from: document.path) else { return .discarded }
        document.open(target)
        return .handled
      })
    } else {
      content.modifier(FileLinkHandling())
    }
  }
}

/// Images in a row that wraps, as badges sit in a README.
private struct FlowImages: View {
  let images: [MarkdownImageLine.Image]

  var body: some View {
    if images.count == 1 {
      MarkdownImageView(image: images[0])
    } else {
      FlowRow(spacing: 4, rowSpacing: 4, packed: true) {
        ForEach(Array(images.enumerated()), id: \.offset) { _, image in MarkdownImageView(image: image) }
      }
    }
  }
}

/// A fenced code block, coloured by `ArgusSyntax` when the info string names a bundled
/// grammar; plain monospaced text until (or unless) that lands.
public struct CodeBlockView: View {
  @Environment(\.theme) private var theme
  let language: String?
  let code: String
  /// Off where the code's own owner already offers the copy.
  var copyable: Bool
  @State private var highlighted: AttributedString?

  public init(language: String? = nil, code: String, copyable: Bool = true) {
    self.language = language
    self.code = code
    self.copyable = copyable
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if let language, !language.isEmpty {
        Text(language)
          .font(.scaled(size: 10, weight: .semibold))
          .foregroundStyle(theme.textMuted)
          .padding(.horizontal, 8)
          .padding(.vertical, 4)
      }
      ScrollView(.horizontal, showsIndicators: false) {
        codeText
          .font(.scaled(size: 12, design: .monospaced))
          .foregroundStyle(theme.textSecondary)
          .padding(8)
          .fixedSize(horizontal: true, vertical: false)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.bgTertiary)
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
    .overlay(alignment: .topTrailing) {
      if copyable { CodeCopyButton(code: code) }
    }
    .task(id: HighlightKey(code: code, language: language, scheme: theme.scheme)) {
      highlighted = await CodeBlockHighlighting.highlight(code, languageHint: language, theme: theme)
    }
  }

  private var codeText: Text {
    if let highlighted { Text(highlighted) } else { Text(code) }
  }

  private struct HighlightKey: Equatable {
    let code: String
    let language: String?
    let scheme: ColorScheme
  }
}

/// A markdown table, its columns sized to their content.
private struct MarkdownTable: View {
  @Environment(\.theme) private var theme
  let columns: [String]
  let rows: [[String]]
  let inline: (String) -> Text

  var body: some View {
    ContentSizedTable(rows: rows.count + 1, columns: columns.count) { row, column in
      let cells = row == 0 ? columns : rows[row - 1]
      inline(column < cells.count ? cells[column] : "")
        .font(.scaled(size: 13, weight: row == 0 ? .semibold : .regular))
    }
    .padding(.vertical, 4)
    .background(theme.bgTertiary.opacity(0.5))
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
  }
}

#Preview("Markdown table with wrapping cells") {
  MarkdownView(text: """
    | Area | Legacy | New |
    |---|---|---|
    | Invites | Pub-sub (an SSE event stream) is on on phones; an invite triggers a rooms refetch | Same as the legacy app |
    | Drift | Ahead >1.5 s: play at **0.95×** until <0.1 s; ahead >4 s: seek back | Adjusts both ways |
    """)
    .padding()
    .frame(width: 360)
}

#Preview("Highlighted code block") {
  MarkdownView(text: "Run this:\n\n```ts\nconst answer: number = 42; // the answer\n```")
    .padding()
    .frame(width: 360)
}
