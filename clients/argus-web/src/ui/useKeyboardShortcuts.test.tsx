// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";

function Keys({ onAssistant }: { onAssistant?: () => void }) {
  useKeyboardShortcuts({ back: vi.fn(), onShowShortcuts: vi.fn(), onAssistant });

  return <input aria-label="field" />;
}

describe("keyboard shortcuts", () => {
  it("opens the assistant on Alt+A", () => {
    const onAssistant = vi.fn();
    render(<Keys onAssistant={onAssistant} />);

    fireEvent.keyDown(window, { key: "a", code: "KeyA", altKey: true });

    expect(onAssistant).toHaveBeenCalledTimes(1);
  });

  it("leaves a Mac's Alt+A in a field to type å", () => {
    const onAssistant = vi.fn();
    const { getByLabelText } = render(<Keys onAssistant={onAssistant} />);

    fireEvent.keyDown(getByLabelText("field"), {
      key: "å",
      code: "KeyA",
      altKey: true,
    });

    expect(onAssistant).not.toHaveBeenCalled();
  });

  it("does nothing on a device that may only watch", () => {
    render(<Keys />);

    expect(() =>
      fireEvent.keyDown(window, { key: "a", code: "KeyA", altKey: true }),
    ).not.toThrow();
  });
});
