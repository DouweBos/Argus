/**
 * What each connected client said it understands (`connection.features`), so
 * newer shapes reach only the clients that read them.
 */

import { currentConnectionId } from "@argus/gateway/connectionScope";
import { CLIENT_FEATURE_IMAGE_REFS } from "@argus/remote-protocol";

const byConnection = new Map<string, Set<string>>();

export function setClientFeatures(
  connectionId: string,
  features: string[],
): void {
  byConnection.set(connectionId, new Set(features));
}

export function dropClientFeatures(connectionId: string): void {
  byConnection.delete(connectionId);
}

export function clientHasFeature(
  connectionId: string,
  feature: string,
): boolean {
  return byConnection.get(connectionId)?.has(feature) ?? false;
}

/**
 * Whether the current request must get transcript images inline, the shape
 * clients had before `image_refs`. In-process callers never do.
 */
export function wantsInlineImages(): boolean {
  const connectionId = currentConnectionId();

  return (
    connectionId !== null &&
    !clientHasFeature(connectionId, CLIENT_FEATURE_IMAGE_REFS)
  );
}
