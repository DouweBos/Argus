/**
 * The two-pane split, derived from the URL: a master screen (the project list
 * or a project) and, when the URL names one, a detail screen beside it.
 */

import { repoOfSession } from "../routing/open";
import {
  HOME,
  paneFor,
  projectScreen,
  type Screen,
  sessionOfScreen,
} from "../routing/screens";
import { isShipScreen, shipParent } from "../routing/shipScreens";
import { useProjectsStore } from "../stores/projects";

/** The master screen last on screen, for detail screens that belong to no project. */
let lastMaster: Screen = HOME;

const sessionOf = sessionOfScreen;

/** The list an inbox, automations or teammates screen opened from: where Back goes. */
function listOf(screen: Screen): Screen | null {
  switch (screen.name) {
    case "proposal":
      return { name: "inbox" };
    case "automation":
    case "automationRun":
    case "quickRun":
    case "quickRunDetail":
    case "describe":
      return { name: "automations" };
    case "automations":
    case "upcoming":
    case "teammateGallery":
    case "teammate":
      return { name: "teammates" };
    default:
      return null;
  }
}

/**
 * What the master pane shows beside `screen`: itself when it is a master
 * screen; the project a session-scoped detail belongs to, once its sessions
 * are loaded; otherwise whatever was there before.
 */
export function useMasterScreen(screen: Screen): Screen {
  // Re-derive when a project's sessions arrive.
  useProjectsStore((s) => s.sessionsByRepo);
  if (paneFor(screen) === "master") {
    lastMaster = screen;

    return screen;
  }
  const sessionId = sessionOf(screen);
  const repoRoot = sessionId ? repoOfSession(sessionId) : null;

  return repoRoot ? projectScreen(repoRoot) : lastMaster;
}

/** Where Back goes when there is no in-app history (a deep link opened the tab). */
export function parentOf(screen: Screen): Screen {
  if (isShipScreen(screen)) {
    return shipParent(screen) ?? HOME;
  }
  switch (screen.name) {
    case "device":
      return { name: "devices" };
    case "settingsPage":
      return { name: "settings" };
    case "chat":
      return { name: "sessionHome", sessionId: screen.sessionId };
    case "file":
    case "search":
      return { name: "files", sessionId: screen.sessionId };
    case "fileDiff":
      return { name: "changes", sessionId: screen.sessionId, mode: screen.mode };
    case "issues":
      return screen.issueRef ? { ...screen, issueRef: null } : HOME;
    case "design":
      return screen.sessionId
        ? { name: "sessionHome", sessionId: screen.sessionId }
        : HOME;
    case "agent":
    case "session":
    case "sessionHome":
    case "changes":
    case "files":
    case "terminals":
    case "browser": {
      const repoRoot = repoOfSession(screen.sessionId);

      return repoRoot ? projectScreen(repoRoot) : HOME;
    }
    case "usageModel":
      return { name: "usage", tab: screen.tab, range: screen.range };
    case "usagePrices":
      return { name: "usage", tab: "cost", range: "30d" };
    case "automationRun":
      return { name: "automation", automationId: screen.automationId };
    case "quickRunDetail":
      return { name: "quickRun" };
    default:
      return listOf(screen) ?? HOME;
  }
}
