import ArgusKit
import Foundation

/// What the composer says about an agent that stopped: why, and what to do next.
/// The Android and web clients use the same words.
public struct StoppedAgentNotice: Equatable, Sendable {
  public var title: String
  public var detail: String?
  public var reason: RemoteAgentStopReason?
  public var canResume: Bool

  public var isDiskFull: Bool { reason == .diskFull }

  /// Nil while the agent still runs.
  public static func make(_ status: RemoteAgentStatus?, canResume: Bool) -> StoppedAgentNotice? {
    guard let status, status.status == .stopped || status.status == .error else { return nil }
    let reason = status.stopReason
    let (title, detail) = copy(reason, errored: status.status == .error)
    return StoppedAgentNotice(
      title: title, detail: canResume ? detail : (reason == .diskFull ? diskFullCantResumeDetail : cantResumeDetail), reason: reason, canResume: canResume)
  }

  static func copy(_ reason: RemoteAgentStopReason?, errored: Bool) -> (String, String?) {
    switch reason {
    case .diskFull:
      ("The disk is full", "The agent stopped because this computer ran out of disk space. Free up some space, then resume.")
    case .usageLimit: ("Usage limit reached", "The agent stopped at its plan's usage limit. Resume once it resets.")
    case .auth:
      (
        "Signed out of Claude",
        "The agent stopped because its Claude account needs signing in again. Sign in from Settings, then resume."
      )
    case .killed: ("The agent was killed", "Its process was ended from outside Argus.")
    case .crashed: ("The agent crashed", "Its process exited with an error.")
    case .exited: ("The agent exited", "Its process ended on its own.")
    case .unknown, nil: (errored ? "The agent stopped with an error" : "The agent stopped", nil)
    }
  }

  static let diskFullCantResumeDetail =
    "This computer ran out of disk space before the agent's conversation started. Free up some space, then start a new agent in this session."

  static let cantResumeDetail =
    "It stopped before its conversation started, so it can't be resumed. Start a new agent in this session instead."
}
