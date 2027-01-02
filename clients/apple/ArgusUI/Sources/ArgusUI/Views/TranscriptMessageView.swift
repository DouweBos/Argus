import ArgusCore
import SwiftUI

/// One message: its text, its images, its tool calls, and whatever decision it
/// is waiting on.
public struct TranscriptMessageView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(\.messageMenu) private var menu

  let agentKey: String
  let message: RemoteMessage

  private var linked: LinkedProjects.Parsed? {
    guard message.role == .user else { return nil }
    return LinkedProjects.parsePreamble(message.textBlocks.joined(separator: "\n"))
  }

  private var textBlocks: [String] { message.bodyBlocks }

  private var isUser: Bool { message.role == .user }

  /// The images an agent's lines show, across all its text blocks; a person's message shows none.
  private var agentImages: AgentMessageImageContext? {
    isUser ? nil : AgentMessageImageContext(agentKey: agentKey, markdown: textBlocks.joined(separator: "\n\n"))
  }

  public init(agentKey: String, message: RemoteMessage) {
    self.agentKey = agentKey
    self.message = message
  }

  public var body: some View {
    if let anchor = message.threadAnchor {
      TeammateThreadAnchorRow(message: message, anchor: anchor)
    } else if let post = message.slackPost {
      TeammateSlackPostRow(message: message, post: post)
    } else if let handoff = message.handoff {
      HandoffDivider(handoff: handoff)
    } else if let dutyRun = message.dutyRun {
      DutyRunDivider(dutyRun: dutyRun)
    } else if let wake = message.wake {
      WakeDivider(wake: wake, label: message.textBlocks.first ?? "Picked back up on its own")
    } else if let change = message.change {
      ChangeDivider(change: change)
    } else if let note = message.note {
      NoteDivider(note: note, label: message.textBlocks.first ?? "")
    } else {
      bubbleRow
    }
  }

  private var bubbleRow: some View {
    HStack {
      if isUser { Spacer(minLength: 40) }
      VStack(alignment: isUser ? .trailing : .leading, spacing: 6) {
        // Attachments sit beside the bubble, not inside it: an image in the
        // background makes the bubble stretch to the image's width and reads
        // as part of the message body rather than something sent with it.
        images
        if hasBubbleContent { bubble }
        if !isUser {
          ReferenceCards(references, topGap: 6).environment(\.transcriptSessionId, host.statusByAgent[agentKey]?.sessionId)
        }
        badges
        chips
        if HostStore.isOptimistic(id: message.id) {
          SendingLabel()
        } else if let timestamp = message.timestamp {
          Text(
            Date(timeIntervalSince1970: timestamp / 1000)
              .formatted(date: .omitted, time: .shortened)
          )
          .font(.scaled(.caption2))
          .foregroundStyle(.tertiary)
        }
      }
      // A reply fills the column, as on the Mac; only a sent message is inset.
      .frame(maxWidth: isUser ? nil : .infinity, alignment: .leading)
    }
  }

  /// What the reply links to, less this chat's own agent and session.
  private var references: [EntityReference] {
    let session = host.statusByAgent[agentKey]?.sessionId
    return EntityLink.extract(from: textBlocks.joined(separator: "\n\n")) { reference in
      switch reference.target {
      case .agent(_, let agent): agent == agentKey
      case .session(let id): id == session
      default: false
      }
    }
  }

  private var settledCalls: [RemoteToolCall] {
    message.toolCalls.filter { !host.isToolCallPending(agentKey: agentKey, call: $0) }
  }

  private var hasBubbleContent: Bool {
    !textBlocks.isEmpty || !settledCalls.isEmpty || message.command != nil
  }

  /// A reply lines its words up under the quote rather than against the bubble's trailing edge.
  private var bubbleAlignment: HorizontalAlignment { isUser && message.quote == nil ? .trailing : .leading }

  private var bubble: some View {
    VStack(alignment: bubbleAlignment, spacing: 6) {
      if isUser, let quote = message.quote {
        MessageQuoteView(quote: quote)
      }
      if let command = message.command {
        CommandChip(command: command, size: 13)
          .messageMenu(menu, for: message)
      }
      if !textBlocks.isEmpty {
        let agentImages = agentImages
        // On the text alone: a long press on a tool card or its prompt isn't about the message.
        VStack(alignment: bubbleAlignment, spacing: 6) {
          ForEach(Array(textBlocks.enumerated()), id: \.offset) { _, block in
            MarkdownView(text: block, baseSize: 15, mentions: isUser, recorded: message.teammates)
              .environment(\.codeCopySurface, .chat)
              .environment(\.agentMessageImages, agentImages)
          }
        }
        .contentShape(.rect)
        .messageMenu(menu, for: message)
      }
      // A call waiting on a decision sits at the transcript's foot (`TranscriptPrompts`), as on the Mac.
      ForEach(settledCalls) { call in
        ToolCallCard(agentKey: agentKey, call: call, depth: 0)
      }
    }
    // A sent message is a quiet fill; a reply is plain text on the canvas, as on the Mac.
    .padding(isUser ? 11 : 0)
    // A shaped fill, not a clip: a reply has no padding, and clipping shaves glyphs that overhang their frame.
    .background(isUser ? theme.accentSoft : .clear, in: RoundedRectangle(cornerRadius: theme.radius))
  }

  @ViewBuilder
  private var badges: some View {
    if message.isError == true || message.source != nil || message.author != nil {
      HStack(spacing: 6) {
        if let source = message.source {
          Badge(label: source.badgeLabel)
        }
        if let author = message.author { MessageAuthorBadge(author: author, url: message.authorUrl) }
        if message.isError == true { Badge(label: "error", tone: .danger) }
      }
    }
  }

  @ViewBuilder
  private var chips: some View {
    if let paths = linked?.paths, !paths.isEmpty {
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 6) {
          ForEach(paths, id: \.self) { path in
            Chip(
              label: path.split(separator: "/").last.map(String.init) ?? path,
              icon: Icon.folder)
          }
        }
      }
      // The scroll view takes the full width, so without an anchor the chips
      // hug the leading edge even above a trailing user bubble.
      .defaultScrollAnchor(isUser ? .trailing : .leading)
      .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
    }
  }

  @ViewBuilder
  private var images: some View {
    if let refs = message.images, !refs.isEmpty {
      HStack(alignment: .top, spacing: 6) {
        ForEach(refs.prefix(3), id: \.imageId) { ref in
          TranscriptImage(agentKey: agentKey, ref: ref, siblings: refs, maxHeight: 140)
        }
      }
      if refs.count > 3 {
        Text("+\(refs.count - 3) more")
          .font(.scaled(.caption))
          .foregroundStyle(.secondary)
      }
    }
  }
}

/// Stands in for the timestamp until the computer has the message.
struct SendingLabel: View {
  var body: some View {
    HStack(spacing: 4) {
      ProgressView().controlSize(.mini)
      Text("Sending")
    }
    .font(.scaled(.caption2))
    .foregroundStyle(.tertiary)
    .accessibilityElement(children: .combine)
  }
}
