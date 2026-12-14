import ArgusCore
import ArgusKit
import Foundation
import GroveKit
import Testing

@testable import Argus

struct CIMappingTests {
  private func run(
    id: Double, branch: String?, sha: String, workflow: Double, status: ArgusProtocol.CiStatus
  ) -> ArgusProtocol.CiRun {
    ArgusProtocol.CiRun(
      id: id, number: 12, attempt: 2, title: "Fix the merge", workflowId: workflow, workflowName: "CI \(Int(workflow))",
      workflowPath: ".github/workflows/ci.yml", event: "push", branch: branch, headSha: sha, status: status,
      actor: "maya", createdAt: "2024-05-01T10:00:00Z", updatedAt: "2024-05-01T10:03:07.250Z",
      startedAt: "2024-05-01T10:00:00Z", url: "https://github.com/acme/luma/actions/runs/\(Int(id))")
  }

  @Test func mapsEveryStatus() {
    let pairs: [(ArgusProtocol.CiStatus, CIRunStatus)] = [
      (.queued, .queued), (.inProgress, .inProgress), (.success, .success), (.failure, .failure),
      (.cancelled, .cancelled), (.skipped, .skipped), (.neutral, .neutral),
    ]
    for (wire, kit) in pairs {
      #expect(CIMapping.status(wire) == kit)
      #expect(CIMapping.status(kit) == wire)
    }
    #expect(CIMapping.status(ArgusProtocol.CiStatus(rawValue: "waiting")) == .neutral)
  }

  @Test func mapsARun() {
    let mapped = CIMapping.run(run(id: 7, branch: "main", sha: "abcdef12", workflow: 3, status: .success))
    #expect(mapped.id == 7)
    #expect(mapped.attempt == 2)
    #expect(mapped.workflowID == 3)
    #expect(mapped.workflowPath == ".github/workflows/ci.yml")
    #expect(mapped.duration() == 187.25)
    #expect(mapped.webURL.hasSuffix("/runs/7"))
  }

  @Test func clampsTheQuery() {
    let query = CIMapping.query(CIRunQuery(workflowID: 4, branch: "main", status: .failure, limit: 500, page: 0))
    #expect(query.workflowId == 4)
    #expect(query.branch == "main")
    #expect(query.status == .failure)
    #expect(query.limit == 100)
    #expect(query.page == 1)
  }

  @Test func mapsJobsStepsAndAnnotations() {
    let job = CIMapping.job(
      ArgusProtocol.CiJob(
        id: 5, runId: 7, name: "test", status: .inProgress, startedAt: "2024-05-01T10:00:00Z", completedAt: nil,
        steps: [ArgusProtocol.CiStep(number: 1, name: "Checkout", status: .success)], url: ""))
    #expect(job.status == .inProgress)
    #expect(job.completedDate == nil)
    #expect(job.steps.map(\.name) == ["Checkout"])

    let note = CIMapping.annotation(
      ArgusProtocol.CiAnnotation(level: .warning, message: "Node 16", path: "a.ts", line: 3), jobID: 5, index: 1)
    #expect(note.level == .warning)
    #expect(note.line == 3)
    #expect(note.id == "5-1")
  }

  /// Branch rows read the newest commit's runs, the worst one deciding.
  @Test func indexesBranchStatuses() {
    let runs = [
      run(id: 3, branch: "main", sha: "new", workflow: 1, status: .success),
      run(id: 2, branch: "main", sha: "new", workflow: 2, status: .failure),
      run(id: 1, branch: "main", sha: "old", workflow: 1, status: .failure),
      run(id: 4, branch: nil, sha: "x", workflow: 1, status: .failure),
    ].map(CIMapping.run)
    let index = BranchCIStatus.index(runs)
    #expect(index.keys.sorted() == ["main"])
    #expect(index["main"]?.status == .failure)
  }

  @MainActor
  @Test func onlyGitHubRemotesHaveCI() throws {
    let hosting = ArgusRepositoryHosting(repoRoot: "/r", backend: GalleryBackend([:]))
    let github = [RemoteInfo(id: "origin", name: "origin", url: "git@github.com:acme/luma.git")]
    let gitlab = [RemoteInfo(id: "origin", name: "origin", url: "https://gitlab.com/acme/luma.git")]
    #expect(hosting.service(of: github) == .github)
    #expect(hosting.service(of: []) == nil)
    #expect((try? hosting.ciHost(for: github)) != nil)
    #expect(throws: HostingError.ciUnsupported(.gitlab)) { try hosting.ciHost(for: gitlab) }
    #expect(throws: HostingError.noHostedRemote) { try hosting.ciHost(for: []) }
  }
}
