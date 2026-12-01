import SwiftUI

/// A composer menu's scroller, as tall as its rows up to `maxHeight`. A bare max
/// height lets the transcript squeeze it to nothing once the keyboard is up.
struct PhoneMenuScroll<Content: View>: View {
  var maxHeight: CGFloat = 190
  @ViewBuilder let content: Content
  @State private var contentHeight: CGFloat = 0

  var body: some View {
    ScrollView {
      content.onGeometryChange(for: CGFloat.self, of: \.size.height) { contentHeight = $0 }
    }
    .frame(height: min(contentHeight, maxHeight))
  }
}
