import ArgusCore
import SwiftUI

/// Where the chat's runner, model or effort changed between turns, drawn like the other dividers.
public struct ChangeDivider: View {
  @Environment(HostStore.self) private var host
  let change: RemoteMessageChange

  public init(change: RemoteMessageChange) {
    self.change = change
  }

  public var body: some View {
    MutedDivider(
      icon: change.runner != nil ? Icon.continueOn : Icon.model,
      label: ChangeMarker.label(change, models: host.runners.flatMap { $0.reportedModels ?? [] }))
  }
}

/// The change divider's words, models named as the pickers name them.
public enum ChangeMarker {
  public static func label(_ change: RemoteMessageChange, models: [RemoteModelInfo] = []) -> String {
    let model = change.model.map { modelName($0.to, models: models) }
    let effort = change.effort.map { ComposerEffort.label($0.to) }
    if let runner = change.runner?.to {
      // A new runner on its default model or effort says nothing more.
      let picked = change.model?.to != nil ? model : nil
      let level = change.effort?.to != nil ? effort.map { "\($0) effort" } : nil
      return ["Switched to \(runner)", picked, level].compactMap { $0 }.joined(separator: " · ")
    }
    switch (model, effort) {
    case (let model?, let effort?): return "\(model) · \(effort) effort"
    case (let model?, nil): return "Model changed to \(model)"
    case (nil, let effort?): return "Effort changed to \(effort)"
    case (nil, nil): return "Settings changed"
    }
  }

  /// Nil is the runner's default; an id no runner reported reads as itself, or prettified.
  static func modelName(_ id: String?, models: [RemoteModelInfo]) -> String {
    guard let id else { return "Default" }
    if let known = models.first(where: { $0.value == id }) { return ModelName.short(ModelName.label(known)) }
    return ModelName.short(ModelName.pretty(id) ?? id)
  }
}
