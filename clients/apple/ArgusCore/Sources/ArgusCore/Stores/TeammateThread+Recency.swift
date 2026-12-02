import ArgusKit

extension ArgusProtocol.TeammateThread {
  /// When either side last said something; older hosts only know when it was opened.
  public var lastActiveAt: Double { lastMessageAt ?? lastOpenedAt }
}
