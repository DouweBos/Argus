import type { ToolResultBlockData } from "./helpers";
import type { Meta, StoryObj } from "@storybook/react";
import { ToolResultImage } from "../ToolResultImage/ToolResultImage";
import { ToolCall } from "./ToolCall";

const meta: Meta<typeof ToolCall> = {
  title: "Chat/ToolCall",
  component: ToolCall,
  tags: ["autodocs"],
  args: {
    resolveImageSrc: (block) => block.data,
  },
};
export default meta;
type Story = StoryObj<typeof ToolCall>;

export const Bash: Story = {
  args: {
    toolCall: {
      id: "1",
      name: "Bash",
      input: { command: "pnpm build" },
      result: "Build succeeded in 4.2s",
    },
  },
};

export const Edit: Story = {
  args: {
    toolCall: {
      id: "2",
      name: "Edit",
      input: {
        file_path: "/src/app.ts",
        old_string: "const port = 3000;",
        new_string: "const port = 8080;",
      },
      result: "ok",
    },
  },
};

const IMAGE: ToolResultBlockData = {
  type: "image",
  mediaType: "image/svg+xml",
  data:
    "data:image/svg+xml;base64," +
    btoa(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="#059669"/></svg>',
    ),
};

export const ReadImage: Story = {
  args: {
    toolCall: {
      id: "3",
      name: "Read",
      input: { file_path: "/shot.png" },
      result: [{ type: "text", text: "Read image" }, IMAGE],
    },
  },
};

/** A screenshot fetched on demand: its frame while it loads, via `renderImage`. */
export const ReadImageLoading: Story = {
  args: {
    toolCall: {
      id: "3l",
      name: "Read",
      input: { file_path: "/shot.png" },
      result: [
        { type: "text", text: "Read image" },
        { type: "image", mediaType: "image/png", width: 1440, height: 900 },
      ],
    },
    renderImage: (block) => (
      <ToolResultImage
        height={block.height}
        status="loading"
        width={block.width}
      />
    ),
  },
};

export const ReadImageFailed: Story = {
  args: {
    toolCall: {
      id: "3f",
      name: "Read",
      input: { file_path: "/shot.png" },
      result: [
        { type: "text", text: "Read image" },
        { type: "image", mediaType: "image/png", width: 1440, height: 900 },
      ],
    },
    renderImage: (block) => (
      <ToolResultImage
        height={block.height}
        status="failed"
        width={block.width}
        onRetry={() => {}}
      />
    ),
  },
};

export const TaskWithChildren: Story = {
  args: {
    toolCall: {
      id: "4",
      name: "Task",
      input: { description: "investigate the bug" },
      children: [
        { kind: "text", text: "Looking into it" },
        {
          kind: "tool_use",
          toolCall: {
            id: "4a",
            name: "Grep",
            input: { pattern: "TODO" },
            result: "3 hits",
          },
        },
      ],
    },
  },
};

export const AwaitingPermission: Story = {
  args: {
    toolCall: {
      id: "5",
      name: "Bash",
      input: { command: "rm -rf build" },
      pendingPermission: true,
    },
  },
};

const BACKGROUND_CHILDREN = [
  {
    kind: "tool_use" as const,
    toolCall: {
      id: "bg-c1",
      name: "Bash",
      input: { command: "pnpm vitest run" },
      result: "ok",
    },
  },
];

export const BackgroundAgentRunning: Story = {
  args: {
    toolCall: {
      id: "bg1",
      name: "Agent",
      input: {
        description: "Mac new-agent composer QoL",
        subagent_type: "general-purpose",
        run_in_background: true,
      },
      result: "Async agent launched successfully.",
      background: { status: "running", startedAt: Date.now() - 252_000 },
      children: BACKGROUND_CHILDREN,
    },
  },
};

export const BackgroundAgentDone: Story = {
  args: {
    toolCall: {
      id: "bg2",
      name: "Agent",
      input: {
        description: "Mac new-agent composer QoL",
        subagent_type: "general-purpose",
        run_in_background: true,
      },
      result: "Async agent launched successfully.",
      background: {
        status: "completed",
        startedAt: Date.now() - 1_121_000,
        durationMs: 1_121_000,
      },
      children: BACKGROUND_CHILDREN,
    },
  },
};

export const BackgroundBashFailed: Story = {
  args: {
    toolCall: {
      id: "bg3",
      name: "Bash",
      input: { command: "pnpm lint", run_in_background: true },
      result: "Command running in background with ID: b5vmmc4ng.",
      background: {
        status: "failed",
        startedAt: Date.now(),
        durationMs: 41_000,
      },
    },
  },
};

const ASK_REVIEWER = {
  name: "mcp__argus__ask_teammate",
  input: {
    handle: "reviewer",
    message:
      "Does the retry in packages/host/src/services/session/merge.ts need a cap, or is the backoff enough on its own?",
  },
};

/** A hand-off to a teammate, waiting on its answer. */
export const AskTeammateRunning: Story = {
  args: { toolCall: { id: "ask-1", ...ASK_REVIEWER } },
};

/**
 * The teammate answered: "Asked @reviewer", opening to the question, the
 * answer and Open Conversation, which goes to the reviewer's conversation.
 */
export const AskTeammateAnswered: Story = {
  args: {
    onOpenConversation: () => {},
    toolCall: {
      id: "ask-2",
      ...ASK_REVIEWER,
      result:
        "Cap it at five attempts: the backoff alone keeps retrying a merge that conflicts forever.\n\n[Conversation with @reviewer](argus://teammates/t-reviewer/threads/th-42)",
    },
  },
};
