import ArgusKit
import Foundation

/// A workflow_dispatch form's answers, as GitHub wants them sent: every value a string.
public struct CiDispatchValues: Equatable, Sendable {
  public private(set) var values: [String: String]

  /// The workflow's defaults; a boolean with none starts off.
  public init(_ form: ArgusProtocol.CiDispatchForm) {
    values = Dictionary(
      form.inputs.map { input in
        let fallback = input.type == .boolean ? "false" : (input.type == .choice ? input.options.first ?? "" : "")
        return (input.name, input.default.isEmpty ? fallback : input.default)
      }, uniquingKeysWith: { first, _ in first })
  }

  public subscript(name: String) -> String {
    get { values[name] ?? "" }
    set { values[name] = newValue }
  }

  /// Required inputs still empty, or a number field that isn't one.
  public func problems(_ form: ArgusProtocol.CiDispatchForm) -> [String] {
    form.inputs.compactMap { input in
      let value = self[input.name].trimmingCharacters(in: .whitespaces)
      if input.required && value.isEmpty { return input.name }
      if input.type == .number, !value.isEmpty, Double(value) == nil { return input.name }
      return nil
    }
  }

  /// What to send: empty optional answers are left for the workflow's own defaults.
  public func inputs(_ form: ArgusProtocol.CiDispatchForm) -> [String: String] {
    Dictionary(
      form.inputs.compactMap { input in
        let value = self[input.name].trimmingCharacters(in: .whitespaces)
        return value.isEmpty ? nil : (input.name, value)
      }, uniquingKeysWith: { first, _ in first })
  }
}

extension Array where Element == ArgusProtocol.CiAnnotation {
  /// Failures first, then warnings, then notices; GitHub's order within each.
  public var bySeverity: [ArgusProtocol.CiAnnotation] {
    func rank(_ level: ArgusProtocol.CiAnnotationLevel) -> Int {
      level == .failure ? 0 : level == .warning ? 1 : 2
    }
    return enumerated().sorted { (rank($0.element.level), $0.offset) < (rank($1.element.level), $1.offset) }
      .map(\.element)
  }
}
