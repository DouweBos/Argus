import Foundation

/// How the Mac's window gives up width as it narrows: the app sidebar hides
/// first, then a right side panel moves under the centre, then the git view's
/// own sidebar collapses. Each comes back once there's room for it, and the
/// user's own choices (a sidebar they hid, the panel's dock) are never changed.
public enum WindowFit {
  /// What each part takes from the window's width, as laid out right now.
  public struct Room: Equatable, Sendable {
    public var width: Double
    /// The app sidebar's column, as last drawn.
    public var sidebar: Double
    /// A side panel beside the centre at the user's dock, with its divider; 0 when it's
    /// closed, maximized or docked at the bottom by the user.
    public var panel: Double
    /// The least the centre needs without the git sidebar.
    public var centre: Double
    /// The git view's sidebar with its rule; 0 off the git view.
    public var gitSidebar: Double

    public init(width: Double, sidebar: Double, panel: Double, centre: Double, gitSidebar: Double = 0) {
      self.width = width
      self.sidebar = sidebar
      self.panel = panel
      self.centre = centre
      self.gitSidebar = gitSidebar
    }
  }

  public struct State: Equatable, Sendable {
    public var sidebar: SidebarFit.State
    /// A right panel moved to the bottom to make room; the dock preference is unchanged.
    public var panelAtBottom: Bool
    public var gitSidebarCollapsed: Bool

    public init(sidebar: SidebarFit.State, panelAtBottom: Bool = false, gitSidebarCollapsed: Bool = false) {
      self.sidebar = sidebar
      self.panelAtBottom = panelAtBottom
      self.gitSidebarCollapsed = gitSidebarCollapsed
    }
  }

  public static func fit(_ state: State, room: Room) -> State {
    guard room.width > 0 else { return state }
    // A sidebar the user hid stays hidden and frees its room for the rest.
    let sidebarWanted = state.sidebar.shown || state.sidebar.autoHidden
    func fits(sidebar: Bool, panel: Bool, git: Bool) -> Bool {
      let need =
        (sidebar ? room.sidebar : 0) + (panel ? room.panel : 0) + room.centre + (git ? room.gitSidebar : 0)
      return need <= room.width
    }
    let steps = [
      (sidebar: sidebarWanted, panel: true, git: true),
      (sidebar: false, panel: true, git: true),
      (sidebar: false, panel: false, git: true),
      (sidebar: false, panel: false, git: false),
    ]
    let step = steps.first { fits(sidebar: $0.sidebar, panel: $0.panel, git: $0.git) } ?? steps[steps.count - 1]
    var next = state
    if sidebarWanted {
      next.sidebar = SidebarFit.fit(state.sidebar, cramped: !step.sidebar)
    }
    next.panelAtBottom = room.panel > 0 && !step.panel
    next.gitSidebarCollapsed = room.gitSidebar > 0 && !step.git
    return next
  }
}
