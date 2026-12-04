#if os(macOS)
  import ArgusCore

  /// The runner pill's menu: each runner with its mark. One whose CLI is missing opens
  /// its setup, or is listed disabled with how to install it where setup can't run.
  @MainActor
  public enum ComposerRunnerMenu {
    @ChromeMenuBuilder
    public static func entries(
      _ composer: ComposerModel, runners: [RemoteRunner], runnerSetup: RunnerSetupAction?
    ) -> [ChromeMenuEntry] {
      ChromeMenuEntry.header("Runner")
      ChromeMenuItem("Default", subtitle: "Use the computer's default", checked: composer.runner == nil) {
        pick(nil, composer)
      }
      for runner in runners {
        let installable = runnerSetup != nil && RunnerSetupAction.offers(runner)
        ChromeMenuItem(
          runner.displayName, subtitle: installable ? "Not installed · Install" : runner.pickerHint,
          icon: .runner(runner.icon), checked: runner.id == composer.runner?.id,
          disabled: !runner.isAvailable && !installable
        ) {
          if runner.isAvailable { pick(runner, composer) } else { runnerSetup?(runner) }
        }
      }
      if composer.offersCompare {
        ChromeMenuEntry.divider
        ChromeMenuItem("Compare runners", subtitle: "Start the prompt on several at once", icon: .symbol(Icon.compare)) {
          composer.beginCompare()
        }
      }
    }

    private static func pick(_ runner: RemoteRunner?, _ composer: ComposerModel) {
      guard runner?.id != composer.runner?.id else { return }
      composer.setRunner(runner)
      composer.onAffordance?(.runnerPicked)
    }
  }
#endif
