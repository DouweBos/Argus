/**
 * A sidebar session's right-click menu: its workflow status and note, and
 * Mark as unread, Mute Notifications, Pause or Resume and Archive, as the Mac
 * sidebar's and the phone's session menus offer.
 */

import { type MouseEvent, type ReactNode, useState } from "react";
import {
  canPauseSession,
  canResumeSession,
  effectiveWorkflowStatus,
  pauseLabel,
  setWorkflowStatus,
} from "@argus/client-core";
import {
  Button,
  ContextMenu,
  type ContextMenuItem,
  Dialog,
  DialogBody,
  Icons,
  DialogFooter,
  Input,
  SESSION_WORKFLOW_STATUS_LABELS,
  SESSION_WORKFLOW_STATUSES,
  SessionStatusIcon,
} from "@argus/peacock";
import type { RemoteSession, SessionWorkflowStatus } from "../../lib/protocol";
import { useConnectionStore } from "../../stores/connection";
import { setSessionMuted } from "../../stores/notificationMute";
import { useProjectsStore } from "../../stores/projects";
import { usePauseActions } from "../pause/usePauseActions";

interface TriageActions {
  set: (status: SessionWorkflowStatus | null) => void;
  editNote: () => void;
  setUnread: (unread: boolean) => void;
  setMuted: (muted: boolean) => void;
  setArchived: (archived: boolean) => void;
  pause: () => void;
  resume: () => void;
}

/** Mute or Unmute Notifications; nothing on a host that can't mute. */
export function muteItem(
  muted: boolean | undefined,
  setMuted: (muted: boolean) => void,
): ContextMenuItem[] {
  if (muted === undefined) {
    return [];
  }

  return [
    muted
      ? {
          icon: <Icons.BellIcon size={12} />,
          label: "Unmute Notifications",
          onClick: () => setMuted(false),
        }
      : {
          icon: <Icons.BellOffIcon size={12} />,
          label: "Mute Notifications",
          onClick: () => setMuted(true),
        },
  ];
}

/** Pause, Resume, or the transition under way; nothing for a session that can't pause. */
function pauseItem(
  session: RemoteSession,
  { pause, resume }: Pick<TriageActions, "pause" | "resume">,
): ContextMenuItem[] {
  if (canResumeSession(session)) {
    return [
      { icon: <Icons.PlayIcon size={11} />, label: "Resume", onClick: resume },
    ];
  }
  if (canPauseSession(session)) {
    return [
      {
        icon: <Icons.PauseIcon size={12} />,
        label: "Pause",
        description: "Free its folder; everything stays on the remote",
        onClick: pause,
      },
    ];
  }
  const transition = session.pause_transition ? pauseLabel(session) : null;

  return transition ? [{ disabled: true, label: transition }] : [];
}

export function sessionTriageItems(
  session: RemoteSession,
  {
    set,
    editNote,
    setUnread,
    setMuted,
    setArchived,
    pause,
    resume,
  }: TriageActions,
): ContextMenuItem[] {
  const current = effectiveWorkflowStatus(session);
  const done = current === "done";
  const prClosed =
    session.pull_request?.state === "merged" ||
    session.pull_request?.state === "closed";

  return [
    done
      ? {
          label: "Move back to active",
          // A merged PR would make it done again; only a set status holds it open.
          onClick: () => set(prClosed ? "in_progress" : null),
        }
      : { label: "Mark as done", onClick: () => set("done") },
    {
      label: "Status",
      trailing: current ? SESSION_WORKFLOW_STATUS_LABELS[current] : undefined,
      children: [
        ...SESSION_WORKFLOW_STATUSES.map(
          (status): ContextMenuItem => ({
            icon: <SessionStatusIcon status={status} />,
            label: SESSION_WORKFLOW_STATUS_LABELS[status],
            selected: status === current,
            onClick: () => set(status),
          }),
        ),
        ...(setWorkflowStatus(session)
          ? [
              { separator: true } as const,
              {
                label: session.pull_request
                  ? "Follow pull request"
                  : "Clear status",
                onClick: () => set(null),
              },
            ]
          : []),
      ],
    },
    {
      label: session.status_note ? "Edit note" : "Add note",
      onClick: editNote,
    },
    session.unread
      ? { label: "Mark as read", onClick: () => setUnread(false) }
      : { label: "Mark as unread", onClick: () => setUnread(true) },
    ...muteItem(session.notifications_muted, setMuted),
    { separator: true },
    ...pauseItem(session, { pause, resume }),
    session.archived_at
      ? { label: "Restore", onClick: () => setArchived(false) }
      : {
          icon: <Icons.ArchiveIcon size={13} />,
          label: "Archive",
          onClick: () => setArchived(true),
        },
  ];
}

/** Right-click handler and what to render for it: the menu, or the note dialog. */
export function useSessionTriageMenu(session: RemoteSession): {
  onContextMenu?: (event: MouseEvent<HTMLButtonElement>) => void;
  overlay: ReactNode;
} {
  const hasControl = useConnectionStore((s) => s.hasControl());
  const setSessionStatus = useProjectsStore((s) => s.setSessionStatus);
  const setSessionUnread = useProjectsStore((s) => s.setSessionUnread);
  const setSessionArchived = useProjectsStore((s) => s.setSessionArchived);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [editingNote, setEditingNote] = useState(false);
  const pausing = usePauseActions(session);
  const triageable =
    hasControl && (session.kind === "worktree" || session.kind === "scratch_pad");
  if (!triageable) {
    return { overlay: null };
  }
  const set = (status: SessionWorkflowStatus | null, note?: string) => {
    setSessionStatus(session, status, note).catch(() => {});
  };

  return {
    onContextMenu: (event) => {
      event.preventDefault();
      setMenu({ x: event.clientX, y: event.clientY });
    },
    overlay: (
      <>
        {menu && (
          <ContextMenu
            items={sessionTriageItems(session, {
              set,
              editNote: () => setEditingNote(true),
              setUnread: (unread) => {
                setSessionUnread(session, unread).catch(() => {});
              },
              setMuted: (muted) => {
                setSessionMuted(session, muted).catch(() => {});
              },
              setArchived: (archived) => {
                setSessionArchived(session, archived).catch(() => {});
              },
              pause: pausing.pause,
              resume: pausing.resume,
            })}
            position={menu}
            onClose={() => setMenu(null)}
          />
        )}
        {pausing.overlay}
        {editingNote && (
          <NoteDialog
            initial={session.status_note ?? ""}
            onCancel={() => setEditingNote(false)}
            onSave={(note) => {
              setEditingNote(false);
              set(setWorkflowStatus(session), note);
            }}
          />
        )}
      </>
    ),
  };
}

function NoteDialog({
  initial,
  onCancel,
  onSave,
}: {
  initial: string;
  onCancel: () => void;
  onSave: (note: string) => void;
}) {
  const [note, setNote] = useState(initial);

  return (
    <Dialog
      title={initial ? "Edit note" : "Add note"}
      titleId="aw-session-note"
      onClose={onCancel}
    >
      <DialogBody>
        <Input
          autoFocus
          aria-label="Note"
          placeholder="Waiting on CI"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              onSave(note.trim());
            }
          }}
        />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => onSave(note.trim())}>
          Save
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
