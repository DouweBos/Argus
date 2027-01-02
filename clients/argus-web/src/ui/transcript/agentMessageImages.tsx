/**
 * An agent's own message, drawn with the images it shows by path: a line of
 * nothing but `![alt](/absolute/path.png)` becomes those images, fetched from
 * the computer. Any other image stays text, and a web image stays a link that
 * is never loaded (spec: transcript-image).
 */

import { type ReactNode, useCallback, useMemo, useState } from "react";
import {
  type ChatImageScope,
  type ChatImageState,
  agentImagesIn,
  isolateAgentImageLines,
  parseAgentImageLine,
} from "@argus/client-core";
import {
  type AgentMessageImage,
  AgentMessageImages,
  Markdown,
} from "@argus/peacock";
import { useLocalImages } from "../../stores/chatImages";
import { Mermaid } from "../Mermaid";
import { renderEntityLink } from "./entityLinks";
import { ImageViewer } from "./ImageViewer";

const renderMermaid = (code: string) => <Mermaid code={code} />;

/** An image that isn't drawn: a web one as a link, a local one as its alt text. */
function imageAsText(url: string, label: string): ReactNode {
  if (/^https?:/i.test(url)) {
    return (
      <a href={url} rel="noopener noreferrer" target="_blank">
        {label || url}
      </a>
    );
  }

  return label;
}

function renderEmbed(kind: "image" | "link", url: string, label: string) {
  return kind === "image"
    ? imageAsText(url, label)
    : renderEntityLink(kind, url, label);
}

function statusOf(state: ChatImageState | undefined) {
  if (state?.status === "failed") {
    return state.reason === "host" ? "unavailable" : "failed";
  }

  return state?.status ?? "loading";
}

/** The message's markdown renderer, and the viewer it opens. */
export function useAgentMessageMarkdown(
  scope: ChatImageScope,
  texts: readonly string[],
): {
  renderMarkdown: (text: string) => ReactNode;
  viewer: ReactNode;
} {
  const joined = texts.join("\u0000");
  const images = useMemo(
    () => agentImagesIn(joined.split("\u0000")),
    [joined],
  );
  const paths = useMemo(() => images.map((i) => i.path), [images]);
  const views = useLocalImages(scope, paths);
  const [viewing, setViewing] = useState<number | null>(null);
  const loaded = images.flatMap((image, i) => {
    const state = views[i]?.state;

    return state?.status === "loaded"
      ? [{ src: state.url, alt: image.alt || "Image", path: image.path }]
      : [];
  });

  const viewFor = useCallback(
    (path: string, alt: string): AgentMessageImage => {
      const view = views.find((v) => v.path === path);
      const state = view?.state;

      return {
        alt,
        src: state?.status === "loaded" ? state.url : undefined,
        status: statusOf(state),
        onVisible: view?.load,
        onRetry: view?.retry,
        onActivate: () =>
          setViewing(Math.max(0, loaded.findIndex((l) => l.path === path))),
      };
    },
    // `views` is rebuilt on every change, so this follows it.
    [views, loaded],
  );

  const renderParagraph = (source: string) => {
    const line = parseAgentImageLine(source);

    return line ? (
      <AgentMessageImages images={line.map((i) => viewFor(i.path, i.alt))} />
    ) : null;
  };

  return {
    renderMarkdown: (text: string) => (
      <Markdown
        text={isolateAgentImageLines(text)}
        renderMermaid={renderMermaid}
        renderEmbed={renderEmbed}
        renderParagraph={images.length > 0 ? renderParagraph : undefined}
      />
    ),
    viewer:
      viewing !== null && loaded.length > 0 ? (
        <ImageViewer
          images={loaded}
          index={Math.min(viewing, loaded.length - 1)}
          onClose={() => setViewing(null)}
        />
      ) : null,
  };
}
