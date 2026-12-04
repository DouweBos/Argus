import ArgusKit
import Foundation

/// Device Tools on a dark-mode simulator running the storefront app, and on
/// an emulator with Wi-Fi off and animations disabled.
extension GalleryFixtures {
  public static var deviceToolsIos: [String: String] {
    [
      RemoteMethod.devicesToolState.rawValue: GalleryJSON.encode([
        "state": [
          "supported": [
            "appearance", "text_size", "increase_contrast", "location", "clear_location", "permission",
            "terminate_app", "relaunch_app", "push", "open_url",
          ],
          "permissions": ["microphone", "photos", "contacts", "calendar", "location"],
          "appearance": "dark",
          "text_size": "default",
          "increase_contrast": false,
          "reduce_motion": NSNull(),
          "foreground_app": "com.acme.storefront",
          "wifi": NSNull(),
          "mobile_data": NSNull(),
        ] as [String: Any]
      ])
    ]
  }

  public static var deviceToolsAndroid: [String: String] {
    [
      RemoteMethod.devicesToolState.rawValue: GalleryJSON.encode([
        "state": [
          "supported": [
            "appearance", "text_size", "reduce_motion", "location", "permission", "terminate_app",
            "relaunch_app", "open_url", "wifi", "mobile_data",
          ],
          "permissions": ["camera", "microphone", "photos", "contacts", "calendar", "location", "notifications"],
          "appearance": "light",
          "text_size": "large",
          "increase_contrast": NSNull(),
          "reduce_motion": true,
          "foreground_app": "com.acme.storefront.dev",
          "wifi": false,
          "mobile_data": true,
        ] as [String: Any]
      ])
    ]
  }
}
