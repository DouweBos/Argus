/**
 * The window's sidebar, as on Argus for Mac: search and new session on top,
 * the everyday screens, every project with its sessions in their folders, and the occasional
 * screens along the foot. Selection is read off the URL.
 */

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  AppSidebar,
  AppSidebarFooter,
  AppSidebarNavItem,
  FlatIconButton,
  Icons,
  SidebarSearchField,
} from "@argus/peacock";
import type { RemoteProject } from "../../lib/protocol";
import { appNavigate } from "../../routing/router";
import { projectScreen, type Screen } from "../../routing/screens";
import { useConnectionStore } from "../../stores/connection";
import { linearConnected, useIntegrationsStore } from "../../stores/integrations";
import { useUnseenNotifications } from "../../stores/notifications";
import { useProjectsStore } from "../../stores/projects";
import { useInboxBadge } from "../automations/useInbox";
import { ConnectionBadge } from "../ConnectionBadge";
import { capture } from "../../telemetry/telemetry";
import { PUSHED_LIST_REFRESH_MS, useLiveRefresh } from "../useLiveRefresh";
import { useUnreadTeammatesBadge } from "../teammates/useTeammates";
import { useFolderActions } from "./SidebarFolders";
import { SidebarProjectList } from "./SidebarProjectList";

interface Destination {
  label: string;
  icon: ReactNode;
  to: Screen;
  isOn: (screen: Screen) => boolean;
}

const is =
  (...names: Screen["name"][]) =>
  (screen: Screen) =>
    names.includes(screen.name);

const PRIMARY: Destination[] = [
  {
    label: "Home",
    icon: <Icons.HomeIcon size={14} />,
    to: { name: "projects" },
    isOn: is("projects"),
  },
  {
    label: "Inbox",
    icon: <Icons.InboxIcon size={15} />,
    to: { name: "inbox" },
    isOn: is("inbox", "proposal"),
  },
  {
    label: "Devices",
    icon: <Icons.SimulatorIcon size={14} />,
    to: { name: "devices" },
    isOn: is("devices", "device"),
  },
  {
    label: "Teammates",
    icon: <Icons.PersonIcon size={14} />,
    to: { name: "teammates" },
    // Background automations live under Teammates.
    isOn: is(
      "teammates",
      "teammateGallery",
      "teammate",
      "automations",
      "automation",
      "automationRun",
      "quickRun",
      "quickRunDetail",
      "upcoming",
      "describe",
    ),
  },
];

const ISSUES: Destination = {
  label: "Issues",
  icon: <Icons.LinearIcon size={14} />,
  to: { name: "issues", scope: "assigned", query: null, issueRef: null },
  isOn: is("issues"),
};

function useProjectLists(ready: boolean, projects: RemoteProject[]) {
  const loadSessions = useProjectsStore((s) => s.loadSessions);
  const loadAgents = useProjectsStore((s) => s.loadAgents);
  const refreshProjects = useProjectsStore((s) => s.refreshProjects);
  const roots = projects.map((p) => p.repo_root).join("\n");
  const refresh = useCallback(() => {
    refreshProjects({ background: true }).catch(() => {});
    for (const root of roots ? roots.split("\n") : []) {
      loadSessions(root).catch(() => {});
      loadAgents(root).catch(() => {});
    }
  }, [loadAgents, loadSessions, refreshProjects, roots]);
  useLiveRefresh(ready, refresh, PUSHED_LIST_REFRESH_MS);
}

export function WebSidebar({
  screen,
  onNavigate,
}: {
  screen: Screen;
  /** After a pick, e.g. to close the drawer on a narrow window. */
  onNavigate?: () => void;
}) {
  const connection = useConnectionStore((s) => s.connection);
  const account = useConnectionStore((s) => s.identity?.account);
  const hasControl = useConnectionStore((s) => s.hasControl());
  const projects = useProjectsStore((s) => s.projects);
  const waiting = useInboxBadge();
  const unreadTeammates = useUnreadTeammatesBadge();
  const unseen = useUnseenNotifications();
  const showsIssues = useIntegrationsStore((s) => linearConnected(s.integrations));
  const refreshIntegrations = useIntegrationsStore((s) => s.refreshIntegrations);
  const archivedCount = useProjectsStore((s) =>
    Object.values(s.sessionsByRepo).reduce(
      (n, list) => n + list.filter((x) => x.archived_at != null).length,
      0,
    ),
  );
  const folderActions = useFolderActions();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  useProjectLists(connection === "ready", projects);
  useEffect(() => {
    if (connection === "ready") {
      refreshIntegrations({ background: true }).catch(() => {});
    }
  }, [connection, refreshIntegrations]);

  const go = useCallback(
    (to: Screen) => {
      appNavigate(to);
      onNavigate?.();
    },
    [onNavigate],
  );
  const destinations = useMemo(
    () => (showsIssues ? [...PRIMARY, ISSUES] : PRIMARY),
    [showsIssues],
  );

  const footerButton = (
    label: string,
    icon: ReactNode,
    to: Screen,
    on: boolean,
    badge?: number,
  ) => (
    <FlatIconButton
      badge={badge}
      icon={icon}
      label={label}
      selected={on}
      size="lg"
      onClick={() => go(to)}
    />
  );

  return (
        <AppSidebar
        footer={
          <AppSidebarFooter
            leading={
              <>
                {footerButton(
                  "Settings",
                  <Icons.GearIcon size={15} />,
                  { name: "settings" },
                  is("settings", "settingsPage")(screen),
                )}
                {footerButton(
                  "Pull Requests",
                  <Icons.PullRequestIcon size={15} />,
                  { name: "pullRequests" },
                  is("pullRequests", "pullRequest")(screen),
                )}
                {footerButton(
                  "Usage",
                  <Icons.GaugeIcon size={15} />,
                  { name: "usage", tab: "limits", range: "30d" },
                  is("usage", "usageModel", "usagePrices")(screen),
                )}
              </>
            }
            trailing={footerButton(
              unseen > 0 ? `Notifications — ${unseen} new` : "Notifications",
              <Icons.BellIcon size={15} />,
              { name: "notifications" },
              is("notifications")(screen),
              unseen,
            )}
          />
        }
        nav={destinations.map((d) => (
          <AppSidebarNavItem
            key={d.label}
            count={
              d.label === "Inbox"
                ? waiting
                : d.label === "Teammates"
                  ? unreadTeammates
                  : undefined
            }
            icon={d.icon}
            label={d.label}
            selected={d.isOn(screen)}
            onClick={() => go(d.to)}
          />
        ))}
        status={
          connection === "ready" ? undefined : <ConnectionBadge state={connection} />
        }
        top={
          <>
            {account && (
              <FlatIconButton
                icon={<Icons.ChevronLeftIcon size={13} />}
                label="Computers"
                onClick={account.leave}
              />
            )}
            <SidebarSearchField
              value={search}
              onChange={(next) => {
                if (!search.trim() && next.trim()) {
                  capture("web_sidebar_filtered");
                }
                setSearch(next);
              }}
            />
            {folderActions.enabled && (
              <FlatIconButton
                icon={<Icons.FolderPlusIcon size={15} />}
                label="New Folder"
                onClick={folderActions.newFolder}
              />
            )}
            {hasControl && (
              <FlatIconButton
                disabled={projects.length === 0}
                icon={<Icons.ComposeIcon size={14} />}
                label="New session"
                onClick={() => {
                  const first = projects[0];
                  if (first) {
                    go(projectScreen(first.repo_root));
                  }
                }}
              />
            )}
          </>
        }
      >
        {projects.length === 0 && connection === "ready" && (
          <p className="aw-sidebar-empty">No projects yet</p>
        )}
        <SidebarProjectList
          actions={folderActions}
          go={go}
          query={query}
          screen={screen}
        />
        {folderActions.overlay}
        {archivedCount > 0 && !query && (
          <AppSidebarNavItem
            count={archivedCount}
            icon={<Icons.ArchiveIcon size={14} />}
            label="Archived"
            selected={screen.name === "archivedSessions"}
            onClick={() => go({ name: "archivedSessions" })}
          />
        )}
      </AppSidebar>
  );
}
