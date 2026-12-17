import ArgusUI
import SwiftUI

/// One workflow run, as the Mac's `/git/actions?run=`: how it went, its jobs
/// and their steps, the notes they left, and — with control — rerun or cancel.
struct ActionsRunView: View {
  @Environment(\.theme) private var theme
  @Environment(\.openURL) private var openURL
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(\.stackPush) private var stackPush

  let sessionId: String
  let runId: Int
  let label: String
  /// A pull request's check: its job leads the list.
  var focusJob: Int? = nil

  @State private var run: ArgusProtocol.CiRun?
  @State private var jobs: [ArgusProtocol.CiJob] = []
  @State private var annotations: [Int: [ArgusProtocol.CiAnnotation]] = [:]
  @State private var error: String?
  @State private var busy = false
  @State private var note: String?
  @State private var confirmingCancel = false

  private var isActive: Bool { run?.status.isActive == true || jobs.contains { $0.status.isActive } }

  var body: some View {
    Screen {
      if let error {
        Banner(text: error, tone: .danger, wraps: true)
      }
      if let run {
        header(run)
        if let note { Banner(text: note, tone: .muted) }
        if host.hasControl { actions(run) }
        SectionHeader(title: "Jobs", count: jobs.count)
        if jobs.isEmpty {
          MutedText(run.status == .queued ? "Waiting for a runner." : "No jobs reported yet.")
        }
        ForEach(focused(jobs), id: \.id) { job in
          CiJobCard(job: job, annotations: annotations[Int(job.id)] ?? []) {
            Btn(label: job.hasLog ? "View log" : "Log shows once the job finishes", tone: .ghost, small: true,
                icon: Icon.terminal) {
              (stackPush ?? router.push)(
                .actionsJob(sessionId: sessionId, runId: runId, jobId: Int(job.id), label: job.name))
            }
            .disabled(!job.hasLog)
          }
        }
        // Uploaded as the jobs go, but only listed once the run is done.
        if !run.status.isActive { ActionsArtifactsSection(sessionId: sessionId, run: run) }
      } else if error == nil {
        Loading(label: "Reading the run")
      }
    }
    .navigationTitle(label)
    .navigationBarTitleDisplayMode(.inline)
    .screenBar {
      if let run {
        Menu {
          Button("Workflow file", systemImage: Icon.file) {
            (stackPush ?? router.push)(
              .workflowFile(sessionId: sessionId, path: run.workflowPath, ref: run.headSha, label: run.workflowName))
          }
          if let url = URL(string: run.url) {
            Button("Open on GitHub", systemImage: Icon.openExternal) { openURL(url) }
          }
        } label: {
          Label("More", systemImage: Icon.ellipsis)
        }
      }
    }
    .alert("Cancel this run?", isPresented: $confirmingCancel) {
      Button("Keep running", role: .cancel) {}
      Button("Cancel run", role: .destructive) { act("Cancelling the run.") { await cancel() } }
    } message: {
      Text("Its jobs stop where they are.")
    }
    .task(id: runId) { await refresh() }
    .refreshable { await refresh() }
    .liveRefresh(enabled: host.connection == .ready && isActive, every: .seconds(5)) { await refresh() }
  }

  private func header(_ run: ArgusProtocol.CiRun) -> some View {
    Card {
      HStack(spacing: 6) {
        MutedText("\(run.workflowName) #\(Int(run.number))", lineLimit: 1)
        Spacer(minLength: 4)
        Badge(label: run.status.title, tone: run.status.tone)
      }
      BodyText(run.title, lineLimit: 3)
      HStack(spacing: 8) {
        if let branch = run.branch {
          Label(branch, systemImage: Icon.branch).lineLimit(1).truncationMode(.middle)
        }
        Text(run.shortSha)
      }
      .font(.caption.monospaced())
      .foregroundStyle(theme.textSecondary)
      MutedText(meta(run), lineLimit: 2)
    }
  }

  private func meta(_ run: ArgusProtocol.CiRun) -> String {
    var parts = [CiRunRow.event(run.event), "by \(run.actor)", PullRequestLabels.relative(run.createdAt)]
    if let duration = run.duration() { parts.append(CiDates.duration(duration)) }
    if run.attempt > 1 { parts.append("attempt \(Int(run.attempt))") }
    return parts.joined(separator: " · ")
  }

  @ViewBuilder
  private func actions(_ run: ArgusProtocol.CiRun) -> some View {
    HStack(spacing: 8) {
      if run.status.isActive {
        Btn(label: "Cancel run", tone: .danger, small: true, icon: Icon.stop, hugs: true, busy: busy) {
          confirmingCancel = true
        }
      } else {
        Btn(label: "Rerun all jobs", tone: .secondary, small: true, icon: Icon.refresh, hugs: true, busy: busy) {
          act("Rerunning every job.") { await rerun(failedOnly: false) }
        }
        if run.status == .failure {
          Btn(label: "Rerun failed jobs", tone: .secondary, small: true, icon: Icon.refresh, hugs: true) {
            act("Rerunning the failed jobs.") { await rerun(failedOnly: true) }
          }
        }
      }
      Spacer(minLength: 0)
    }
    .disabled(busy)
  }

  private func act(_ success: String, _ work: @escaping () async -> Bool) {
    busy = true
    Task {
      if await work() { note = success }
      busy = false
      await refresh()
    }
  }

  private func rerun(failedOnly: Bool) async -> Bool {
    await host.rerunActionsRun(sessionId: sessionId, runId: runId, failedOnly: failedOnly)
  }

  private func cancel() async -> Bool {
    await host.cancelActionsRun(sessionId: sessionId, runId: runId)
  }

  private func refresh() async {
    do {
      async let fetchedRun = host.actionsRun(sessionId: sessionId, runId: runId)
      async let fetchedJobs = host.actionsJobs(sessionId: sessionId, runId: runId)
      let (nextRun, nextJobs) = try await (fetchedRun, fetchedJobs)
      guard !Task.isCancelled else { return }
      run = nextRun
      jobs = nextJobs
      error = nil
      if !nextRun.status.isActive { note = nil }
      await loadAnnotations(nextJobs)
    } catch {
      guard !Task.isCancelled, !HostStore.isCancellation(error) else { return }
      self.error = HostStore.describe(error)
    }
  }

  /// A finished job's notes don't change, so each is read once.
  private func loadAnnotations(_ jobs: [ArgusProtocol.CiJob]) async {
    for job in jobs where !job.status.isActive && annotations[Int(job.id)] == nil {
      let notes = (try? await host.actionsAnnotations(sessionId: sessionId, jobId: Int(job.id))) ?? []
      annotations[Int(job.id)] = notes.bySeverity
    }
  }
}

/// One job's log, as the Mac's `/git/actions?run=&job=`: GitHub's timestamps
/// dropped, following its end. A job still running has no log yet.
struct ActionsJobLogView: View {
  @Environment(HostStore.self) private var host

  let sessionId: String
  let runId: Int
  let jobId: Int
  let label: String

  @State private var job: ArgusProtocol.CiJob?
  @State private var lines: [String]?
  @State private var truncated = false
  @State private var error: String?

  var body: some View {
    Group {
      if let lines {
        CiLogView(lines: lines, truncated: truncated)
      } else if let error {
        EmptyState(icon: Icon.warning, title: "Couldn't read the log", body: error, selectable: true)
      } else if let job, job.status.isActive {
        EmptyState(
          icon: Icon.clock, title: "\(job.status.title)",
          body: "The log shows here once this job finishes.")
      } else {
        Loading(label: "Reading the log")
      }
    }
    .navigationTitle(label)
    .navigationBarTitleDisplayMode(.inline)
    .task(id: jobId) { await refresh() }
    .liveRefresh(enabled: host.connection == .ready && lines == nil && error == nil, every: .seconds(5)) {
      await refresh()
    }
  }

  private func refresh() async {
    do {
      let current = try await host.actionsJobs(sessionId: sessionId, runId: runId).first { Int($0.id) == jobId }
      guard !Task.isCancelled else { return }
      job = current
      guard current?.hasLog != false else { return }
      let log = try await host.actionsJobLog(sessionId: sessionId, jobId: jobId)
      guard !Task.isCancelled else { return }
      lines = CiLog.display(log.text)
      truncated = log.truncated
    } catch {
      guard !Task.isCancelled, !HostStore.isCancellation(error) else { return }
      self.error = HostStore.describe(error)
    }
  }
}

extension ActionsRunView {
  func focused(_ jobs: [ArgusProtocol.CiJob]) -> [ArgusProtocol.CiJob] {
    guard let focusJob else { return jobs }
    return jobs.filter { Int($0.id) == focusJob } + jobs.filter { Int($0.id) != focusJob }
  }
}

/// A pull request check's run: the project's session the checks read named opens it, as a session's
/// Actions run; a repository that's no project here offers it on GitHub.
struct PullRequestRunView: View {
  @Environment(HostStore.self) private var host
  @Environment(\.openURL) private var openURL
  let repo: String
  let number: Int
  let runId: Int
  let jobId: Int?
  @State private var card: ArgusProtocol.CiChecksCard?
  @State private var failed = false

  var body: some View {
    Group {
      if let sessionId = card?.sessionId {
        ActionsRunView(sessionId: sessionId, runId: runId, label: "#\(number) checks", focusJob: jobId)
      } else if card != nil || failed {
        Screen {
          MutedText("No project on the computer has \(repo), so this run opens on GitHub.")
          if let url = CiCards.githubURL(repo: repo, runId: runId, jobId: jobId) {
            Btn(label: "Open on GitHub", tone: .ghost, small: true, icon: Icon.openExternal) { openURL(url) }
          }
        }
        .navigationTitle("#\(number) checks")
      } else {
        Screen { Loading(label: "Reading the run") }
      }
    }
    .task {
      do {
        card = try await host.ciChecksCard(repo: repo, number: number, sessionId: nil, source: .pullRequest)
      } catch {
        failed = true
      }
    }
  }
}
