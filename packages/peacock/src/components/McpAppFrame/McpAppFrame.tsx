import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./McpAppFrame.module.css";
import {
  clampMcpAppHeight,
  MCP_APP_INITIAL_HEIGHT,
  McpAppBridge,
  type McpAppCall,
  type McpAppContext,
  type McpAppOutput,
  mcpAppDocument,
} from "./mcpAppBridge";

/** The view an MCP tool ships, as its server answered `resources/read`. */
export interface McpAppFrameResource {
  uri: string;
  html: string;
  connectDomains: string[];
  resourceDomains: string[];
  prefersBorder?: boolean;
}

export interface McpAppFrameProps {
  resource: McpAppFrameResource;
  call: McpAppCall;
  dark: boolean;
  hostVersion?: string;
}

/**
 * One MCP Apps view under its tool call, display-only: a sandboxed frame with
 * no same-origin access, popups or navigation of the page, behind a CSP that
 * reaches only the origins its server declared.
 */
export function McpAppFrame({ resource, ...rest }: McpAppFrameProps) {
  const document = useMemo(
    () =>
      mcpAppDocument(
        resource.html,
        resource.connectDomains,
        resource.resourceDomains,
      ),
    [resource.html, resource.connectDomains, resource.resourceDomains],
  );

  // A new document is a new view: a fresh bridge and height.
  return (
    <LoadedFrame
      key={document}
      document={document}
      bordered={resource.prefersBorder !== false}
      {...rest}
    />
  );
}

function LoadedFrame({
  document,
  bordered,
  call,
  dark,
  hostVersion = "0",
}: Omit<McpAppFrameProps, "resource"> & {
  document: string;
  bordered: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [bridge] = useState(() => new McpAppBridge());
  const [height, setHeight] = useState(MCP_APP_INITIAL_HEIGHT);
  const latest = useRef<{ call: McpAppCall; context: McpAppContext }>({
    call,
    context: { dark, platform: "web", hostVersion },
  });

  useEffect(() => {
    latest.current = { call, context: { dark, platform: "web", hostVersion } };
  });

  useEffect(() => {
    const deliver = (outputs: McpAppOutput[]) => {
      for (const out of outputs) {
        if (out.kind === "resize") {
          setHeight(clampMcpAppHeight(out.height));
        } else {
          // The frame's origin is opaque, so "*" is the only target that reaches it.
          frame.current?.contentWindow?.postMessage(out.message, "*");
        }
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) {
        return;
      }
      deliver(
        bridge.receive(event.data, latest.current.call, latest.current.context),
      );
    };
    window.addEventListener("message", onMessage);
    deliver(bridge.update(latest.current.call));

    return () => window.removeEventListener("message", onMessage);
  }, [bridge, call]);

  return (
    <iframe
      ref={frame}
      className={`${styles.frame} ${bordered ? styles.bordered : ""}`}
      height={height}
      sandbox="allow-scripts"
      srcDoc={document}
      title="App from the tool's MCP server"
    />
  );
}
