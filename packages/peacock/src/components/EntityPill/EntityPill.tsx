import type { ComponentType, KeyboardEvent, ReactNode } from "react";
import { CommitIcon } from "../../icons/HomeIcons";
import {
  ActionsIcon,
  AgentIcon,
  BranchIcon,
  ClockIcon,
  GaugeIcon,
  GearIcon,
  InboxIcon,
  IssueOpenedIcon,
  LinkIcon,
  PlayIcon,
  PullRequestIcon,
  SimulatorIcon,
  SparklesIcon,
  GuestsIcon,
  BugIcon,
  WrenchIcon,
  StarIcon,
} from "../../icons/Icons";
import styles from "./EntityPill.module.css";

/** What an `argus://` link in chat points at; the same kinds every client draws. */
export type EntityPillKind =
  | "agent"
  | "assistant"
  | "automation"
  | "blueprint"
  | "branch"
  /** A GitHub Actions run. */
  | "ciRun"
  | "commit"
  | "device"
  /** A GitHub or GitLab issue, opened on the code host. */
  | "externalIssue"
  | "inbox"
  | "issue"
  | "proposal"
  | "pullRequest"
  | "run"
  | "screen"
  | "session"
  | "settings"
  | "teammate"
  | "usage";

const ICONS: Record<
  EntityPillKind,
  ComponentType<{ size?: number; className?: string }>
> = {
  agent: AgentIcon,
  assistant: SparklesIcon,
  automation: ClockIcon,
  blueprint: WrenchIcon,
  branch: BranchIcon,
  ciRun: ActionsIcon,
  commit: CommitIcon,
  device: SimulatorIcon,
  externalIssue: IssueOpenedIcon,
  inbox: InboxIcon,
  issue: BugIcon,
  proposal: StarIcon,
  pullRequest: PullRequestIcon,
  run: PlayIcon,
  screen: LinkIcon,
  session: BranchIcon,
  settings: GearIcon,
  teammate: GuestsIcon,
  usage: GaugeIcon,
};

/** A kind's icon, for rows that name the same thing a pill does. */
export function EntityKindIcon({
  kind,
  size = 11,
  className,
}: {
  kind: EntityPillKind;
  size?: number;
  className?: string;
}) {
  const Icon = ICONS[kind];

  return <Icon size={size} className={className} />;
}

export interface EntityPillProps {
  kind: EntityPillKind;
  children: ReactNode;
  onOpen: () => void;
  /** The link, shown as the tooltip. */
  title?: string;
  /** Replaces the kind's icon: a pull request's or issue's state icon. */
  icon?: ReactNode;
}

/** An inline link to something in Argus, drawn as a pill: an icon for its kind, then its name. */
export function EntityPill({
  kind,
  children,
  onOpen,
  title,
  icon,
}: EntityPillProps) {
  const Icon = ICONS[kind];

  return (
    <span
      role="link"
      tabIndex={0}
      title={title}
      className={styles.pill}
      data-kind={kind}
      onClick={(e) => {
        e.preventDefault();
        onOpen();
      }}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      {icon ? (
        <span className={styles.icon}>{icon}</span>
      ) : (
        <Icon size={11} className={styles.icon} />
      )}
      <span className={styles.label}>{children}</span>
    </span>
  );
}
