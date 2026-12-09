import ArgusCore
import ArgusKit
import Foundation

/// One runner's models as the picker lists them: a tab's list, or a group of search results.
public struct ModelPickerGroup: Identifiable {
  /// Nil for an older host that lists no runners.
  public let runner: RemoteRunner?
  /// Empty when the runner hasn't reported any; the picker offers its default model instead.
  public let models: [RemoteModelInfo]
  public var id: String { runner?.id ?? "" }
}

/// The one runner-and-model picker: runner tabs, a search across runners, the browsed runner's models.
extension ComposerModel {
  /// The host starts an agent with no runner on Claude Code.
  public static let defaultRunnerId = "claude-code"

  /// The runner the agent runs on, or a start's pick, else the default.
  public var effectiveRunnerId: String {
    if starter != nil { return runner?.id ?? Self.defaultRunnerId }
    return status?.runnerId ?? Self.defaultRunnerId
  }

  public var effectiveRunner: RemoteRunner? { host.runners.first { $0.id == effectiveRunnerId } }

  /// A running agent can't change runner; a start can when there's more than one.
  public var offersRunnerTabs: Bool { starter != nil && host.runners.count > 1 }

  /// The tab showing; it opens on the agent's own runner.
  public var browsedRunnerId: String { offersRunnerTabs ? pickerRunnerId ?? effectiveRunnerId : effectiveRunnerId }

  /// "Opus 5.5" beside the runner's mark.
  public var pillModelLabel: String { ModelName.short(modelLabel) }

  /// The tab's runner and its models. The agent's own runner lists what the composer
  /// always has; another lists its declared models, else what it last reported.
  public func pickerGroup(runnerId: String) -> ModelPickerGroup? {
    guard let runner = host.runners.first(where: { $0.id == runnerId }) else { return nil }
    return ModelPickerGroup(runner: runner, models: runnerId == effectiveRunnerId ? models : compareModels(runnerId: runnerId))
  }

  /// The browsed tab's models, or, with a query, every runner whose name or models match.
  public var pickerGroups: [ModelPickerGroup] {
    let query = pickerQuery.trimmingCharacters(in: .whitespaces)
    guard !query.isEmpty else {
      if let group = pickerGroup(runnerId: browsedRunnerId) { return [group] }
      // An older host that lists no runners: the composer's own models, under no tab.
      return models.isEmpty ? [] : [ModelPickerGroup(runner: nil, models: models)]
    }
    let runners = offersRunnerTabs ? host.runners.filter(\.isAvailable) : effectiveRunner.map { [$0] } ?? []
    return runners.compactMap { runner in
      guard let group = pickerGroup(runnerId: runner.id) else { return nil }
      if Self.matches(runner.displayName, query) { return group }
      let hits = group.models.filter { model in
        [ModelPicker.title(model), model.displayName, model.value].contains { Self.matches($0, query) }
      }
      return hits.isEmpty ? nil : ModelPickerGroup(runner: runner, models: hits)
    }
  }

  public func isPicked(_ model: RemoteModelInfo, runnerId: String) -> Bool {
    runnerId == effectiveRunnerId && model.value == (pickedModel ?? "default")
  }

  /// A model from another runner's tab switches the runner too; nil is that runner's default model.
  public func pick(model value: String?, runnerId: String) {
    let searched = !pickerQuery.trimmingCharacters(in: .whitespaces).isEmpty
    if runnerId != effectiveRunnerId, starter != nil, let next = host.runners.first(where: { $0.id == runnerId }) {
      setRunner(next)
      onAffordance?(.runnerPicked)
    }
    if let value { setModel(value) }
    if searched { onAffordance?(.modelSearch) }
    showingModelPicker = false
  }

  /// Opens on the agent's own runner with an empty search.
  public func resetModelPicker() {
    pickerQuery = ""
    pickerRunnerId = nil
  }

  private static func matches(_ text: String, _ query: String) -> Bool {
    text.range(of: query, options: [.caseInsensitive, .diacriticInsensitive]) != nil
  }
}

/// How the picker names a model.
public enum ModelPicker {
  /// "Opus 5.5", the CLI's default alias by the model it runs.
  public static func title(_ model: RemoteModelInfo) -> String {
    ModelName.short(ModelName.label(model))
  }

  /// Marks the CLI's default alias, which otherwise reads like the model it runs.
  public static func hint(_ model: RemoteModelInfo) -> String? {
    model.value == "default" ? "Default" : nil
  }
}
