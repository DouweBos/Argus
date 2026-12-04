import ArgusKit
import Testing

@testable import ArgusCore

struct RunnerRegistryTests {
  private func agent(
    _ id: String, name: String? = nil, version: String = "2.0", installed: String? = nil,
    status: ArgusProtocol.RunnerRegistryStatus = .idle, distribution: ArgusProtocol.RunnerRegistryDistribution? = .binary,
    builtIn: String? = nil
  ) -> ArgusProtocol.RunnerRegistryAgent {
    .init(
      id: id, name: name ?? id.capitalized, version: version, description: "\(id) agent", license: "MIT",
      authors: [], distribution: distribution, unverified: false, builtInRunnerId: builtIn,
      installed: installed.map { .init(version: $0, runnerId: "registry:\(id)", distribution: .binary) },
      updateAvailable: installed.map { $0 != version } ?? false, status: status)
  }

  @Test func picksTheTrailingControl() {
    #expect(agent("a").control == .action(.add))
    #expect(agent("a", installed: "2.0").control == .action(.remove))
    #expect(agent("a", installed: "1.0").control == .action(.update))
    #expect(agent("a", status: .installing).control == .installing)
    #expect(agent("a", status: .failed).control == .retry(.add))
    #expect(agent("a", installed: "1.0", status: .failed).control == .retry(.update))
    #expect(agent("a", distribution: nil).control == .unavailable)
  }

  @Test func labelsVersionAndHowItRuns() {
    #expect(agent("a", installed: "1.0").versionLabel == "1.0 → 2.0")
    #expect(agent("a", installed: "2.0").versionLabel == "2.0")
    #expect(agent("a").metaLabel == "MIT · Binary")
  }

  @Test func listsAddedFirstAndHidesBuiltIns() {
    let sections = RunnerRegistrySections([
      agent("zed"), agent("beta", installed: "2.0"), agent("alpha"), agent("gemini", builtIn: "gemini"),
    ])
    #expect(sections.added.map(\.id) == ["beta"])
    #expect(sections.available.map(\.id) == ["alpha", "zed"])
    #expect(sections.builtInCount == 1)
  }

  @Test func searchesNameAndDescription() {
    let agents = [agent("alpha", name: "Alpha"), agent("beta", name: "Beta")]
    #expect(RunnerRegistrySections(agents, query: " BET ").available.map(\.id) == ["beta"])
    #expect(RunnerRegistrySections(agents, query: "alpha agent").available.map(\.id) == ["alpha"])
    #expect(RunnerRegistrySections(agents, query: "nothing").isEmpty)
  }
}
