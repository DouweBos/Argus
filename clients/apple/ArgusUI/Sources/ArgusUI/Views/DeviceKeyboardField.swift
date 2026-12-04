#if canImport(UIKit)
import SwiftUI
import UIKit

/// An off-screen field that hands each committed piece of text to the device
/// and keeps nothing: the device holds the real text. Input-method compositions
/// (kana, pinyin) are held until committed; Backspace and Return are keys.
public struct DeviceKeyboardField: UIViewRepresentable {
  public enum Key: Sendable { case backspace, enter }

  @Binding var focused: Bool
  let onText: (String) -> Void
  let onKey: (Key) -> Void

  public init(focused: Binding<Bool>, onText: @escaping (String) -> Void, onKey: @escaping (Key) -> Void) {
    _focused = focused
    self.onText = onText
    self.onKey = onKey
  }

  public func makeUIView(context: Context) -> Field {
    let field = Field()
    field.autocorrectionType = .no
    field.autocapitalizationType = .none
    field.spellCheckingType = .no
    field.smartQuotesType = .no
    field.smartDashesType = .no
    field.smartInsertDeleteType = .no
    field.returnKeyType = .send
    field.alpha = 0.01
    field.delegate = context.coordinator
    field.addTarget(context.coordinator, action: #selector(Coordinator.changed(_:)), for: .editingChanged)
    return field
  }

  public func updateUIView(_ field: Field, context: Context) {
    context.coordinator.parent = self
    field.onBackspace = { onKey(.backspace) }
    if focused, !field.isFirstResponder {
      DispatchQueue.main.async { field.becomeFirstResponder() }
    } else if !focused, field.isFirstResponder {
      DispatchQueue.main.async { field.resignFirstResponder() }
    }
  }

  public func makeCoordinator() -> Coordinator { Coordinator(parent: self) }

  public final class Field: UITextField {
    var onBackspace: (() -> Void)?

    /// An empty field still reports Backspace, which then deletes on the device.
    override public func deleteBackward() {
      if (text ?? "").isEmpty, markedTextRange == nil {
        onBackspace?()
      }
      super.deleteBackward()
    }
  }

  public final class Coordinator: NSObject, UITextFieldDelegate {
    var parent: DeviceKeyboardField

    init(parent: DeviceKeyboardField) { self.parent = parent }

    @objc func changed(_ field: UITextField) {
      guard field.markedTextRange == nil, let text = field.text, !text.isEmpty else { return }
      field.text = ""
      parent.onText(text)
    }

    public func textFieldShouldReturn(_ textField: UITextField) -> Bool {
      parent.onKey(.enter)
      return false
    }

    public func textFieldDidBeginEditing(_ textField: UITextField) {
      if !parent.focused { parent.focused = true }
    }

    public func textFieldDidEndEditing(_ textField: UITextField) {
      if parent.focused { parent.focused = false }
    }
  }
}
#endif
