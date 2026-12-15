import ArgusCore
import Testing

struct WatchedCiTests {
  @Test(arguments: [
    ("gh run watch 91", WatchedCi.run(repo: nil, runId: 91)),
    ("gh run watch 91 --exit-status -i 10", .run(repo: nil, runId: 91)),
    ("gh -R acme/web run watch 91", .run(repo: "acme/web", runId: 91)),
    ("gh run watch --repo=acme/web 91 && echo done", .run(repo: "acme/web", runId: 91)),
    ("gh pr checks 482 --watch", .checks(repo: nil, number: 482)),
    ("gh pr checks --watch --fail-fast", .checks(repo: nil, number: nil)),
    ("gh pr checks 482 --watch -R acme/web", .checks(repo: "acme/web", number: 482)),
  ])
  func reads(command: String, want: WatchedCi) {
    #expect(WatchedCi(command: command) == want)
  }

  @Test(arguments: [
    "gh run watch", "gh pr checks 482", "gh pr checks feat/x --watch", "gh run view 91", "echo gh run watch 91",
    "gh run watch 91 -R not-a-repo",
  ])
  func ignores(command: String) {
    #expect(WatchedCi(command: command) == nil)
  }
}
