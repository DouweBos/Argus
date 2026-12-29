/**
 * The building chat: the Assistant, opened with a prompt waiting in its
 * composer so the user can tailor it before sending.
 */

import type {
  AssistantClient,
  OpenedAssistant,
  WidgetComposeIntent,
} from "@argus/remote-protocol";
import { openAssistant } from "../assistant/session";
import { setComposerDraftText } from "../composerDrafts/store";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { requireWidget } from "./manager";
import { templateSpec } from "./templates";

export interface ComposeInput {
  client: AssistantClient;
  intent: WidgetComposeIntent;
  template_id?: string;
  widget_id?: string;
}

/** What waits in the composer; empty for a new widget. */
export function composePrompt(input: ComposeInput): string {
  switch (input.intent) {
    case "new":
      return "";
    case "template": {
      const spec = input.template_id ? templateSpec(input.template_id) : null;
      if (!spec) {
        throw `Template not found: ${input.template_id ?? ""}`;
      }

      return spec.prompt;
    }
    case "edit": {
      const widget = requireWidget(input.widget_id ?? "");

      return `Change my "${widget.title}" widget: `;
    }
    case "fix": {
      const widget = requireWidget(input.widget_id ?? "");

      return `My "${widget.title}" widget couldn't refresh${widget.error ? ` (${widget.error})` : ""}. Fix it.`;
    }
  }
}

export async function composeWidget(
  input: ComposeInput,
  deviceId: string | null,
): Promise<OpenedAssistant> {
  const prompt = composePrompt(input);
  const opened = await openAssistant(input.client, "panel", deviceId);
  setComposerDraftText(opened.agent_id, prompt, {
    device: deviceId ?? "console",
  });
  telemetryCapture("widget_compose_opened", {
    intent: input.intent,
    platform: input.client,
  });

  return opened;
}
