import ArgusKit
import Foundation

extension GalleryFixtures {
  /// A runner's mark as a wire record, for a fixture runner.
  public static func runnerIconRecord(_ id: String) -> [String: Any]? {
    guard let json = runnerIconJSON[id] else { return nil }
    return try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any]
  }

  public static func runnerIcon(_ id: String) -> ArgusProtocol.RunnerIcon? {
    runnerIconJSON[id].flatMap { try? JSONDecoder().decode(ArgusProtocol.RunnerIcon.self, from: Data($0.utf8)) }
  }

  /// A runners payload (`{"runners": [...]}` or a bare list) with each known runner's mark added.
  public static func withRunnerIcons(_ json: String) -> String {
    guard let object = try? JSONSerialization.jsonObject(with: Data(json.utf8)) else { return json }
    return GalleryJSON.encode(addingRunnerIcons(object))
  }

  static func addingRunnerIcons(_ object: Any) -> Any {
    if var record = object as? [String: Any] {
      if let runners = record["runners"] { record["runners"] = addingRunnerIcons(runners) }
      if let id = record["id"] as? String, record["icon"] == nil, let icon = runnerIconRecord(id) {
        record["icon"] = icon
      }
      return record
    }
    if let list = object as? [Any] { return list.map(addingRunnerIcons) }
    return object
  }
}
