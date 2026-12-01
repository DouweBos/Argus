import Testing

@testable import ArgusCore

struct SessionDiffScopeTests {
  private let turns = [
    SessionTurn(number: 1, checkpointId: "a", agentId: "x", prompt: "First", timestamp: 1),
    SessionTurn(number: 2, checkpointId: "b", agentId: "x", prompt: "Second", timestamp: 2),
  ]

  @Test func readsItsModeBack() {
    for scope in [SessionDiffScope.uncommitted, .branch, .pullRequest, .lastTurn, .turn(turns[0])] {
      #expect(SessionDiffScope(mode: scope.mode, turns: turns) == scope)
    }
  }

  @Test func aTurnThatsGoneReadsAsTheLastTurn() {
    #expect(SessionDiffScope(mode: "turn:gone", turns: turns) == .lastTurn)
  }

  @Test func wiresAPinnedTurnAsItsCheckpoint() {
    #expect(SessionDiffScope.wire(mode: "turn:b") == ("turn", "b"))
    #expect(SessionDiffScope.wire(mode: "working") == ("working", nil))
  }

  @Test func reviewCommentsNameTheTurnByNumber() {
    #expect(SessionDiffScope.lastTurn.reviewScope(in: turns) == "changes from turn 2")
    #expect(SessionDiffScope.turn(turns[0]).reviewScope(in: turns) == "changes from turn 1")
  }

  @Test func pullRequestCommentsNameTheNumberAndPushedHead() {
    #expect(
      SessionDiffScope.pullRequestReviewScope(number: 482, headSha: "8d716d239ae7bf44") == "pull request #482 at 8d716d2")
    #expect(SessionDiffScope.pullRequestReviewScope(number: 482, headSha: nil) == "pull request #482 as pushed")
    #expect(SessionDiffScope.pullRequest.kind == .pullRequest)
  }

  @MainActor
  @Test func pullRequestDiffCarriesItsPushedHead() async throws {
    let store = HostStore()
    let backend = FakeBackend()
    backend.reply(.sessionsDiff, #"{"diff":"","base_branch":"main","head_sha":"8d716d2","moved":true}"#)
    await store.attach(backend)
    let diff = try await store.loadScopedDiff(sessionId: "s-1", mode: "pull_request")
    #expect(diff.headSha == "8d716d2")
    #expect(diff.moved)
  }
}
