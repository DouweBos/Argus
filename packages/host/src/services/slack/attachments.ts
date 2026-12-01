/** Slack files on a message: images go to the agent, the rest are named. */

import type { SlackBotDeps } from "./deps";
import type { SlackFileRef } from "./threads";
import type { ImageAttachment } from "@argus/remote-protocol";
import { warn } from "@argus/host/logger";

export const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);
const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export async function downloadImages(
  api: SlackBotDeps["api"],
  files: SlackFileRef[],
): Promise<ImageAttachment[]> {
  const out: ImageAttachment[] = [];
  for (const file of files
    .filter((f) => IMAGE_TYPES.has(f.mimetype))
    .slice(0, MAX_IMAGES)) {
    try {
      const data = await api.download(file.url, MAX_IMAGE_BYTES);
      out.push({ data: data.toString("base64"), media_type: file.mimetype });
    } catch (e) {
      warn(`[slack] couldn't download an attachment: ${String(e)}`);
    }
  }

  return out;
}

/** Files the agent can't see are named, so it knows they exist. */
export function withFileNotes(text: string, files: SlackFileRef[]): string {
  const others = files.filter((f) => !IMAGE_TYPES.has(f.mimetype));
  if (others.length === 0) {
    return text;
  }
  const names = others.map((f) => f.name).join(", ");

  return `${text}\n\n(Also attached in Slack, not passed on: ${names})`.trim();
}
