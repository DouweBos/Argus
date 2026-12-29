// swift-tools-version: 6.0
import PackageDescription

let package = Package(
  name: "ArgusUI",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [
    .library(name: "ArgusUI", targets: ["ArgusUI"])
  ],
  dependencies: [
    .package(path: "../ArgusKit"),
    .package(path: "../ArgusCore"),
    .package(path: "../ArgusSyntax"),
    .package(path: "../ArgusWidgetUI"),
  ],
  targets: [
    .target(
      name: "ArgusUI", dependencies: ["ArgusKit", "ArgusCore", "ArgusSyntax", "ArgusWidgetUI"],
      resources: [.process("Resources")]
    ),
    .testTarget(name: "ArgusUITests", dependencies: ["ArgusUI"]),
  ]
)
