import ArgusKit
import Foundation

extension GalleryFixtures {
  public static let clientsFolderId = "f-clients"
  /// Folded shut in the folder stories.
  public static let toolsFolderId = "f-tools"

  /// Home's dozen projects in two folders, Clients open and Device tools folded, with Argus,
  /// luma and houwert.dev left at the top level.
  public static var homeFolders: [String: String] {
    let folderOf = [
      "react-native-client": clientsFolderId, "vizbee-chromecast-receiver": clientsFolderId,
      "apple-client": clientsFolderId, "web-tv-client": clientsFolderId, "iOS-App": clientsFolderId,
      "Maestro": toolsFolderId, "conductor": toolsFolderId, "Grove": toolsFolderId, "Charon": toolsFolderId,
    ]
    let projects: [[String: Any]] = GalleryJSON.someProjects.map { name in
      ["repo_root": "/Users/dev/Projects/\(name)", "name": name, "folder_id": folderOf[name] ?? NSNull()]
    }
    let folders = [["id": clientsFolderId, "name": "Clients"], ["id": toolsFolderId, "name": "Device tools"]]
    return home.merging([
      RemoteMethod.projectsList.rawValue: GalleryJSON.encode(["projects": projects, "folders": folders])
    ]) { _, new in new }
  }
}
