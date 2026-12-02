import Testing

@testable import ArgusCore

@Suite("Window fit")
struct WindowFitTests {
  typealias State = WindowFit.State
  static let roomy = State(sidebar: .init(shown: true, autoHidden: false))

  /// A 272pt sidebar, a 420pt right panel and its 7pt divider, the git view's 509pt panes and 231pt sidebar.
  static func git(_ width: Double, panel: Double = 427) -> WindowFit.Room {
    WindowFit.Room(width: width, sidebar: 272, panel: panel, centre: 509, gitSidebar: 231)
  }

  static func session(_ width: Double) -> WindowFit.Room {
    WindowFit.Room(width: width, sidebar: 272, panel: 427, centre: 420)
  }

  @Test("the git view gives up the sidebar, then the panel's edge, then its own sidebar, each at its threshold")
  func order() {
    #expect(WindowFit.fit(Self.roomy, room: Self.git(1439)) == Self.roomy)
    let noSidebar = WindowFit.fit(Self.roomy, room: Self.git(1438))
    #expect(noSidebar == State(sidebar: .init(shown: false, autoHidden: true)))
    #expect(WindowFit.fit(Self.roomy, room: Self.git(1167)) == noSidebar)
    let atBottom = WindowFit.fit(Self.roomy, room: Self.git(1166))
    #expect(atBottom == State(sidebar: .init(shown: false, autoHidden: true), panelAtBottom: true))
    #expect(WindowFit.fit(Self.roomy, room: Self.git(740)) == atBottom)
    #expect(
      WindowFit.fit(Self.roomy, room: Self.git(700))
        == State(sidebar: .init(shown: false, autoHidden: true), panelAtBottom: true, gitSidebarCollapsed: true))
  }

  @Test("each step undoes itself as the window widens again")
  func widening() {
    var state = WindowFit.fit(Self.roomy, room: Self.git(700))
    state = WindowFit.fit(state, room: Self.git(900))
    #expect(state == State(sidebar: .init(shown: false, autoHidden: true), panelAtBottom: true))
    state = WindowFit.fit(state, room: Self.git(1300))
    #expect(state == State(sidebar: .init(shown: false, autoHidden: true)))
    #expect(WindowFit.fit(state, room: Self.git(1500)) == Self.roomy)
  }

  @Test("a session view at 700, 900 and 1300pt")
  func session() {
    #expect(WindowFit.fit(Self.roomy, room: Self.session(700)).panelAtBottom)
    #expect(WindowFit.fit(Self.roomy, room: Self.session(900)) == State(sidebar: .init(shown: false, autoHidden: true)))
    #expect(WindowFit.fit(Self.roomy, room: Self.session(1300)) == Self.roomy)
  }

  @Test("a wider sidebar or panel gives way sooner")
  func realWidths() {
    let wide = WindowFit.Room(width: 1300, sidebar: 380, panel: 427, centre: 509, gitSidebar: 231)
    #expect(!WindowFit.fit(Self.roomy, room: wide).sidebar.shown)
    #expect(WindowFit.fit(Self.roomy, room: Self.git(1300, panel: 607)).panelAtBottom)
  }

  @Test("no panel beside the centre, or one the user docked at the bottom, is never moved")
  func userDock() {
    let state = WindowFit.fit(Self.roomy, room: Self.git(700, panel: 0))
    #expect(!state.panelAtBottom)
    #expect(state.gitSidebarCollapsed)
    #expect(WindowFit.fit(Self.roomy, room: Self.git(800, panel: 0)) == State(sidebar: .init(shown: false, autoHidden: true)))
  }

  @Test("a sidebar the user hid stays hidden, and its room goes to the panel")
  func userHiddenSidebar() {
    let hidden = State(sidebar: .init(shown: false, autoHidden: false))
    #expect(WindowFit.fit(hidden, room: Self.git(1500)) == hidden)
    #expect(WindowFit.fit(hidden, room: Self.git(1200)) == hidden)
    #expect(WindowFit.fit(hidden, room: Self.git(1100)).panelAtBottom)
  }

  @Test("off the git view there's no git sidebar to collapse")
  func noGit() {
    #expect(!WindowFit.fit(Self.roomy, room: Self.session(300)).gitSidebarCollapsed)
  }

  @Test("before the first layout nothing moves")
  func unmeasured() {
    let state = State(sidebar: .init(shown: false, autoHidden: true), panelAtBottom: true)
    #expect(WindowFit.fit(state, room: Self.git(0)) == state)
  }
}
