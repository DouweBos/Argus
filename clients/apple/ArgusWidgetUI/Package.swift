// swift-tools-version: 6.0
import PackageDescription

/// The custom widget renderer, small enough for the widget extension, which can't carry ArgusUI.
let package = Package(
  name: "ArgusWidgetUI",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [
    .library(name: "ArgusWidgetUI", targets: ["ArgusWidgetUI"])
  ],
  dependencies: [
    .package(path: "../ArgusKit")
  ],
  targets: [
    .target(name: "ArgusWidgetUI", dependencies: ["ArgusKit"])
  ]
)
