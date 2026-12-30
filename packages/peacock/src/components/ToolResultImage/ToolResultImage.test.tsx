// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToolResultImage } from "./ToolResultImage";

describe("a chat image fetched on demand", () => {
  afterEach(cleanup);

  it("shows a spinner in a frame at the image's aspect ratio while it loads", () => {
    render(<ToolResultImage height={900} status="loading" width={1440} />);
    const spinner = screen.getByLabelText("Loading image");
    const frame = spinner.parentElement as HTMLElement;
    expect(frame.style.aspectRatio).toBe("1440 / 900");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("asks for the image at once where nothing can tell it's in view", () => {
    const onVisible = vi.fn();
    render(<ToolResultImage onVisible={onVisible} />);
    expect(onVisible).toHaveBeenCalledTimes(1);
  });

  it("says it couldn't load and retries on Retry", () => {
    const onRetry = vi.fn();
    render(<ToolResultImage status="failed" onRetry={onRetry} />);
    expect(screen.getByText("Couldn't load image")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows the image once it has a src", () => {
    render(<ToolResultImage alt="shot" src="data:image/png;base64,AA==" />);
    expect(screen.getByAltText("shot")).toBeTruthy();
  });
});
