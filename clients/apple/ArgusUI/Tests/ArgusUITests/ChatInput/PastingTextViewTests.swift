#if canImport(UIKit)
  import Testing
  import UIKit

  @testable import ArgusUI

  /// The phone's text view itself, driven in-process.
  @MainActor
  @Suite("ImagePastingTextView")
  struct PastingTextViewTests {
    @Test func codeSpansDrawMonospacedWithoutTouchingTheTextOrItsHistory() {
      let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 300))
      let view = ImagePastingTextView(frame: window.bounds)
      window.addSubview(view)
      window.makeKeyAndVisible()
      view.font = .systemFont(ofSize: 15)
      _ = view.becomeFirstResponder()
      view.insertText("run `ls")
      view.insertText("` now")
      let undo = view.undoManager
      let couldUndo = undo?.canUndo ?? false
      #expect(couldUndo)
      view.selectedRange = NSRange(location: 6, length: 0)
      view.styleCode()
      #expect(view.text == "run `ls` now")
      #expect(view.selectedRange == NSRange(location: 6, length: 0))
      #expect((undo?.canUndo ?? false) == couldUndo)
      let code = view.textStorage.attribute(.font, at: 5, effectiveRange: nil) as? UIFont
      let prose = view.textStorage.attribute(.font, at: 0, effectiveRange: nil) as? UIFont
      #expect(code?.fontDescriptor.symbolicTraits.contains(.traitMonoSpace) == true)
      #expect(prose?.fontDescriptor.symbolicTraits.contains(.traitMonoSpace) == false)
      if couldUndo {
        undo?.undo()
        #expect(view.text != "run `ls` now")
      }
    }
  }
#endif
