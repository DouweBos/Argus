import type { WidgetView } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import { renderWidget, toneOf } from "./render";
import { listTemplates, TEMPLATE_SPECS } from "./templates";

const NOW = Date.parse("2026-12-19T12:00:00Z");

function texts(view: WidgetView): string[] {
  return [
    view.text,
    view.value,
    view.label,
    ...(view.rows ?? []).map((r) => r.title),
    ...(view.children ?? []).flatMap(texts),
  ].filter((t): t is string => Boolean(t));
}

describe("render", () => {
  it("reads status words as tones", () => {
    expect(toneOf("SUCCESS")).toBe("ok");
    expect(toneOf("failure")).toBe("fail");
    expect(toneOf("in progress")).toBe("warn");
    expect(toneOf("whatever")).toBe("neutral");
    expect(toneOf("")).toBeNull();
  });

  it("fills a list's rows from each item", () => {
    const view = renderWidget(
      {
        type: "list",
        items: "{{ runs }}",
        row: {
          title: "{{ item.name }}",
          badge: "{{ item.c }}",
          tone: "{{ item.c }}",
        },
      },
      {
        runs: [
          { name: "CI", c: "success" },
          { name: "Lint", c: "failure" },
        ],
      },
      NOW,
    );

    expect(view.rows).toEqual([
      { title: "CI", caption: null, badge: "success", tone: "ok", link: null },
      {
        title: "Lint",
        caption: null,
        badge: "failure",
        tone: "fail",
        link: null,
      },
    ]);
  });

  it("turns progress and countdowns into numbers", () => {
    const progress = renderWidget(
      { type: "progress", value: "{{ done }}", total: "{{ total }}" },
      { done: 14, total: 28 },
    );
    const countdown = renderWidget(
      { type: "countdown", to: "{{ at }}" },
      { at: "2026-12-22T12:00:00Z" },
    );

    expect(progress.fraction).toBe(0.5);
    expect(countdown.date).toBe(Date.parse("2026-12-22T12:00:00Z"));
  });

  it("renders every template on its fixture", () => {
    const templates = listTemplates(NOW);

    expect(templates.map((t) => t.id)).toEqual(TEMPLATE_SPECS.map((t) => t.id));
    const byId = Object.fromEntries(
      templates.map((t) => [t.id, texts(t.view)]),
    );
    expect(byId["prs-to-review"]).toEqual(
      expect.arrayContaining(["argus", "4", "PRs to review"]),
    );
    expect(byId["cycle-progress"]).toEqual(
      expect.arrayContaining(["Cycle 31", "9"]),
    );
    expect(byId["crash-free"]).toEqual(expect.arrayContaining(["99.6%"]));
    expect(byId["agent-spend"]).toEqual(expect.arrayContaining(["$42"]));
  });
});
