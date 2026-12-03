import ArgusKit
import Testing

@testable import ArgusUI

@Suite("Pull request labels")
struct PullRequestLabelsTests {
  @Test("reasons and review decisions read as words")
  func labels() {
    #expect(PullRequestLabels.reason("team") == "Team review")
    #expect(PullRequestLabels.reason("assignee") == "Assignee")
    #expect(PullRequestLabels.review("CHANGES_REQUESTED")?.label == "Changes requested")
    #expect(PullRequestLabels.review("WHATEVER") == nil)
  }

  @Test("numbers past 999 read without a thousands separator, with GitLab's sign")
  func refs() {
    let github = "https://github.com/a/b/pull/5323"
    let gitlab = "https://gitlab.com/a/b/-/merge_requests/12345"
    #expect(PullRequestLabels.ref(number: 5323, url: github) == "#5323")
    #expect(PullRequestLabels.ref(number: 5323, url: nil) == "#5323")
    #expect(PullRequestLabels.ref(number: 12345, url: gitlab) == "!12345")
    #expect(PullRequestLabels.noun(github) == "Pull request")
    #expect(PullRequestLabels.noun(gitlab) == "Merge request")
    #expect(PullRequestLabels.state(RemoteSessionPullRequest(number: 5323, state: .open, url: github)) == "Pull request #5323 · Open")
    #expect(PullRequestLabels.state(RemoteSessionPullRequest(number: 12345, state: .merged, url: gitlab)) == "Merge request !12345 · Merged")
  }

  @Test("a missing or signed-out gh says how to fix it")
  func explain() {
    #expect(PullRequestLabels.explain("spawn gh ENOENT").contains("gh auth login"))
    #expect(PullRequestLabels.explain("You are not logged into any GitHub hosts").contains("isn't signed in"))
    #expect(PullRequestLabels.explain("rate limited") == "rate limited")
  }
}
