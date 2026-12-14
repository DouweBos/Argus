import ArgusCore
import ArgusKit
import SwiftUI

extension ArgusProtocol.CiStatus {
  public var tone: Tone {
    switch self {
    case .success: .success
    case .failure: .danger
    case .inProgress, .queued: .warning
    default: .muted
    }
  }

  public var symbol: String {
    switch self {
    case .success: "checkmark.circle.fill"
    case .failure: "xmark.circle.fill"
    case .inProgress: "circle.dotted.circle"
    case .queued: "clock"
    case .cancelled: "slash.circle"
    case .skipped: "arrow.uturn.forward.circle"
    default: "minus.circle"
    }
  }
}

/// A run's, job's or step's status as its coloured mark; an active one pulses.
public struct CiStatusIcon: View {
  @Environment(\.theme) private var theme
  let status: ArgusProtocol.CiStatus
  var size: CGFloat = 15

  public init(_ status: ArgusProtocol.CiStatus, size: CGFloat = 15) {
    self.status = status
    self.size = size
  }

  public var body: some View {
    Image(systemName: status.symbol)
      .font(.scaled(size: size, weight: .semibold))
      .foregroundStyle(status.tone.color(theme))
      .symbolEffect(.pulse, isActive: status == .inProgress)
      .frame(width: size + 4)
      .accessibilityLabel(status.title)
  }
}

/// One workflow run in a list, as a pull request row: what ran, where, and how it went.
public struct CiRunRow: View {
  @Environment(\.theme) private var theme
  let run: ArgusProtocol.CiRun

  public init(run: ArgusProtocol.CiRun) {
    self.run = run
  }

  public var body: some View {
    HStack(alignment: .top, spacing: 10) {
      CiStatusIcon(run.status).padding(.top, 2)
      VStack(alignment: .leading, spacing: 4) {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          BodyText(run.title, lineLimit: 2)
          Spacer(minLength: 4)
          if let duration = run.duration() {
            Text(CiDates.duration(duration))
              .font(.caption.monospacedDigit())
              .foregroundStyle(theme.textSecondary)
          }
        }
        MutedText("\(run.workflowName) #\(Int(run.number)) · \(Self.event(run.event)) · \(run.actor)", lineLimit: 1)
        HStack(spacing: 6) {
          if let branch = run.branch {
            HStack(spacing: 3) {
              Image(systemName: Icon.branch)
              Text(branch)
            }
            .font(.caption.monospaced())
            .lineLimit(1)
            .truncationMode(.middle)
          }
          Spacer(minLength: 4)
          Text(PullRequestLabels.relative(run.createdAt)).font(.caption)
        }
        .foregroundStyle(theme.textSecondary)
      }
    }
  }

  /// `pull_request` as "pull request".
  public static func event(_ event: String) -> String {
    event.replacingOccurrences(of: "_", with: " ")
  }
}

/// A job: its steps, the notes it left, and its log.
public struct CiJobCard<LogLink: View>: View {
  @Environment(\.theme) private var theme
  let job: ArgusProtocol.CiJob
  let annotations: [ArgusProtocol.CiAnnotation]
  let logLink: LogLink

  public init(
    job: ArgusProtocol.CiJob, annotations: [ArgusProtocol.CiAnnotation], @ViewBuilder logLink: () -> LogLink
  ) {
    self.job = job
    self.annotations = annotations
    self.logLink = logLink()
  }

  public var body: some View {
    Card {
      HStack(spacing: 8) {
        CiStatusIcon(job.status)
        BodyText(job.name, lineLimit: 2)
        Spacer(minLength: 4)
        if let duration = job.duration() {
          MutedText(CiDates.duration(duration)).monospacedDigit()
        }
      }
      if !job.steps.isEmpty {
        VStack(alignment: .leading, spacing: 6) {
          ForEach(job.steps, id: \.number) { step in
            HStack(spacing: 8) {
              CiStatusIcon(step.status, size: 12)
              Text(step.name)
                .font(.scaled(size: 13))
                .foregroundStyle(step.status == .skipped ? theme.textMuted : theme.text)
                .lineLimit(1)
              Spacer(minLength: 4)
              if let duration = step.duration {
                Text(CiDates.duration(duration))
                  .font(.caption.monospacedDigit())
                  .foregroundStyle(theme.textSecondary)
              }
            }
          }
        }
        .padding(.leading, 4)
      }
      ForEach(Array(annotations.enumerated()), id: \.offset) { _, annotation in
        CiAnnotationRow(annotation: annotation)
      }
      logLink
    }
  }
}

/// A warning or failure a job left, with the file and line it points at.
public struct CiAnnotationRow: View {
  @Environment(\.theme) private var theme
  let annotation: ArgusProtocol.CiAnnotation

  public init(annotation: ArgusProtocol.CiAnnotation) {
    self.annotation = annotation
  }

  private var tone: Tone {
    switch annotation.level {
    case .failure: .danger
    case .warning: .warning
    default: .muted
    }
  }

  public var body: some View {
    HStack(alignment: .top, spacing: 8) {
      Image(systemName: annotation.level == .notice ? "info.circle" : Icon.warning)
        .font(.scaled(size: 12, weight: .semibold))
        .foregroundStyle(tone.color(theme))
        .padding(.top, 2)
      VStack(alignment: .leading, spacing: 2) {
        if let title = annotation.title, !title.isEmpty {
          Text(title).font(.scaled(size: 13, weight: .semibold)).foregroundStyle(theme.text)
        }
        Text(annotation.message)
          .font(.scaled(size: 13))
          .foregroundStyle(theme.text)
          .lineLimit(6)
        if let path = annotation.path {
          Text(annotation.line.map { "\(path):\(Int($0))" } ?? path)
            .font(.caption.monospaced())
            .foregroundStyle(theme.textSecondary)
            .lineLimit(1)
            .truncationMode(.middle)
        }
      }
    }
    .padding(8)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(tone.soft(theme))
    .clipShape(RoundedRectangle(cornerRadius: 8))
  }
}

/// A job's log, monospaced, opening on its end; in chunks, as one huge `Text` lays out slowly.
public struct CiLogView: View {
  @Environment(\.theme) private var theme
  let chunks: [String]
  let truncated: Bool

  public init(lines: [String], truncated: Bool) {
    chunks = stride(from: 0, to: lines.count, by: Self.chunk).map {
      lines[$0..<min($0 + Self.chunk, lines.count)].joined(separator: "\n")
    }
    self.truncated = truncated
  }

  private static let chunk = 200

  public var body: some View {
    ScrollViewReader { proxy in
      ScrollView([.vertical]) {
        VStack(alignment: .leading, spacing: 0) {
          if truncated {
            Banner(text: "This log is long; only its end is shown.", tone: .muted)
              .padding(.bottom, 8)
          }
          ForEach(Array(chunks.enumerated()), id: \.offset) { _, chunk in
            Text(chunk)
              .font(.scaled(size: 12, design: .monospaced))
              .foregroundStyle(theme.text)
              .textSelection(.enabled)
              .frame(maxWidth: .infinity, alignment: .leading)
          }
          Color.clear.frame(height: 1).id("end")
        }
        .padding(12)
      }
      // Opens on the end, where a failure is.
      .defaultScrollAnchor(.bottom)
      .onChange(of: chunks.count) { proxy.scrollTo("end", anchor: .bottom) }
    }
    .background(theme.bg)
  }
}

/// A file a run uploaded: its name, size and whether it can still be had, with a trailing control.
public struct CiArtifactRow<Trailing: View>: View {
  @Environment(\.theme) private var theme
  let artifact: ArgusProtocol.CiArtifact
  let trailing: Trailing

  public init(artifact: ArgusProtocol.CiArtifact, @ViewBuilder trailing: () -> Trailing) {
    self.artifact = artifact
    self.trailing = trailing()
  }

  public var body: some View {
    HStack(spacing: 10) {
      Image(systemName: "shippingbox")
        .font(.scaled(size: 15))
        .foregroundStyle(artifact.expired ? theme.textMuted : theme.textSecondary)
        .frame(width: 19)
      VStack(alignment: .leading, spacing: 2) {
        Text(artifact.name)
          .font(.scaled(size: 14))
          .foregroundStyle(artifact.expired ? theme.textMuted : theme.text)
          .lineLimit(1)
          .truncationMode(.middle)
        Text(ByteCountFormatter.string(fromByteCount: Int64(artifact.sizeInBytes), countStyle: .file))
          .font(.caption.monospacedDigit())
          .foregroundStyle(theme.textSecondary)
      }
      Spacer(minLength: 4)
      if artifact.expired {
        Badge(label: "Expired")
      } else {
        trailing
      }
    }
  }
}
