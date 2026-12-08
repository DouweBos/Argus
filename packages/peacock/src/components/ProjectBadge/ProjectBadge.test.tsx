// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProjectBadge } from "./ProjectBadge";
import { SAMPLE_PROJECT_ICON } from "./sampleIcon";

const OTHER_ICON = "data:image/png;base64,iVBORw0KGgo=";

describe("the project badge", () => {
  it("draws the initials without an icon", () => {
    const { container } = render(
      <ProjectBadge name="media server" projectKey="/src/pms" />,
    );

    expect(container.textContent).toBe("MS");
    expect(container.querySelector("img")).toBeNull();
  });

  it("draws the project's icon in place of its initials", () => {
    const { container } = render(
      <ProjectBadge iconSrc={SAMPLE_PROJECT_ICON} name="argus-web" />,
    );
    const img = container.querySelector("img");

    expect(img?.getAttribute("src")).toBe(SAMPLE_PROJECT_ICON);
    expect(img?.getAttribute("alt")).toBe("");
    expect(container.textContent).toBe("");
  });

  it("falls back to the initials when the icon fails, and tries a new one", () => {
    const { container, rerender } = render(
      <ProjectBadge iconSrc={SAMPLE_PROJECT_ICON} name="argus-web" />,
    );
    fireEvent.error(container.querySelector("img")!);

    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("AW");

    rerender(<ProjectBadge iconSrc={OTHER_ICON} name="argus-web" />);

    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      OTHER_ICON,
    );
  });
});
