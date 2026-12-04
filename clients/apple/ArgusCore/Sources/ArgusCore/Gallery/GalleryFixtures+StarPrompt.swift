import ArgusKit
import Foundation

extension GalleryFixtures {
  /// An idle agent's composer with the star prompt due.
  public static var starPrompt: [String: String] {
    var fixtures = transcript(.idle)
    fixtures[RemoteMethod.starPromptGet.rawValue] = GalleryJSON.encode(["due": true])
    fixtures[RemoteMethod.starPromptRespond.rawValue] = GalleryJSON.encode([
      "outcome": "shown", "url": "https://github.com/DouweBos/Argus", "opened": false, "state": ["due": true],
    ])
    return fixtures
  }
}
