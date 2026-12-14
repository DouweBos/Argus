package dev.houwert.argus.desktop.git

import dev.houwert.argus.app.screens.git.PullRequestTab
import dev.houwert.argus.ui.components.PullRequestLabels
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PullRequestDetailRoutingTest {
  @Test
  fun titleIsTheRepoShortNameAndNumber() {
    assertEquals("luma #482", PullRequestLabels.windowTitle("acme/luma", 482, "https://github.com/acme/luma/pull/482"))
    assertEquals("project !12", PullRequestLabels.windowTitle("group/sub/project", 12, "https://gitlab.com/group/sub/project/-/merge_requests/12"))
    assertEquals("luma #3", PullRequestLabels.windowTitle("luma", 3, null))
  }

  @Test
  fun pickingGuidePushesTheGuideRouteAndLeavingItPopsBack() {
    assertEquals(true, PullRequestTab.routeChange(PullRequestTab.Guide, routeGuide = false))
    assertEquals(false, PullRequestTab.routeChange(PullRequestTab.Commits, routeGuide = true))
    assertEquals(false, PullRequestTab.routeChange(PullRequestTab.Overview, routeGuide = true))
    assertNull(PullRequestTab.routeChange(PullRequestTab.Checks, routeGuide = false))
    assertNull(PullRequestTab.routeChange(PullRequestTab.Guide, routeGuide = true))
  }

  @Test
  fun aPanelWithoutARouteKeepsItsOwnTabs() {
    assertNull(PullRequestTab.routeChange(PullRequestTab.Guide, routeGuide = null))
    assertEquals(PullRequestTab.Guide, PullRequestTab.shown(PullRequestTab.Guide, routeGuide = null))
  }

  @Test
  fun theRouteOwnsTheGuideTab() {
    assertEquals(PullRequestTab.Guide, PullRequestTab.shown(PullRequestTab.Overview, routeGuide = true))
    assertEquals(PullRequestTab.Overview, PullRequestTab.shown(PullRequestTab.Guide, routeGuide = false))
    assertEquals(PullRequestTab.Files, PullRequestTab.shown(PullRequestTab.Files, routeGuide = false))
  }
}
