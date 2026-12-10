import Foundation
import Testing

@testable import ArgusCore

struct SessionDiffScopeTests {
  private let turns = [
    SessionTurn(number: 1, checkpointId: "a", agentId: "x", prompt: "First", timestamp: 1),
    SessionTurn(number: 2, checkpointId: "b", agentId: "x", prompt: "Second", timestamp: 2),
  ]

  @Test func readsItsModeBack() {
    for scope in [
      SessionDiffScope.uncommitted, .branch, .pullRequest, .lastTurn, .turn(turns[0]), .stack, .layer("feat/b"),
    ] {
      #expect(SessionDiffScope(mode: scope.mode, turns: turns) == scope)
    }
  }

  @Test func aTurnThatsGoneReadsAsTheLastTurn() {
    #expect(SessionDiffScope(mode: "turn:gone", turns: turns) == .lastTurn)
  }

  @Test func wiresAPinnedTurnAsItsCheckpoint() {
    #expect(SessionDiffScope.wire(mode: "turn:b") == ("turn", "b", nil))
    #expect(SessionDiffScope.wire(mode: "working") == ("working", nil, nil))
  }

  @Test func wiresAStackLayerAsItsBranch() {
    #expect(SessionDiffScope.wire(mode: "layer:feat/b") == ("layer", nil, "feat/b"))
    #expect(SessionDiffScope.wire(mode: "stack") == ("stack", nil, nil))
    #expect(SessionDiffScope.layer("feat/b").reviewScope(in: turns) == "changes on stack layer `feat/b`")
    #expect(SessionDiffScope.layer("feat/b").kind == .layer)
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

struct SessionBranchStackTests {
  @Test func namesLayersWithoutThePrefixTheyShare() {
    func layer(_ b: String, _ p: String?, current: Bool = false) -> SessionBranchStack.Layer {
      .init(branch: b, parent: p, commitCount: 1, isCurrent: current, depth: 0)
    }
    let stack = SessionBranchStack(trunk: "main", layers: [
      layer("douwe/engage-273-10-discussions-tab", nil),
      layer("douwe/engage-273-11-parents-guide-tab", "douwe/engage-273-10-discussions-tab", current: true),
      layer("rw-top", "douwe/engage-273-10-discussions-tab"),
    ])
    #expect(stack.sharedPrefix == "douwe/engage-273-")
    #expect(stack.layers.map(stack.shortName) == ["10-discussions-tab", "11-parents-guide-tab", "rw-top"])
  }

  @Test func decodesLayersAndDropsUnknownHealth() throws {
    let json = """
      {"trunk":"main","layers":[
        {"branch":"a","tip":"1","base":"0","parent":null,"commit_count":2,"pull_request":null,"health":[],"is_current":false,"depth":0},
        {"branch":"b","tip":"2","base":"1","parent":"a","commit_count":1,
         "pull_request":{"number":12,"state":"open","url":"https://x/12"},
         "health":["needs_restack","something_new"],"is_current":true,"depth":1}
      ]}
      """
    let stack = try JSONDecoder().decode(SessionBranchStack.self, from: Data(json.utf8))
    #expect(stack.layers.count == 2)
    #expect(stack.current?.branch == "b")
    #expect(stack.layer("b")?.health == [.needsRestack])
    #expect(stack.layer("b")?.healthNote == "Needs restack")
    #expect(stack.layer("b")?.pullRequest?.number == 12)
  }
}
