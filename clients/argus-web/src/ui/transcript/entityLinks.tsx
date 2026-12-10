/** `argus://` links in chat as pills that open their screen in this tab. */

import { parseEntityLink } from "@argus/client-core";
import { EntityPill } from "@argus/peacock";
import { appNavigate } from "../../routing/router";
import { screenFromPath, screenPattern } from "../../routing/screens";
import { isFallback } from "../../telemetry/links";
import { capture } from "../../telemetry/telemetry";

function openEntityLink(path: string): void {
  const screen = screenFromPath(path);
  capture("web_link_opened", {
    screen: screenPattern(screen),
    via: "chat",
    fallback: isFallback(path),
  });
  appNavigate(screen);
}

export function renderEntityLink(
  kind: "image" | "link",
  url: string,
  label: string,
) {
  const link = kind === "link" ? parseEntityLink(url) : null;
  if (!link) {
    return null;
  }

  return (
    <EntityPill
      kind={link.kind}
      title={link.path}
      onOpen={() => openEntityLink(link.path)}
    >
      {label}
    </EntityPill>
  );
}
