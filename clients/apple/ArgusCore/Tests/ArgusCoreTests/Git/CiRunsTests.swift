import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct CiRunsTests {
  @Test func stripsTimestampsAndGroupMarkers() {
    let raw = """
      \u{FEFF}2024-05-01T10:00:00.1234567Z ##[group]Run actions/checkout@v4
      2024-05-01T10:00:00.2000000Z with:
      2024-05-01T10:00:01.0000000Z ##[endgroup]
      2024-05-01T10:00:02Z ##[error]Process completed with exit code 1.
      2024-05-01T10:00:03.5Z ##[warning]Node 16 is deprecated
      not a timestamp line

      """
    #expect(
      CiLog.display(raw) == [
        "Run actions/checkout@v4", "with:", "Error: Process completed with exit code 1.",
        "Warning: Node 16 is deprecated", "not a timestamp line",
      ])
  }

  @Test func keepsLinesThatOnlyLookLikeTimestamps() {
    #expect(CiLog.stripTimestamp("2024-05-01 is a date") == "2024-05-01 is a date")
    #expect(CiLog.stripTimestamp("2024-05-01T10:00:00Z") == "")
  }

  @Test func activeStatusesPoll() {
    #expect(ArgusProtocol.CiStatus.queued.isActive)
    #expect(ArgusProtocol.CiStatus.inProgress.isActive)
    #expect(!ArgusProtocol.CiStatus.failure.isActive)
    #expect(ArgusProtocol.CiStatus.inProgress.title == "In progress")
  }

  @Test func parsesDatesWithAndWithoutFractions() {
    #expect(CiDates.parse("2024-05-01T10:00:00Z") != nil)
    #expect(CiDates.parse("2024-05-01T10:00:00.123Z") != nil)
    #expect(CiDates.parse("") == nil)
    #expect(CiDates.parse(nil) == nil)
  }

  @Test func formatsDurations() {
    #expect(CiDates.duration(42) == "42s")
    #expect(CiDates.duration(187) == "3m 07s")
    #expect(CiDates.duration(4320) == "1h 12m")
  }

  @Test func finishedRunsLastUntilTheirUpdate() {
    let run = ArgusProtocol.CiRun(
      id: 1, number: 2, attempt: 1, title: "t", workflowId: 3, workflowName: "CI", workflowPath: ".github/workflows/ci.yml",
      event: "push", branch: "main", headSha: "abcdef1234", status: .success, actor: "maya",
      createdAt: "2024-05-01T10:00:00Z", updatedAt: "2024-05-01T10:03:07Z", startedAt: "2024-05-01T10:00:00Z", url: "")
    #expect(run.duration() == 187)
    #expect(run.shortSha == "abcdef1")
  }

  /// The gallery's runs read as the host would send them.
  @Test func galleryFixturesDecode() throws {
    func decode<C: RemoteCommand>(_: C.Type, _ fixtures: [String: String]) throws -> C.Result {
      try ProtocolCodec.decoder.decode(C.Result.self, from: Data(fixtures[C.name]!.utf8))
    }
    let failed = GalleryFixtures.actions(.failed)
    let runs = try decode(ArgusProtocol.Methods.ActionsRuns.self, failed)
    #expect(runs.runs.count == 12)
    #expect(runs.runs.contains { $0.status == .queued })
    #expect(try decode(ArgusProtocol.Methods.ActionsRun.self, failed).run.status == .failure)
    #expect(try decode(ArgusProtocol.Methods.ActionsAnnotations.self, failed).annotations.count == 3)
    let jobs = try decode(ArgusProtocol.Methods.ActionsJobs.self, GalleryFixtures.actions(.running)).jobs
    #expect(jobs.contains { $0.status == .inProgress })
    let log = try decode(ArgusProtocol.Methods.ActionsJobLog.self, failed).log
    #expect(CiLog.display(log.text).last == "Error: Process completed with exit code 1.")
    #expect(CiLog.display(log.text).first == "Run pnpm test")
    let key = "\(ArgusProtocol.Methods.ActionsDispatchForm.name)?path=.github/workflows/release.yml"
    let form = try ProtocolCodec.decoder.decode(
      ArgusProtocol.Methods.ActionsDispatchForm.Result.self, from: Data(failed[key]!.utf8)
    ).form
    #expect(Set(form.inputs.map(\.type.rawValue)) == ["string", "choice", "boolean", "number", "environment"])
    #expect(GalleryFixtures.actionsWorkflows.count == 5)
  }
}

struct CiDispatchTests {
  private let form = ArgusProtocol.CiDispatchForm(
    dispatchable: true,
    inputs: [
      .init(name: "env", description: "", required: true, default: "", type: .choice, options: ["staging", "prod"]),
      .init(name: "dry", description: "", required: false, default: "", type: .boolean, options: []),
      .init(name: "count", description: "", required: false, default: "3", type: .number, options: []),
      .init(name: "note", description: "", required: true, default: "", type: .string, options: []),
    ], unreadable: false)

  @Test func prefillsDefaults() {
    let values = CiDispatchValues(form)
    #expect(values["env"] == "staging")
    #expect(values["dry"] == "false")
    #expect(values["count"] == "3")
    #expect(values["note"] == "")
  }

  @Test func flagsMissingAndBadAnswers() {
    var values = CiDispatchValues(form)
    #expect(values.problems(form) == ["note"])
    values["note"] = "hi"
    values["count"] = "three"
    #expect(values.problems(form) == ["count"])
  }

  @Test func sendsOnlyAnswers() {
    var values = CiDispatchValues(form)
    values["note"] = " hi "
    #expect(values.inputs(form) == ["env": "staging", "dry": "false", "count": "3", "note": "hi"])
  }

  @Test func sortsAnnotationsBySeverity() {
    let notes: [ArgusProtocol.CiAnnotation] = [
      .init(level: .notice, message: "n"), .init(level: .failure, message: "f1"),
      .init(level: .warning, message: "w"), .init(level: .failure, message: "f2"),
    ]
    #expect(notes.bySeverity.map(\.message) == ["f1", "f2", "w", "n"])
  }
}
