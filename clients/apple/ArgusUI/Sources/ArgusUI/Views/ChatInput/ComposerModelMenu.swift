#if os(macOS)
  import ArgusCore
  import SwiftUI

  /// The runner-and-model pill's menu: a search across runners, a start's runner tabs,
  /// the browsed runner's models, then effort.
  @MainActor
  public enum ComposerModelMenu {
    @ChromeMenuBuilder
    public static func entries(_ composer: ComposerModel, runnerSetup: RunnerSetupAction?) -> [ChromeMenuEntry] {
      ChromeMenuEntry.search(
        ChromeMenuSearch(
          composer.offersRunnerTabs ? "Search agents and models" : "Search models",
          text: Binding(get: { composer.pickerQuery }, set: { composer.pickerQuery = $0 })))
      ChromeMenuEntry.divider
      let searching = !composer.pickerQuery.trimmingCharacters(in: .whitespaces).isEmpty
      if composer.offersRunnerTabs, !searching {
        ChromeMenuEntry.tabs(runnerTabs(composer, runnerSetup: runnerSetup))
        ChromeMenuEntry.divider
      }
      let groups = composer.pickerGroups
      if groups.isEmpty {
        ChromeMenuEntry.note(searching ? "No matches" : "No agent has reported its models yet.")
      }
      for group in groups {
        if searching, let runner = group.runner { ChromeMenuEntry.header(runner.displayName) }
        rows(group, composer)
      }
      if !composer.effortLevels.isEmpty, !searching {
        ChromeMenuEntry.divider
        ChromeMenuEntry.submenu("Effort", detail: ComposerEffort.label(composer.effort)) {
          for level in [String?.none] + composer.effortLevels.map(Optional.some) {
            ChromeMenuItem(ComposerEffort.label(level), checked: level == composer.effort) {
              composer.setEffort(level)
            }
          }
        }
      }
    }

    /// Every runner by its mark. A missing CLI opens its setup, or sits dimmed saying how to install it.
    private static func runnerTabs(_ composer: ComposerModel, runnerSetup: RunnerSetupAction?) -> ChromeMenuTabs {
      ChromeMenuTabs(
        composer.host.runners.map { runner in
          let installable = runnerSetup != nil && RunnerSetupAction.offers(runner)
          let hint = installable ? "Not installed · Install" : runner.isAvailable ? nil : runner.pickerHint
          return ChromeMenuTab(
            id: runner.id, icon: .runner(runner.icon), help: [runner.displayName, hint].compactMap { $0 }.joined(separator: " · "),
            selected: runner.id == composer.browsedRunnerId, disabled: !runner.isAvailable && !installable
          ) {
            if runner.isAvailable {
              composer.pickerRunnerId = runner.id
            } else {
              composer.showingModelPicker = false
              runnerSetup?(runner)
            }
          }
        },
        trailing: composer.offersCompare
          ? ChromeMenuTab(id: "compare", icon: .symbol(Icon.compare), help: "Compare runners: start the prompt on several at once") {
            composer.showingModelPicker = false
            composer.beginCompare()
          } : nil)
    }

    @ChromeMenuBuilder
    private static func rows(_ group: ModelPickerGroup, _ composer: ComposerModel) -> [ChromeMenuEntry] {
      let runnerId = group.runner?.id ?? composer.effectiveRunnerId
      if group.models.isEmpty {
        ChromeMenuItem("Default model", current: runnerId == composer.effectiveRunnerId && composer.pickedModel == nil) {
          composer.pick(model: nil, runnerId: runnerId)
        }
      }
      for model in group.models {
        ChromeMenuItem(
          ModelPicker.title(model), detail: ModelPicker.hint(model), current: composer.isPicked(model, runnerId: runnerId)
        ) {
          composer.pick(model: model.value, runnerId: runnerId)
        }
      }
    }
  }
#endif
