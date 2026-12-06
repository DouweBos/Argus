import Foundation

/// Which app a member is, signed by the member's own key so the service can't
/// relabel it. Members without one are Argus. Mirrors `MemberApp` in schema.ts.
public struct AccountMemberApp: Codable, Hashable, Sendable {
  public var id: String
  public var label: String?
  public var sig: String

  public init(id: String, label: String? = nil, sig: String) {
    self.id = id
    self.label = label
    self.sig = sig
  }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(id, forKey: .id)
    try c.encodeIfPresent(label, forKey: .label)
    try c.encode(sig, forKey: .sig)
  }
}

/// What an embedder declares itself as: an app token and, optionally, how to
/// call it. Argus is `.argus`; Proteus passes `.init(id: "proteus", label: nil)`.
public struct AccountMemberAppIdentity: Hashable, Sendable {
  public var id: String
  public var label: String?

  public init(id: String, label: String? = nil) {
    self.id = id
    self.label = label?.isEmpty == true ? nil : label
  }

  public static let argus = AccountMemberAppIdentity(id: AccountApps.defaultApp)

  /// Its own label, a known name, or the token capitalised.
  public var displayName: String { AccountApps.displayName(id: id, label: label) }
}

/// The member-app helpers of `packages/remote-protocol/src/account/apps.ts`.
public enum AccountApps {
  public static let defaultApp = "argus"

  static let knownNames = ["argus": "Argus", "proteus": "Proteus"]

  public static func displayName(id: String, label: String?) -> String {
    if let label, !label.isEmpty { return label }
    return knownNames[id] ?? (id.prefix(1).uppercased() + id.dropFirst())
  }

  /// `app` signed with the member's own key.
  public static func sign(_ app: AccountMemberAppIdentity, memberId: String, signPub: String, seed: Data) throws
    -> AccountMemberApp
  {
    let bytes = AccountCodec.appSigningBytes(memberId: memberId, signPub: signPub, appId: app.id, label: app.label)
    return AccountMemberApp(id: app.id, label: app.label, sig: try AccountCodec.sign(bytes, seed: seed))
  }
}

extension AccountCodec {
  static let appPrefix = "argus-account-app-v1\n"

  /// A member's key vouching for which app it is (`MemberApp.sig`).
  public static func appSigningBytes(memberId: String, signPub: String, appId: String, label: String?) -> Data {
    Data("\(appPrefix)\(memberId)\n\(signPub)\n\(appId)\n\(label ?? "")".utf8)
  }
}

extension AccountMember {
  /// The app id it joined as; members from before apps are Argus.
  public var appId: String { app?.id ?? AccountApps.defaultApp }

  public var appLabel: String { AccountApps.displayName(id: appId, label: app?.label) }

  /// "Proteus runner on Douwe's MacBook".
  public var title: String { "\(appLabel) on \(name)" }

  public var appIdentity: AccountMemberAppIdentity { AccountMemberAppIdentity(id: appId, label: app?.label) }

  /// True when it carries no app, or one its own key signed.
  public var appVerified: Bool {
    guard let app else { return true }
    let bytes = AccountCodec.appSigningBytes(memberId: id, signPub: signPub, appId: app.id, label: app.label)
    return AccountCodec.verify(bytes, signature: app.sig, publicKey: signPub)
  }

  /// Whether this recorded member still says what the subject declared.
  public func sameApp(as declared: AccountMemberAppIdentity) -> Bool {
    appId == declared.id && (app?.label ?? "") == (declared.label ?? "")
  }

  /// This member with `app` signed by its own key.
  public func signingApp(_ app: AccountMemberAppIdentity, seed: Data) throws -> AccountMember {
    var copy = self
    copy.app = try AccountApps.sign(app, memberId: id, signPub: signPub, seed: seed)
    return copy
  }
}
