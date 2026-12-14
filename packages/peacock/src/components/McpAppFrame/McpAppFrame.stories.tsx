import type { McpAppCall } from "./mcpAppBridge";
import type { Meta, StoryObj } from "@storybook/react";
import { useEffect, useState } from "react";
import { ToolCall } from "../ToolCall/ToolCall";
import { McpAppFrame } from "./McpAppFrame";
import {
  mcpAppFixtureCall,
  mcpAppFixtureInput,
  mcpAppFixtureResource,
} from "./mcpAppFixture";

const meta: Meta<typeof McpAppFrame> = {
  title: "Chat/McpAppFrame",
  component: McpAppFrame,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    resource: mcpAppFixtureResource,
    call: mcpAppFixtureCall,
    dark: true,
    hostVersion: "1.0",
  },
};
export default meta;
type Story = StoryObj<typeof McpAppFrame>;

/** A finished call: the app is told the input, then the result. */
export const Done: Story = {};

/** Light theme: the app is told the host's theme at `ui/initialize`. */
export const Light: Story = { args: { dark: false } };

/** Still running: the app has the input and shows what it shows while waiting. */
export const Running: Story = {
  args: { call: { input: mcpAppFixtureInput } },
};

/** The server asked for no border. */
export const Borderless: Story = {
  args: { resource: { ...mcpAppFixtureResource, prefersBorder: false } },
};

function UnderToolCall() {
  const [call, setCall] = useState<McpAppCall>({ input: mcpAppFixtureInput });
  useEffect(() => {
    const done = setTimeout(() => setCall(mcpAppFixtureCall), 1500);

    return () => clearTimeout(done);
  }, []);
  const finished = call.result !== undefined;

  return (
    <div>
      <ToolCall
        resolveImageSrc={() => undefined}
        toolCall={{
          id: "m1",
          name: "mcp__charts__bar_chart",
          input: call.input,
          result: finished ? call.result?.[0] : undefined,
        }}
      />
      <McpAppFrame
        resource={mcpAppFixtureResource}
        call={call}
        dark
        hostVersion="1.0"
      />
    </div>
  );
}

/** Under its tool call card, as the transcript shows it; the call finishes after 1.5 s. */
export const InTranscript: Story = {
  render: () => <UnderToolCall />,
};
