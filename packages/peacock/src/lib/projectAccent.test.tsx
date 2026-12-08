// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProjectBadge } from "../components/ProjectBadge/ProjectBadge";
import {
  projectAccent,
  projectColorKey,
  resolveProjectColor,
  setProjectColorOverrides,
} from "./projectAccent";

describe("projectAccent", () => {
  afterEach(() => setProjectColorOverrides([]));

  it("hashes a path into the same entries as the Mac and Android apps", () => {
    expect(projectColorKey("/Users/douwe/Work/Houwert/Projects/Argus")).toBe(
      "red",
    );
    expect(projectColorKey("/Users/me/Work/Acme/mobile-app")).toBe("violet");
    expect(projectColorKey("/tmp/é")).toBe("amber");
    expect(projectColorKey("")).toBe("blue");
  });

  it("resolves to a theme token, never a hex", () => {
    expect(projectAccent("/Users/me/Work/Acme/mobile-app")).toBe(
      "var(--project-accent-violet)",
    );
  });

  it("prefers a picked colour over the hash", () => {
    setProjectColorOverrides([["/r/app", "green"]]);

    expect(resolveProjectColor("/r/app")).toBe("green");
    expect(resolveProjectColor("/r/other")).toBe(projectColorKey("/r/other"));
  });

  it("re-renders a badge when its colour is picked", () => {
    render(<ProjectBadge name="app" projectKey="/r/app" />);
    const badge = screen.getByText("AP");
    expect(badge.style.getPropertyValue("--project-tint")).toBe(
      `var(--project-accent-${projectColorKey("/r/app")})`,
    );

    act(() => setProjectColorOverrides([["/r/app", "cyan"]]));

    expect(badge.style.getPropertyValue("--project-tint")).toBe(
      "var(--project-accent-cyan)",
    );
  });
});
