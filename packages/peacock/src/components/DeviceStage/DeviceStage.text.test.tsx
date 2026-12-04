// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { DeviceStage } from "./DeviceStage";

function stage(onText: (text: string) => void, blocked = false) {
  const canvasRef = createRef<HTMLCanvasElement>();
  const view = render(
    <DeviceStage
      blocked={blocked}
      canvasRef={canvasRef}
      videoHeight={10}
      videoWidth={10}
      onText={onText}
      onTouch={() => undefined}
    />,
  );

  return view.getByLabelText("Type on the device") as HTMLTextAreaElement;
}

describe("device stage text", () => {
  it("hands over committed text and clears the field", () => {
    const onText = vi.fn();
    const field = stage(onText);
    field.value = "日本";
    fireEvent.input(field);
    expect(onText).toHaveBeenCalledWith("日本");
    expect(field.value).toBe("");
  });

  it("waits for a composition to end", () => {
    const onText = vi.fn();
    const field = stage(onText);
    field.value = "に";
    fireEvent.input(field, { isComposing: true });
    expect(onText).not.toHaveBeenCalled();
    field.value = "日";
    fireEvent.compositionEnd(field);
    expect(onText).toHaveBeenCalledWith("日");
  });

  it("drops text while someone else drives", () => {
    const onText = vi.fn();
    const field = stage(onText, true);
    field.value = "a";
    fireEvent.input(field);
    expect(onText).not.toHaveBeenCalled();
  });
});
