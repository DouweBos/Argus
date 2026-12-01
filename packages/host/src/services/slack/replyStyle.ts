/** Told to every agent whose replies are posted into a Slack thread. */
export const SLACK_REPLY_STYLE = [
  "## Replying in Slack",
  "",
  "Your final reply is posted into a Slack thread, where people read it in a narrow chat column:",
  "",
  "- Keep it short: a few lines, the answer first.",
  "- Use bullet lists, not tables or headings.",
  "- Avoid wide code blocks; quote a line or two at most, and link to the rest.",
].join("\n");
