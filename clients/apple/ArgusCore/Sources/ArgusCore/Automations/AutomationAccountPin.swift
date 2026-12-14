import ArgusKit

/// The Claude account an automation's runs are pinned to. Mirrors
/// `automationAccountOptions` / `runnerTakesAccountPin` in client-core.
public enum AutomationAccountPin {
  public struct Option: Hashable {
    /// Empty follows the computer's active account.
    public let value: String
    public let name: String
    public let hint: String?
  }

  /// Custom runners bring their own credentials; nil is the computer's default runner.
  public static func applies(toRunner runner: String?) -> Bool {
    runner == nil || runner == "claude-code"
  }

  /// With one account there's nothing to pick, but a set pin stays so it can be cleared.
  public static func offered(
    accounts: [RemoteClaudeAccount], pinned: String?, teammatePin: String? = nil
  ) -> Bool {
    accounts.count > 1 || pinned != nil || teammatePin != nil
  }

  /// "Default account" first, then every account, then a pin to one since signed out.
  /// A teammate's job with a pinned teammate follows that pin instead of the computer.
  public static func options(
    accounts: [RemoteClaudeAccount], activeId: String?, pinned: String?,
    teammatePin: String? = nil
  ) -> [Option] {
    let active = accounts.first { $0.id == activeId }
    let fallback: Option
    if let teammatePin {
      let name = accounts.first { $0.id == teammatePin }?.displayName ?? "a signed-out account"
      fallback = Option(value: "", name: "Teammate's account", hint: "From teammate: \(name)")
    } else {
      fallback = Option(
        value: "", name: "Default account",
        hint: active.map { "Follows the computer: \($0.displayName)" }
          ?? "Follows the computer's active account")
    }
    var options = [fallback]
    options += accounts.map {
      Option(value: $0.id, name: $0.displayName, hint: $0.subtitle.isEmpty ? nil : $0.subtitle)
    }
    if let pinned, !accounts.contains(where: { $0.id == pinned }) {
      options.append(
        Option(value: pinned, name: "Signed-out account", hint: "Runs fail until it is signed back in"))
    }
    return options
  }

  public static let teammateCaption =
    "Runner, model and account left at their defaults follow the teammate's."

  public static let pinnedCaption =
    "Runs only on this account, and never move to another one when its plan limit is reached."
}
