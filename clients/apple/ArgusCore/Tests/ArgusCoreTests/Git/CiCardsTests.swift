import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

@MainActor
struct CiCardsTests {
  private typealias Row = ArgusProtocol.CiCardRow
  private static let now = Date(timeIntervalSince1970: 1_800_000_000)

  private static func iso(_ ago: TimeInterval) -> String { now.addingTimeInterval(-ago).formatted(.iso8601) }

  private static func row(_ id: String, _ status: ArgusProtocol.CiStatus, started: TimeInterval? = nil) -> Row {
    Row(id: id, name: id, status: status, startedAt: started.map(iso))
  }

  private static func run(_ status: ArgusProtocol.CiStatus, attempt: Double = 1) -> ArgusProtocol.CiRun {
    ArgusProtocol.CiRun(
      id: 91, number: 1482, attempt: attempt, title: "Fix the login loop", workflowId: 1, workflowName: "CI",
      workflowPath: ".github/workflows/ci.yml", event: "pull_request", branch: "feat/login", headSha: "abc",
      status: status, actor: "maya", createdAt: iso(150), updatedAt: iso(30),
      startedAt: status == .queued ? nil : iso(130), url: "https://github.com/acme/web/actions/runs/91")
  }

  private static func card(_ status: ArgusProtocol.CiStatus, rows: [Row] = []) -> ArgusProtocol.CiRunCard {
    ArgusProtocol.CiRunCard(repo: "acme/web", run: run(status), rows: rows, unavailable: nil, sessionId: nil)
  }

  @Test func refreshesWhileQueuedOrRunning() {
    #expect(CiCards.isActive(Self.card(.queued)))
    #expect(CiCards.isActive(Self.card(.inProgress)))
    #expect(!CiCards.isActive(Self.card(.success)))
    #expect(!CiCards.isActive(ArgusProtocol.CiRunCard(rows: [], unavailable: .notFound)))
    let checks = ArgusProtocol.CiChecksCard(rows: [Self.row("a", .success), Self.row("b", .queued)])
    #expect(CiCards.isActive(checks))
    #expect(!CiCards.isActive(ArgusProtocol.CiChecksCard(rows: [Self.row("a", .failure)])))
  }

  @Test func listsChecksOnlyWhenPendingOrFailing() {
    #expect(!CiCards.needsRows([Self.row("a", .success), Self.row("b", .skipped)]))
    #expect(CiCards.needsRows([Self.row("a", .success), Self.row("b", .inProgress)]))
    #expect(CiCards.needsRows([Self.row("a", .failure)]))
  }

  @Test func capsRowsAtFiveAndCountsTheRest() {
    let rows = (1...7).map { Self.row("j\($0)", .success) }
    let shown = CiCards.shown(rows, expanded: false)
    #expect(shown.rows.map(\.id) == ["j1", "j2", "j3", "j4", "j5"])
    #expect(shown.hidden == 2)
    #expect(CiCards.moreLabel(shown.hidden) == "2 more jobs")
    #expect(CiCards.moreLabel(1) == "1 more job")
    #expect(CiCards.shown(rows, expanded: true).rows.count == 7)
    #expect(CiCards.shown(Array(rows.prefix(5)), expanded: false).hidden == 0)
  }

  @Test func countsFinishedJobsAndFillsTheBarFromTheStart() {
    let rows = [
      Self.row("f", .failure), Self.row("r", .inProgress), Self.row("q", .queued), Self.row("s", .success),
      Self.row("k", .skipped),
    ]
    #expect(CiCards.progressLabel(rows) == "3 of 5 jobs done")
    #expect(CiCards.segments(rows) == [.failure, .success, .skipped, .inProgress, .queued])
  }

  @Test func foldsAFinishedRunThatPassed() {
    #expect(CiCards.folds(Self.run(.success)))
    #expect(CiCards.folds(Self.run(.skipped)))
    #expect(!CiCards.folds(Self.run(.failure)))
    #expect(!CiCards.folds(Self.run(.cancelled)))
    let rows = (1...7).map { Self.row("j\($0)", .success) }
    #expect(CiCards.foldedLabel(rows, status: .success) == "7 jobs passed")
  }

  @Test func cancelledRunCancelsTheJobsThatNeverFinished() {
    let card = Self.card(.cancelled, rows: [Self.row("a", .success), Self.row("b", .inProgress), Self.row("c", .queued)])
    #expect(CiCards.rows(of: card).map(\.status) == [.success, .cancelled, .cancelled])
  }

  @Test func formatsElapsedTime() {
    #expect(CiCards.elapsed(Self.run(.queued), now: Self.now) == "Queued 2m")
    #expect(CiCards.elapsed(Self.run(.inProgress), now: Self.now) == "2m 10s")
    #expect(CiCards.elapsed(Self.run(.success), now: Self.now) == "1m 40s")
    #expect(CiCards.duration(Self.row("a", .inProgress, started: 65), now: Self.now) == "1m 05s")
    #expect(CiCards.duration(Self.row("a", .queued), now: Self.now) == nil)
    #expect(CiCards.short(3 * 3600 + 120) == "3h 2m")
    #expect(CiCards.updatedLabel(Self.now.addingTimeInterval(-185), now: Self.now) == "Updated 3m ago")
    #expect(CiCards.updatedLabel(Self.now.addingTimeInterval(-5), now: Self.now) == "Updated just now")
  }

  @Test func namesTheRunningOrFailingStep() {
    var row = Self.row("Build", .inProgress)
    row.step = .init(name: "pnpm build", number: 4, count: 9)
    #expect(CiCards.stepLabel(row) == "pnpm build · step 4 of 9")
    row.status = .success
    #expect(CiCards.stepLabel(row) == nil)
    #expect(CiCards.subtitle(Self.run(.queued, attempt: 2)) == "feat/login · pull request · attempt 2")
  }

  @Test func aScopedGrantHidesTheCard() {
    let denied = GatewayErrorPayload(code: "capability_denied", message: "no")
    #expect(CiCards.hidesCard(after: Transport.TransportError.gateway(denied)))
    #expect(CiCards.hidesCard(after: denied))
    #expect(!CiCards.hidesCard(after: Transport.TransportError.gateway(.init(code: "not_found", message: "no"))))
    #expect(!CiCards.hidesCard(after: CancellationError()))
  }

  @Test func readsOnlyWhileSeen() {
    #expect(CiCards.reads(onScreen: true, inBackground: false, windowVisible: true))
    #expect(CiCards.reads(onScreen: true, inBackground: false, windowVisible: nil))
    #expect(!CiCards.reads(onScreen: true, inBackground: false, windowVisible: false))
    #expect(!CiCards.reads(onScreen: false, inBackground: false, windowVisible: true))
    #expect(!CiCards.reads(onScreen: true, inBackground: true, windowVisible: true))
  }

  @Test func foldedTurnKeepsItsCiWatches() throws {
    func call(_ id: String, _ command: String) throws -> RemoteToolCall {
      let json = #"{"id":"\#(id)","name":"Bash","input":{"command":"\#(command)"},"result_blocks":[],"status":"done"}"#
      return try JSONDecoder().decode(RemoteToolCall.self, from: Data(json.utf8))
    }
    let message = RemoteMessage(
      id: "m1", role: .assistant, textBlocks: [],
      toolCalls: [try call("c1", "gh run watch 91"), try call("c2", "ls"), try call("c3", "gh pr checks --watch")])
    #expect(WorkLog(id: "w", messages: [message]).ciWatches.map(\.id) == ["c1", "c3"])
  }

  @Test func opensInTheSessionOrOnGitHub() {
    #expect(
      CiRunTarget(sessionId: "s1", repo: "acme/web", runId: 91, jobId: 7).destination
        == .route(.sessionGit(id: "s1", view: .actions(run: 91, job: 7))))
    #expect(
      CiRunTarget(sessionId: nil, repo: "acme/web", runId: 91).destination
        == .web(URL(string: "https://github.com/acme/web/actions/runs/91")!))
    #expect(
      CiRunTarget(sessionId: "s1", repo: "acme/web", runId: nil, url: "https://vercel.com/acme/web/abc").destination
        == .web(URL(string: "https://vercel.com/acme/web/abc")!))
  }
}

@MainActor
struct CiCardFeedTests {
  private final class Reads: @unchecked Sendable {
    var answers: [Result<Int, Error>]
    var count = 0
    init(_ answers: [Result<Int, Error>]) { self.answers = answers }
    func next() throws -> Int {
      count += 1
      return try answers.removeFirst().get()
    }
  }

  private struct Boom: Error {}

  @Test func readsOnceWhenFinished() async {
    let reads = Reads([.success(1)])
    let feed = CiCardFeed<Int>(key: "test:\(UUID())")
    await feed.follow(read: { try reads.next() }, isActive: { _ in false }, interval: .milliseconds(1))
    #expect(reads.count == 1)
    #expect(feed.card == 1)
  }

  @Test func readsAgainWhileActive() async {
    let reads = Reads([.success(0), .success(0), .success(5)])
    let feed = CiCardFeed<Int>(key: "test:\(UUID())")
    await feed.follow(read: { try reads.next() }, isActive: { $0 == 0 }, interval: .milliseconds(1))
    #expect(reads.count == 3)
    #expect(feed.card == 5)
    #expect(!feed.stale)
  }

  @Test func keepsTheLastStateWhenAReadFailsOrIsThrottled() async {
    let reads = Reads([.success(0), .failure(Boom()), .success(-1), .success(2)])
    let feed = CiCardFeed<Int>(key: "test:\(UUID())")
    var before: [(card: Int?, stale: Bool)] = []
    await feed.follow(
      read: { @MainActor in
        before.append((feed.card, feed.stale))
        return try reads.next()
      },
      isActive: { $0 == 0 }, isThrottled: { $0 < 0 }, interval: .milliseconds(1), maxBackoff: .milliseconds(4))
    #expect(before.map(\.card) == [nil, 0, 0, 0])
    #expect(before.map(\.stale) == [false, false, true, true])
    #expect(feed.card == 2)
    #expect(!feed.stale)
  }

  @Test func aDeniedReadHidesTheCardAndStops() async {
    let reads = Reads([.failure(Transport.TransportError.gateway(.init(code: "capability_denied", message: "no")))])
    let key = "test:\(UUID())"
    let feed = CiCardFeed<Int>(key: key)
    await feed.follow(read: { try reads.next() }, isActive: { _ in true }, interval: .milliseconds(1))
    #expect(feed.denied)
    #expect(reads.count == 1)
    // Back on screen: still hidden, no read.
    let again = CiCardFeed<Int>(key: key)
    await again.follow(read: { try reads.next() }, isActive: { _ in true }, interval: .milliseconds(1))
    #expect(again.denied)
    #expect(reads.count == 1)
  }

  @Test func showsACachedCardAtOnce() async {
    let key = "test:\(UUID())"
    let first = CiCardFeed<Int>(key: key)
    await first.follow(read: { 3 }, isActive: { _ in false }, interval: .milliseconds(1))
    let second = CiCardFeed<Int>(key: key)
    #expect(second.card == 3)
    #expect(second.lastRead != nil)
  }
}
