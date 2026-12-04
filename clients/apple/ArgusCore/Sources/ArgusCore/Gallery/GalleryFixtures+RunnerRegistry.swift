import ArgusKit
import Foundation

/// The ACP Registry page: a dozen agents, Pi added, Mistral Vibe with an
/// update, Harn's install failed, Stakpak unverified, and two built-in ones
/// that stay hidden.
extension GalleryFixtures {
  public static var runnerRegistryRecords: [[String: Any]] {
    [
      registryAgent("amp-acp", "Amp", "0.13.0", "ACP wrapper for Amp, the frontier coding agent", license: "Apache-2.0"),
      registryAgent(
        "auggie", "Auggie CLI", "0.37.0", "Augment Code's software agent, with its industry-leading context engine",
        license: "proprietary", distribution: "npx"),
      registryAgent("cline", "Cline", "3.0.76", "Autonomous coding agent CLI", license: "Apache-2.0", distribution: "npx"),
      registryAgent(
        "codex-acp", "Codex CLI", "2.13.0", "ACP adapter for OpenAI's coding assistant", license: "Apache-2.0",
        distribution: "npx"),
      registryAgent("devin", "Devin", "3000.16.16", "Cognition's coding agent", license: "proprietary", unverified: true),
      registryAgent(
        "harn", "Harn", "0.10.204", "Runs .harn agent pipelines as a native ACP coding agent", license: "Apache-2.0",
        status: "failed",
        error: "The download's checksum doesn't match the registry's. Nothing was installed."),
      registryAgent(
        "junie", "Junie", "4231.4.0", "AI coding agent by JetBrains", license: "proprietary", unverified: true),
      registryAgent(
        "kilo", "Kilo", "7.8.32", "The open source coding agent", license: "MIT", status: "installing"),
      registryAgent(
        "mistral-vibe", "Mistral Vibe", "3.2.1", "Mistral's open-source coding assistant", license: "Apache-2.0",
        installed: "3.2.0"),
      registryAgent(
        "pi-acp", "pi ACP", "0.0.35", "ACP adapter for the pi coding agent", license: "MIT", distribution: "npx",
        installed: "0.0.35"),
      registryAgent(
        "stakpak", "Stakpak", "0.3.88", "Open-source DevOps agent in Rust with enterprise-grade security",
        license: "Apache-2.0", unverified: true),
      registryAgent(
        "fast-agent", "fast-agent", "0.10.66", "Code and build agents with comprehensive multi-provider support",
        license: "Apache 2.0", distribution: "uvx"),
      registryAgent(
        "gemini", "Gemini CLI", "0.72.0", "Google's official CLI for Gemini", license: "Apache-2.0", distribution: "npx",
        builtIn: "gemini"),
      registryAgent(
        "goose", "goose", "1.61.1", "A local, extensible, open source AI agent", license: "Apache-2.0", builtIn: "goose"),
    ]
  }

  public static var runnerRegistry: [String: String] {
    let listing: [String: Any] = [
      "agents": runnerRegistryRecords, "fetchedAt": 1_796_400_000_000, "offline": false,
    ]
    return [
      RemoteMethod.runnersRegistry.rawValue: GalleryJSON.encode(listing),
      ArgusProtocol.Commands.RunnerRegistryList.name: GalleryJSON.encode(listing),
    ]
  }

  private static func registryAgent(
    _ id: String, _ name: String, _ version: String, _ description: String, license: String,
    distribution: String = "binary", unverified: Bool = false, installed: String? = nil, status: String = "idle",
    error: String? = nil, builtIn: String? = nil
  ) -> [String: Any] {
    var record: [String: Any] = [
      "id": id, "name": name, "version": version, "description": description, "license": license,
      "repository": "https://github.com/example/\(id)", "authors": [name],
      "icon": "https://cdn.agentclientprotocol.com/registry/v1/latest/\(id).svg",
      "distribution": distribution, "unverified": unverified, "status": status,
      "updateAvailable": installed.map { $0 != version } ?? false,
    ]
    if let installed {
      record["installed"] = ["version": installed, "runnerId": "registry:\(id)", "distribution": distribution]
    }
    if let error { record["error"] = error }
    if let builtIn {
      record["builtInRunnerId"] = builtIn
      if let mark = runnerIconRecord(builtIn) { record["mark"] = mark }
    } else if let json = registryIconJSON[id],
      let mark = try? JSONSerialization.jsonObject(with: Data(json.utf8))
    {
      record["mark"] = mark
    }
    return record
  }
}
