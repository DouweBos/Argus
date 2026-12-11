import ArgusKit
import Foundation

extension GalleryFixtures {
  public static let clientsFolderId = "f-clients"
  /// Folded shut in the folder stories.
  public static let toolsFolderId = "f-tools"

  /// Home's dozen projects in two folders, Clients teal with a briefcase and Device tools amber with a phone, Clients open and Device tools folded, with Argus,
  /// luma and houwert.dev left at the top level.
  public static var homeFolders: [String: String] {
    let folderOf = [
      "react-native-client": clientsFolderId, "vizbee-chromecast-receiver": clientsFolderId,
      "apple-client": clientsFolderId, "web-tv-client": clientsFolderId, "iOS-App": clientsFolderId,
      "Maestro": toolsFolderId, "conductor": toolsFolderId, "Grove": toolsFolderId, "Charon": toolsFolderId,
    ]
    // Two picked badge colours; the rest come from their paths.
    let colorOf = ["Argus": "violet", "conductor": "green"]
    let projects: [[String: Any]] = GalleryJSON.someProjects.map { name in
      [
        "repo_root": "/Users/dev/Projects/\(name)", "name": name, "folder_id": folderOf[name] ?? NSNull(),
        "color": colorOf[name] ?? NSNull(),
      ]
    }
    let folders = [
      ["id": clientsFolderId, "name": "Clients", "color": "teal", "icon": "briefcase"],
      ["id": toolsFolderId, "name": "Device tools", "color": "amber", "icon": "phone"],
    ]
    return home.merging([
      RemoteMethod.projectsList.rawValue: GalleryJSON.encode(["projects": projects, "folders": folders, "project_looks": true])
    ]) { _, new in new }
  }

  public static let appleFolderId = "f-apple"
  public static let watchFolderId = "f-watch"
  /// Folded shut in the nested folder stories.
  public static let tvFolderId = "f-tv"

  /// Clients holding Apple (which holds Watch) and TV, then Device tools; three levels deep.
  public static var homeNestedFolders: [String: String] {
    let folderOf = [
      "react-native-client": clientsFolderId, "apple-client": appleFolderId, "iOS-App": watchFolderId,
      "vizbee-chromecast-receiver": tvFolderId, "web-tv-client": tvFolderId,
      "Maestro": toolsFolderId, "conductor": toolsFolderId, "Grove": toolsFolderId, "Charon": toolsFolderId,
    ]
    let projects: [[String: Any]] = GalleryJSON.someProjects.map { name in
      ["repo_root": "/Users/dev/Projects/\(name)", "name": name, "folder_id": folderOf[name] ?? NSNull()]
    }
    let folders: [[String: Any]] = [
      ["id": clientsFolderId, "name": "Clients", "color": "teal", "icon": "briefcase"],
      ["id": appleFolderId, "name": "Apple", "parent_id": clientsFolderId, "icon": "phone"],
      ["id": watchFolderId, "name": "Watch", "parent_id": appleFolderId],
      ["id": tvFolderId, "name": "TV", "parent_id": clientsFolderId, "color": "violet"],
      ["id": toolsFolderId, "name": "Device tools", "color": "amber", "icon": "phone"],
    ]
    return home.merging([
      RemoteMethod.projectsList.rawValue: GalleryJSON.encode(["projects": projects, "folders": folders, "project_looks": true])
    ]) { _, new in new }
  }
}
