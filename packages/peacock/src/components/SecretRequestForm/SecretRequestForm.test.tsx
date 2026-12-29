// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SecretRequestForm } from "./SecretRequestForm";

function setup() {
  const onSubmit = vi.fn();
  const onDecline = vi.fn();
  render(
    <SecretRequestForm
      label="Token"
      destination="Saved to a private file."
      onSubmit={onSubmit}
      onDecline={onDecline}
    />,
  );

  return { onSubmit, onDecline };
}

describe("secret request form", () => {
  it("declines with nothing when there is no feedback", () => {
    const { onDecline } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(onDecline).toHaveBeenCalledWith();
  });

  it("sends only the feedback and clears a secret typed alongside it", () => {
    const { onSubmit, onDecline } = setup();
    const secret = screen.getByLabelText("Token");
    fireEvent.change(secret, { target: { value: "hunter2" } });
    fireEvent.change(screen.getByLabelText("Feedback to the agent"), {
      target: { value: "  Wrong code  " },
    });
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(onDecline).toHaveBeenCalledWith("Wrong code");
    expect(onSubmit).not.toHaveBeenCalled();
    expect((secret as HTMLInputElement).value).toBe("");
  });
});
