import type { ComponentType, KeyboardEvent, ReactNode } from "react";
import {
  AgentIcon,
  BranchIcon,
  ClockIcon,
  GaugeIcon,
  GearIcon,
  InboxIcon,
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
  | "device"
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
  device: SimulatorIcon,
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

export interface EntityPillProps {
  kind: EntityPillKind;
  children: ReactNode;
  onOpen: () => void;
  /** The link, shown as the tooltip. */
  title?: string;
}

/** An inline link to something in Argus, drawn as a pill: an icon for its kind, then its name. */
export function EntityPill({ kind, children, onOpen, title }: EntityPillProps) {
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
      <Icon size={11} className={styles.icon} />
      <span className={styles.label}>{children}</span>
    </span>
  );
}
