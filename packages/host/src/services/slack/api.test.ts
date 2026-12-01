import { describe, expect, it, vi } from "vitest";
import { SlackApi } from "./api";

function slack(body: Record<string, unknown>, status = 200) {
  return vi.fn(
    async (_url: Request | URL | string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), { status }),
  );
}

describe("a message's permalink", () => {
  it("asks Slack for the message's link with the bot token", async () => {
    const fetchImpl = slack({
      ok: true,
      permalink: "https://acme.slack.com/archives/C1/p1700000000000100",
    });

    const link = await new SlackApi("xoxb-bot", fetchImpl).permalink(
      "C1",
      "1700000000.000100",
    );

    expect(link).toBe("https://acme.slack.com/archives/C1/p1700000000000100");
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe(
      "https://slack.com/api/chat.getPermalink?channel=C1&message_ts=1700000000.000100",
    );
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer xoxb-bot",
    );
  });

  it("is null when Slack refuses or answers with something that isn't a web link", async () => {
    const refused = new SlackApi(
      "xoxb-bot",
      slack({ ok: false, error: "message_not_found" }),
    );
    const odd = new SlackApi(
      "xoxb-bot",
      slack({ ok: true, permalink: "slack://channel?id=C1" }),
    );
    const down = new SlackApi("xoxb-bot", slack({}, 500));

    await expect(refused.permalink("C1", "1.2")).resolves.toBeNull();
    await expect(odd.permalink("C1", "1.2")).resolves.toBeNull();
    await expect(down.permalink("C1", "1.2")).resolves.toBeNull();
  });
});
