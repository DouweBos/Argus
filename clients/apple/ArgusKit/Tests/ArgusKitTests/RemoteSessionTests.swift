import Foundation
import Testing

@testable import ArgusKit

/// The computer sends `availability` only on newer builds, so the absent case
/// has to read as available — otherwise every session on an older computer
/// would render as if its drive had been pulled.
@Suite("RemoteSession availability")
struct RemoteSessionTests {

  private func decode(_ json: String) throws -> RemoteSession {
    try JSONDecoder().decode(RemoteSession.self, from: Data(json.utf8))
  }

  @Test("an older computer's session is available")
  func absent() throws {
    let session = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"feat","status":"ready"}
      """)

    #expect(session.availability == nil)
    #expect(!session.isUnavailable)
    #expect(session.volume == nil)
  }

  @Test("a connected session on an external drive names the drive")
  func external() throws {
    let session = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"feat","status":"ready",
       "availability":"available","volume":"Blackbox"}
      """)

    #expect(!session.isUnavailable)
    #expect(session.volume == "Blackbox")
  }

  @Test("a session on a disconnected drive names the drive")
  func unavailable() throws {
    let session = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"feat","status":"ready",
       "availability":"unavailable","unavailable_volume":"Blackbox"}
      """)

    #expect(session.isUnavailable)
    #expect(session.isDriveMissing)
    #expect(!session.isPaused)
    #expect(session.unavailableVolume == "Blackbox")
    // Still "ready": the session is fine, the drive is what is missing.
    #expect(session.status == .ready)
  }

  @Test("a paused session is unavailable but not missing a drive")
  func paused() throws {
    let session = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"feat","status":"ready",
       "availability":"unavailable","paused_at":1765000000000,"pause_transition":null,
       "pause_error":"Its branch feat is no longer on origin"}
      """)

    #expect(session.isUnavailable)
    #expect(session.isPaused)
    #expect(!session.isDriveMissing)
    #expect(session.pausedAt == 1_765_000_000_000)
    #expect(session.pauseTransition == nil)
    #expect(session.pauseError == "Its branch feat is no longer on origin")
  }

  @Test("a pause or resume under way decodes, and an unknown one reads as none")
  func pauseTransition() throws {
    let resuming = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"feat","status":"initializing",
       "pause_transition":"resuming"}
      """)
    #expect(resuming.pauseTransition == .resuming)
    #expect(!resuming.isPaused)

    let unknown = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"feat","status":"ready",
       "pause_transition":"hibernating"}
      """)
    #expect(unknown.pauseTransition == nil)
  }

  @Test("an older computer's session carries no pause")
  func noPause() throws {
    let session = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"feat","status":"ready"}
      """)
    #expect(!session.isPaused)
    #expect(session.pauseTransition == nil)
    #expect(session.pauseError == nil)
  }

  @Test("a session's pull request decodes with its state, and is nil when absent")
  func pullRequest() throws {
    let session = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"feat","status":"ready",
       "pull_request":{"number":12,"state":"merged","url":"https://github.com/o/r/pull/12"}}
      """)

    #expect(session.pullRequest == RemoteSessionPullRequest(number: 12, state: .merged, url: "https://github.com/o/r/pull/12"))
    let none = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"feat","status":"ready","pull_request":null}
      """)
    #expect(none.pullRequest == nil)
  }

  @Test("a session started from a Linear issue carries the issue")
  func linkedIssue() throws {
    let session = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"eng-1-fix","status":"ready",
       "linked_issue":{"source":"linear","identifier":"ENG-1","title":"Fix login",
       "url":"https://linear.app/acme/issue/ENG-1"}}
      """)

    #expect(session.linkedIssue?.identifier == "ENG-1")
    #expect(session.linkedIssue?.url == "https://linear.app/acme/issue/ENG-1")
  }

  @Test("a session carries the Figma frames it should match")
  func designRefs() throws {
    let session = try decode(
      """
      {"id":"s1","repo_root":"/r","kind":"worktree","branch":"b","status":"ready",
       "design_refs":[{"url":"https://www.figma.com/design/k/F?node-id=1-2","fileKey":"k",
       "nodeId":"1:2","name":"Login","version":"7"}]}
      """)

    #expect(session.designRefs?.first?.name == "Login")
    #expect(session.designRefs?.first?.version == "7")
  }
}
