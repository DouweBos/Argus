import ArgusKit
import Foundation

/// The transcript agent stopped on its own, for the stopped-agent card above the composer.
extension GalleryFixtures {
  public enum StoppedAgentCase: Sendable {
    /// Crashed mid-chat: Resume.
    case resumable
    /// Crashed before its conversation started: Start New Agent.
    case notResumable
    /// Ran the disk out of space: Resume once there's room.
    case diskFull
  }

  public static func stoppedAgent(_ kind: StoppedAgentCase) -> [String: String] {
    var fixtures = transcript(.stopped)
    var status = agentStatus(.stopped)
    status["status"] = "error"
    status["stop_reason"] = kind == .diskFull ? "disk_full" : "crashed"
    if kind == .notResumable { status["runner_session_id"] = nil }
    fixtures[RemoteMethod.agentsStatus.rawValue] = GalleryJSON.encode(["agent": status])
    return fixtures
  }
}
