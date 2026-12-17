import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct PullRequestChecksTests {
  private func row(_ status: ArgusProtocol.CiStatus, _ over: (inout ArgusProtocol.CiCardRow) -> Void = { _ in })
    -> ArgusProtocol.CiCardRow
  {
    var row = ArgusProtocol.CiCardRow(id: status.rawValue, name: "Integration", status: status)
    over(&row)
    return row
  }

  private let now = try! Date("2026-12-16T12:00:00Z", strategy: .iso8601)

  @Test func groupsFailingInProgressSkippedPassedWithTheFirstTwoOpen() {
    let groups = PullRequestChecks.groups([
      row(.success), row(.skipped), row(.inProgress), row(.failure), row(.queued), row(.neutral), row(.cancelled),
    ])
    #expect(groups.map(\.label) == ["2 failing checks", "2 in progress checks", "2 skipped checks", "1 successful check"])
    #expect(groups.map(\.kind.startsOpen) == [true, true, false, false])
  }

  @Test func namesAnActionsJobByItsWorkflowAndEvent() {
    let job = row(.queued) {
      $0.workflow = "Run tests"
      $0.event = "pull_request"
    }
    #expect(PullRequestChecks.title(job) == "Run tests / Integration (pull_request)")
    #expect(PullRequestChecks.title(row(.success)) == "Integration")
  }

  @Test func saysWhenItStartedOrHowLongItTook() {
    let running = row(.inProgress) {
      $0.startedAt = "2026-12-16T11:53:00Z"
      $0.description = "This check has started..."
    }
    #expect(PullRequestChecks.detail(running, now: now) == "Started 7 minutes ago — This check has started...")
    #expect(PullRequestChecks.detail(row(.skipped) { $0.completedAt = "2026-12-16T11:53:00Z" }, now: now) == "Skipped 7 minutes ago")
    let failed = row(.failure) {
      $0.startedAt = "2026-12-16T11:50:00Z"
      $0.completedAt = "2026-12-16T11:52:05Z"
    }
    #expect(PullRequestChecks.detail(failed, now: now) == "Failing after 2m")
  }

  @Test func opensAnActionsJobsRunAndOtherChecksOnTheWeb() {
    #expect(PullRequestChecks.target(row(.failure) { $0.runId = 9; $0.jobId = 4 }) == .run(runId: 9, jobId: 4))
    #expect(PullRequestChecks.target(row(.success) { $0.url = "https://vercel.example/p" }) == .web(URL(string: "https://vercel.example/p")!))
    #expect(PullRequestChecks.target(row(.success) { $0.url = "javascript:x" }) == nil)
  }

  @Test func readsThePullRequestsOwnChecksUntilTheLiveReadLands() {
    let checks = [
      ArgusProtocol.PullRequestCheck(
        conclusion: .timedOut, detailsUrl: "https://github.com/a/b/actions/runs/12/job/34", name: "Integration",
        status: .completed, description: nil, isRequired: true)
    ]
    let rows = PullRequestChecks.rows(live: nil, fallback: checks)
    #expect(rows.first?.status == .failure)
    #expect(rows.first?.runId == 12)
    #expect(rows.first?.jobId == 34)
    #expect(PullRequestChecks.requiredNames(checks) == ["Integration"])
  }

  @Test func readsThePhonesChecksInTheMacsShape() throws {
    let json = #"[{"name":"lint","status":"COMPLETED","conclusion":"FAILURE","required":true}]"#
    let remote = try JSONDecoder().decode([RemotePullRequestCheck].self, from: Data(json.utf8))
    let checks = PullRequestChecks.checks(of: remote)
    #expect(PullRequestChecks.rows(of: checks).first?.status == .failure)
    #expect(PullRequestChecks.requiredNames(checks) == ["lint"])
  }
}
