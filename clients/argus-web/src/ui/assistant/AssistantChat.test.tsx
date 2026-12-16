// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ASSISTANT_EXAMPLES, AssistantGreeting } from "./AssistantChat";

describe("the assistant's chat", () => {
  it("greets an empty chat with the Mac's title and example asks", () => {
    render(<AssistantGreeting />);

    expect(screen.getByText("Argus Assistant")).toBeTruthy();
    for (const example of ASSISTANT_EXAMPLES) {
      expect(screen.getByText(example)).toBeTruthy();
    }
  });
});
