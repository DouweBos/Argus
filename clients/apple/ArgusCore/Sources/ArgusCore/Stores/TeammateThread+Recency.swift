import ArgusKit

extension ArgusProtocol.TeammateThread {
  /// When either side last said something; older hosts only know when it was opened.
  public var lastActiveAt: Double { lastMessageAt ?? lastOpenedAt }

  /// What either side said last; older hosts only know the first message.
  public var lastSaid: String {
    let last = lastMessage?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    return last.isEmpty ? title.trimmingCharacters(in: .whitespacesAndNewlines) : last
  }
}

extension TeammatesStore {
  /// The teammate's one chat; older hosts don't mark it, so it's their newest app-started one.
  public func mainThread(teammateId: String) -> Thread? {
    let live = (threadsById[teammateId] ?? []).filter { !$0.archived }
    return live.first { $0.main == true }
      ?? live.filter { $0.surface == .direct }.max { $0.createdAt < $1.createdAt }
  }

  /// Everything but the main chat: Slack, Linear and handoff threads, and chats it started fresh from, newest message first.
  public func sideThreads(teammateId: String) -> [Thread] {
    let mainId = mainThread(teammateId: teammateId)?.id
    return (threadsById[teammateId] ?? []).filter { !$0.archived && $0.id != mainId }
      .sorted { $0.lastActiveAt > $1.lastActiveAt }
  }
}
