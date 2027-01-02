// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const states: Record<string, unknown> = {};
const load = vi.fn();
vi.mock("../../stores/chatImages", () => ({
  useLocalImages: (_scope: unknown, paths: string[]) =>
    paths.map((path) => ({ path, state: states[path], load, retry: vi.fn() })),
}));
vi.mock("../Mermaid", () => ({ Mermaid: () => null }));

const { useAgentMessageMarkdown } = await import("./agentMessageImages");

function Message({ text }: { text: string }) {
  const { renderMarkdown, viewer } = useAgentMessageMarkdown(
    { agentId: "a1" },
    [text],
  );

  return (
    <>
      {renderMarkdown(text)}
      {viewer}
    </>
  );
}

afterEach(() => {
  cleanup();
  load.mockClear();
  for (const k of Object.keys(states)) {
    delete states[k];
  }
});

describe("images in an agent's message", () => {
  it("draws a line of nothing but images in its place", () => {
    states["/w/a.png"] = { status: "loaded", url: "blob:a" };
    render(<Message text={"Here it is:\n![Home screen](/w/a.png)\nLooks right."} />);
    const img = screen.getByAltText("Home screen") as HTMLImageElement;
    expect(img.src).toBe("blob:a");
    expect(screen.getByText("Here it is:")).toBeTruthy();
    expect(screen.getByText("Looks right.")).toBeTruthy();
  });

  it("shows loading and not available, the latter without Retry", () => {
    states["/w/b.png"] = { status: "failed", reason: "host" };
    render(<Message text={"![a](/w/a.png) ![b](/w/b.png)"} />);
    expect(screen.getByLabelText("Loading image")).toBeTruthy();
    expect(screen.getByText("Image not available")).toBeTruthy();
    expect(screen.queryByText("Retry")).toBeNull();
  });

  it("shows a failed fetch with Retry", () => {
    states["/w/a.png"] = { status: "failed", reason: "timeout" };
    render(<Message text={"![a](/w/a.png)"} />);
    expect(screen.getByText("Retry")).toBeTruthy();
  });

  it("keeps an image in the middle of a sentence as text", () => {
    render(<Message text={"See ![shot](/w/a.png) here"} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("See shot here")).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
  });

  it("keeps a web image a link and never loads it", () => {
    const { container } = render(
      <Message text={"![badge](https://example.com/b.png)"} />,
    );
    expect(container.querySelector("img")).toBeNull();
    const link = screen.getByRole("link", { name: "badge" });
    expect(link.getAttribute("href")).toBe("https://example.com/b.png");
  });

  it("opens the viewer at the clicked image, paging across the message's images", () => {
    states["/w/a.png"] = { status: "loaded", url: "blob:a" };
    states["/w/b.png"] = { status: "loaded", url: "blob:b" };
    render(<Message text={"![first](/w/a.png)\n\n![second](/w/b.png)"} />);
    fireEvent.click(screen.getByAltText("second"));
    expect(screen.getByText("second (2 of 2)")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Previous image"));
    expect(screen.getByText("first (1 of 2)")).toBeTruthy();
  });
});
