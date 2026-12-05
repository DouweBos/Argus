import type { AccountMember } from "@argus/remote-protocol/account";

/** How the log names a member's kind, for people. */
export function memberKindLabel(member: AccountMember): string {
  if (member.role === "host") {
    return hostPlatformLabel(member.platform);
  }
  switch (member.kind) {
    case "ios":
      return "iPhone";
    case "android":
      return "Android phone";
    case "mac":
      return "Mac app";
    case "electron":
      return "Desktop app";
    case "web":
      return "Browser";
    // A kind added after this build: still a trusted device, just unnamed.
    default:
      return "Device";
  }
}

function hostPlatformLabel(platform: string): string {
  switch (platform) {
    case "darwin":
      return "Mac computer";
    case "linux":
      return "Linux computer";
    case "win32":
      return "Windows computer";
    // A platform added after this build: still a trusted host, just unnamed.
    default:
      return "Computer";
  }
}

export function addedLabel(member: AccountMember): string {
  return `added ${new Date(member.created_at).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  })}`;
}
