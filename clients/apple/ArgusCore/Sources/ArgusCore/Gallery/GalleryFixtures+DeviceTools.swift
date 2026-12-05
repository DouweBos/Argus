import ArgusKit
import Foundation

/// Device Tools on a dark-mode simulator running the storefront app with
/// VoiceOver and a colour filter on, and on an emulator with Wi-Fi off,
/// animations disabled and layout bounds showing.
extension GalleryFixtures {
  public static var deviceToolsIos: [String: String] {
    [
      RemoteMethod.devicesToolState.rawValue: GalleryJSON.encode([
        "state": [
          "supported": [
            "appearance", "text_size", "increase_contrast", "location", "clear_location", "permission",
            "terminate_app", "relaunch_app", "push", "open_url", "screen_reader", "reduce_motion",
            "invert_colors", "bold_text", "reduce_transparency", "button_shapes", "color_filter",
          ],
          "permissions": ["microphone", "photos", "contacts", "calendar", "location"],
          "appearance": "dark",
          "text_size": "default",
          "increase_contrast": false,
          "reduce_motion": false,
          "foreground_app": "com.acme.storefront",
          "wifi": NSNull(),
          "mobile_data": NSNull(),
          "screen_reader": true,
          "color_filter": "red_green",
          "invert_colors": false,
          "bold_text": true,
          "reduce_transparency": false,
          "button_shapes": false,
          "layout_bounds": NSNull(),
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
            "relaunch_app", "open_url", "wifi", "mobile_data", "screen_reader", "bold_text", "layout_bounds",
          ],
          "permissions": ["camera", "microphone", "photos", "contacts", "calendar", "location", "notifications"],
          "appearance": "light",
          "text_size": "large",
          "increase_contrast": NSNull(),
          "reduce_motion": true,
          "foreground_app": "com.acme.storefront.dev",
          "wifi": false,
          "mobile_data": true,
          "screen_reader": false,
          "color_filter": NSNull(),
          "invert_colors": NSNull(),
          "bold_text": false,
          "reduce_transparency": NSNull(),
          "button_shapes": NSNull(),
          "layout_bounds": true,
        ] as [String: Any]
      ])
    ]
  }
}
