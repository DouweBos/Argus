import ArgusKit
import Foundation

extension GalleryFixtures {
  /// 32px PNGs, made with ImageMagick: a full-bleed gradient app icon, a
  /// full-bleed flat one, and a favicon on a transparent background.
  static let gradientIconPng =
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgEAIAAACsiDHgAAADR0lEQVRYw+1Y/UtTURh+z7l3RB9WVtpEKpBtkZkTE7fKEdOsIIwykaRS0OzbZUkhWWKmhYQlpJWVfVkZ/dKHlYVfgeZXuox0qC2LbHNZbJqk4Xbv6U/Yvd5dabD7+3vP85znfc5zzot27Dh0iBBw24/GOmKF+25MgNIRm1sTwGnESu55FPB4QAgBG3FrE6exLlGASqQLYLYsR74RXVtJhRcjY+D7IAu8mGOeWwnRI/7Dm6HaENEVAJs6frXtJDJj3qcasocpd2TCbyHrIl1ryhdGLuQXyrxQCg0lPzuwCA3zrb254fInMvfDGb2E+E6SwBFVst7RxrssHZfA9PjsxCX4p6pPcwpphWxBq6Ihl9Q/yr37jfUhRexBGBfdxPEZiS/x8nCTxoxShbefqk+TjbRICr74+qMLtxLYbhGP0aClKzHShps0ZlTkWjuGWzRDKLV37YdnKL6ru2OC1HPqhcycpFL7a042XUg/BL+8fTfq6BViny0nr+6OdHxkfji2wyCXFuKUxAG0ogGpAQBAdAIBuxRNqPHzRPd60uyyFlIWqQ7jxwAAcEBsAsphVQo+/jWzy8aMcVCAW5ApNMGjqBEMUxFPirXBJpSEK4gPiXAaZFwV8OrwvgOVU5OvXkbvJ1BMqUkcxLhMgdEqmxwSvGK9zVAhNoHRFzYZJGAdWewMGw8P9Jd1lrNyJWgBi65AP+ksY+WUjqQ7w8bjFOqRNF1hW5WgjcK5YhPoYZsusPlYR6yg5vKg4aSAucJQwgZOjQfM3w2l7DScRuQcWojlnMQskKxKZWGGfShmTUahxFcM6JVvCtPsQ9Bsv0iyqGZwig0VtcX9+LuM7zLrqvYH02+XZ0daKG9XQe8+V7eEGa5Zd+WdYzWPa+Ul9baecT3v26gUV4OPVrHXX2IJLIjaSoUJgW7IrH3KtNf3lg7YpcTCRsNPHkhKHsQ2jR8VFPuz1Mep2o0xxxoknXxrX708H2kP6R9pyWeiJvkeuDp/6/PxhcIbACfRExDmZw80YZnMGhFFLViUHppEnZ0ZMq8Bxv7oratgxsBF/S3mhFHa2ML8GqQMUtbI3nbQ0C7oRXbt9JbysRrPVMIzF5q8Ap7J3H/gAXcebP0D0A9vR6E9iL4AAAAASUVORK5CYII="
  static let flatIconPng =
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgEAIAAACsiDHgAAABM0lEQVRYw2P8/7+qSlOTYcgCpoF2wKgHBtoBox4YaAeMeoCmhssypzMwtLZeuwZjDzEPGFzwfYeNTU3ASJuKjH0x1zoGhrpHZzRQxZvkTG4wMPyM/RZELZtoFAM2GUlGpIgPIg/wrRNjZmBwqsr6hk0WIg5RM0g94MlYWk4NNQPgAXE71TQGBr1r3jGEVELUQNQPDg/IMOgyMITN6tpNiiaoehkG3QH3gLK5xUoGBom16ltJ0QVRD9E7YB6AVE9JRvPINgGil/xqjkIPUKt6It8csisyXFUVJYCcao7sGKB+lUSemWR4AH9VRQkgp5ojwwPUrIYoN58kDxBfVVECSKvmiPUAWVUVJYDYao5ID5BXVVECiK3miPQAJVUVJYCwvTTq0NAPjHbqBxqMemCgwZD3AACfumTrABwr3QAAAABJRU5ErkJggg=="
  static let faviconPng =
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgBAMAAACBVGfHAAAAGFBMVEUAAAAitXMitXMitXMitXMitXMitXP////VO22cAAAABnRSTlMAJoTcCZ93/QWRAAAAWUlEQVQoz2NgoBIQMksDgmRFGN81DQpCIHwWM5hAsgNYgDUNDgLAAmIIgUSwgBpCIAksYIYQSAYLpCEB4gXKwYAyAVKtxXA6hucwvI8RQBhBiBHImNFAKQAAJyFplzNw004AAAAASUVORK5CYII="

  /// Home's dozen projects: react-native-client, Maestro and luma with an icon
  /// the computer found, Argus and the rest falling back to their initials.
  public static var homeIcons: [String: String] {
    let iconOf = ["react-native-client": flatIconPng, "Maestro": gradientIconPng, "luma": faviconPng]
    let projects: [[String: Any]] = GalleryJSON.someProjects.map { name in
      ["repo_root": "/Users/dev/Projects/\(name)", "name": name, "icon_png": iconOf[name] ?? NSNull()]
    }
    return home.merging([
      RemoteMethod.projectsList.rawValue: GalleryJSON.encode(["projects": projects])
    ]) { _, new in new }
  }
}
