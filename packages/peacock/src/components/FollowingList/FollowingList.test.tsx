// @vitest-environment jsdom
import type { SignalFollow } from "@argus/client-core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FollowingList } from "./FollowingList";

const NOW = new Date(2026, 11, 15, 12, 0).getTime();
const DAY = 86_400_000;

function follow(patch: Partial<SignalFollow> & Pick<SignalFollow, "id">) {
  const base: SignalFollow = {
    id: patch.id,
    kind: "pull_request",
    url: "https://github.com/o/r/pull/12",
    title: "New checkout flow",
    reason: "feedback",
    feature_terms: [],
    parent_id: null,
    via: null,
    added_at: NOW - DAY,
    ends_at: NOW + 14 * DAY,
    ended_at: null,
    unreachable: null,
    ref: {},
  };

  return { ...base, ...patch };
}

const noop = () => {};
const actions = { onOpen: noop, onExtend: noop, onRemove: noop };

const MENU = [
  "Open",
  "Catch up",
  "Extend",
  "Stop following",
  "1 week",
  "2 weeks",
  "1 month",
  "No end",
];

/** The open menus' rows, in order; ContextMenu rows are plain buttons. */
function menuLabels(): string[] {
  return screen
    .queryAllByRole("button")
    .map((item) => item.textContent ?? "")
    .filter((label) => MENU.includes(label));
}

describe("followingList", () => {
  it("leads an item ending tomorrow's menu with Extend", async () => {
    render(
      <FollowingList
        actions={actions}
        follows={[follow({ id: "a", ends_at: NOW + DAY })]}
        now={NOW}
        onAdd={() => Promise.resolve()}
      />,
    );
    expect(screen.getByText(/ends tomorrow/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /actions/ }));
    await waitFor(() => expect(menuLabels().length).toBeGreaterThan(0));
    expect(menuLabels()).toEqual(["Extend", "Open", "Stop following"]);
  });

  it("offers 1 week, 2 weeks, 1 month and No end under Extend", async () => {
    const onExtend = vi.fn();
    render(
      <FollowingList
        actions={{ ...actions, onExtend }}
        follows={[follow({ id: "a", ends_at: null })]}
        now={NOW}
        onAdd={() => Promise.resolve()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /actions/ }));
    fireEvent.click(await screen.findByText("Extend"));
    await screen.findByText("No end");
    expect(menuLabels()).toEqual(
      expect.arrayContaining(["1 week", "2 weeks", "1 month", "No end"]),
    );
    fireEvent.click(screen.getByText("No end"));
    expect(onExtend).toHaveBeenCalledWith("a", null);
  });

  it("shows the list only, without Add or a menu, when it may only look", () => {
    render(
      <FollowingList
        actions={actions}
        follows={[follow({ id: "a" })]}
        now={NOW}
      />,
    );
    expect(screen.getByText("New checkout flow")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("dims ended items into their own group and warns about unreachable ones", () => {
    render(
      <FollowingList
        follows={[
          follow({ id: "a", ended_at: NOW - DAY }),
          follow({
            id: "b",
            kind: "slack_channel",
            title: "#checkout-feedback",
            unreachable:
              "Argus isn't in #checkout-feedback. Invite @Argus to it.",
          }),
        ]}
        now={NOW}
      />,
    );
    expect(screen.getByText("Ended")).toBeTruthy();
    expect(
      screen.getByText(
        "Argus isn't in #checkout-feedback. Invite @Argus to it.",
      ),
    ).toBeTruthy();
  });

  it("adds a pasted link and shows why one is refused", async () => {
    const onAdd = vi
      .fn<(url: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error("Not a link Argus can follow."));
    render(
      <FollowingList
        actions={actions}
        follows={[]}
        handle="feedback"
        now={NOW}
        onAdd={onAdd}
      />,
    );
    expect(
      screen.getByText(
        "Send @feedback a Slack thread, a channel or a pull request to follow.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByLabelText("Link to follow"), {
      target: { value: "https://example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Follow" }));
    expect(onAdd).toHaveBeenCalledWith("https://example.com");
    await expect(
      screen.findByText("Not a link Argus can follow."),
    ).resolves.toBeTruthy();
  });

  it("offers Catch up on active rows and starts the run", async () => {
    const onCatchUp = vi.fn();
    render(
      <FollowingList
        actions={{ ...actions, onCatchUp }}
        follows={[
          follow({ id: "a" }),
          follow({ id: "b", title: "Old flow", ended_at: NOW - DAY }),
        ]}
        now={NOW}
        onAdd={() => Promise.resolve()}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "New checkout flow actions" }),
    );
    await waitFor(() => expect(menuLabels().length).toBeGreaterThan(0));
    expect(menuLabels()).toEqual([
      "Open",
      "Extend",
      "Catch up",
      "Stop following",
    ]);
    fireEvent.click(screen.getByText("Catch up"));
    expect(onCatchUp).toHaveBeenCalledWith("a");
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Old flow actions" }));
    await waitFor(() => expect(menuLabels()).toContain("Stop following"));
    expect(menuLabels()).not.toContain("Catch up");
  });
});
