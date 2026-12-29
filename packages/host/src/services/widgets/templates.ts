/**
 * The Widgets screen's templates. Each one's preview is its own layout run
 * on fixture data, so what the user picks is what the renderer draws; the
 * Assistant starts from its layout and suggested source.
 */

import type {
  WidgetAccent,
  WidgetNode,
  WidgetSize,
  WidgetSource,
  WidgetTemplate,
} from "@argus/remote-protocol";
import { renderWidget } from "./render";

export interface TemplateSpec {
  id: string;
  title: string;
  description: string;
  prompt: string;
  source_label: string;
  accent: WidgetAccent;
  sizes: WidgetSize[];
  layout: WidgetNode;
  /** What the Assistant starts from; a command's `repo_root` is filled in then. */
  source: WidgetSource;
  fixture: (now: number) => Record<string, unknown>;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ALL: WidgetSize[] = ["small", "medium", "large"];
const WIDE: WidgetSize[] = ["medium", "large"];
/** Medium has room for a header line and a list, not a big number too. */
const MEDIUM: WidgetSize[] = ["medium"];
const NARROW_TALL: WidgetSize[] = ["small", "large"];

const caption = (text: string): WidgetNode => ({
  type: "text",
  style: "caption",
  text,
});

export const TEMPLATE_SPECS: TemplateSpec[] = [
  {
    id: "prs-to-review",
    title: "PRs to review",
    description: "Count and newest PRs waiting on your review",
    prompt:
      "A small widget listing my open PRs on argus that wait for my review, newest first",
    source_label: "GitHub",
    accent: "blue",
    sizes: ALL,
    source: {
      kind: "command",
      command:
        'gh pr list --search "review-requested:@me" --json number,title,author,updatedAt,url',
      repo_root: "",
      approved: false,
    },
    layout: {
      type: "stack",
      children: [
        { ...caption("{{ repo }}"), sizes: NARROW_TALL },
        {
          ...caption("{{ repo }} · {{ prs | count }} PRs to review"),
          sizes: MEDIUM,
        },
        {
          type: "metric",
          sizes: NARROW_TALL,
          value: "{{ prs | count }}",
          label: "PRs to review",
        },
        {
          type: "list",
          sizes: WIDE,
          items: "{{ prs }}",
          row: {
            title: "{{ item.title }}",
            caption:
              "#{{ item.number }} · {{ item.author }} · {{ item.updatedAt | ago }}",
            link: "{{ item.url }}",
          },
          empty: "Nothing waiting on you",
        },
      ],
    },
    fixture: (now) => ({
      repo: "argus",
      prs: [
        ["Custom widgets on the Home Screen", 812, "maya", 2],
        ["Faster worktree setup", 809, "sam", 5],
        ["Fix sign-in timeout on Android", 806, "lee", 20],
        ["Peacock: ring progress", 801, "ana", 30],
      ].map(([title, number, author, hours]) => ({
        title,
        number,
        author,
        updatedAt: new Date(now - Number(hours) * HOUR).toISOString(),
        url: `https://github.com/houwert/argus/pull/${number}`,
      })),
    }),
  },
  {
    id: "my-open-prs",
    title: "My open PRs",
    description: "Your PRs with their checks and review state",
    prompt:
      "A medium widget with my open PRs on argus, each with its checks and review state",
    source_label: "GitHub",
    accent: "indigo",
    sizes: WIDE,
    source: {
      kind: "command",
      command:
        "gh pr list --author @me --json number,title,reviewDecision,statusCheckRollup,url",
      repo_root: "",
      approved: false,
    },
    layout: {
      type: "stack",
      children: [
        caption("My PRs · {{ prs | count }} open"),
        {
          type: "list",
          items: "{{ prs }}",
          row: {
            title: "{{ item.title }}",
            caption: "#{{ item.number }} · {{ item.review }}",
            badge: "{{ item.checks }}",
            tone: "{{ item.checks }}",
            link: "{{ item.url }}",
          },
          empty: "No open PRs",
        },
      ],
    },
    fixture: () => ({
      prs: [
        [
          "Custom widgets on the Home Screen",
          812,
          "Review required",
          "pending",
        ],
        ["Widget intro sheet", 810, "Approved", "passing"],
        ["Refresh scheduler", 807, "Changes requested", "failing"],
      ].map(([title, number, review, checks]) => ({
        title,
        number,
        review,
        checks,
        url: `https://github.com/houwert/argus/pull/${number}`,
      })),
    }),
  },
  {
    id: "ci-main",
    title: "CI on main",
    description: "The last run of each workflow on main",
    prompt: "A small widget with the CI status on main for argus, per workflow",
    source_label: "GitHub",
    accent: "green",
    sizes: ALL,
    source: {
      kind: "command",
      command:
        "gh run list --branch main --limit 20 --json workflowName,conclusion,status,url,updatedAt",
      repo_root: "",
      approved: false,
    },
    layout: {
      type: "stack",
      children: [
        caption("CI {{ branch }}"),
        { type: "badge", text: "{{ status }}", tone: "{{ status }}" },
        {
          type: "list",
          items: "{{ runs }}",
          row: {
            title: "{{ item.workflow }}",
            caption: "{{ item.updatedAt | ago }}",
            badge: "{{ item.conclusion }}",
            tone: "{{ item.conclusion }}",
            link: "{{ item.url }}",
          },
        },
      ],
    },
    fixture: (now) => ({
      branch: "main",
      status: "passing",
      runs: [
        ["CI", "success", 1],
        ["Release", "success", 6],
        ["Lint", "success", 1],
        ["Nightly", "failure", 14],
      ].map(([workflow, conclusion, hours]) => ({
        workflow,
        conclusion,
        updatedAt: new Date(now - Number(hours) * HOUR).toISOString(),
        url: "https://github.com/houwert/argus/actions",
      })),
    }),
  },
  {
    id: "release-countdown",
    title: "Release countdown",
    description: "Days to the next release, with its version",
    prompt: "A small countdown to our next release, v0.94 on Friday",
    source_label: "Static",
    accent: "orange",
    sizes: ["small", "medium"],
    source: { kind: "none", data: null },
    layout: {
      type: "stack",
      children: [
        caption("Release"),
        { type: "text", style: "title", text: "{{ version }}" },
        { type: "countdown", to: "{{ date }}", label: "ships in" },
      ],
    },
    fixture: (now) => ({
      version: "v0.94",
      date: new Date(now + 3 * DAY).toISOString(),
    }),
  },
  {
    id: "cycle-progress",
    title: "Cycle progress",
    description: "Linear cycle: done, left and issues at risk",
    prompt:
      "A medium widget with my team's current Linear cycle: done and left, and the issues at risk",
    source_label: "Linear",
    accent: "purple",
    sizes: ALL,
    source: {
      kind: "mcp",
      server: "linear",
      tool: "list_cycles",
      arguments: {},
      repo_root: null,
    },
    layout: {
      type: "stack",
      children: [
        { ...caption("Cycle {{ cycle }}"), sizes: NARROW_TALL },
        { ...caption("Cycle {{ cycle }} · {{ left }} left"), sizes: MEDIUM },
        {
          type: "metric",
          sizes: NARROW_TALL,
          value: "{{ left }}",
          label: "left",
        },
        { type: "progress", value: "{{ done }}", total: "{{ total }}" },
        {
          type: "list",
          sizes: WIDE,
          label: "{{ at_risk | count }} at risk",
          items: "{{ at_risk }}",
          row: {
            title: "{{ item.title }}",
            caption: "{{ item.identifier }}",
            badge: "{{ item.state }}",
            tone: "warn",
          },
        },
      ],
    },
    fixture: () => ({
      cycle: 31,
      done: 14,
      total: 23,
      left: 9,
      at_risk: [
        {
          identifier: "ARG-412",
          title: "Fix sign-in timeout",
          state: "Blocked",
        },
        {
          identifier: "ARG-418",
          title: "Widget refresh on push",
          state: "At risk",
        },
      ],
    }),
  },
  {
    id: "crash-free",
    title: "Crash-free sessions",
    description: "Crash-free rate with a 7-day trend",
    prompt:
      "A small widget with our app's crash-free sessions rate from PostHog and a 7-day sparkline",
    source_label: "PostHog",
    accent: "teal",
    sizes: ["small", "medium"],
    source: {
      kind: "mcp",
      server: "posthog",
      tool: "query-run",
      arguments: {},
      repo_root: null,
    },
    layout: {
      type: "stack",
      children: [
        caption("Crash-free"),
        {
          type: "metric",
          value: "{{ rate | percent }}",
          delta: "{{ change }}",
          tone: "ok",
        },
        { type: "sparkline", items: "{{ days }}" },
      ],
    },
    fixture: () => ({
      rate: 0.996,
      change: "+0.2%",
      days: [0.991, 0.993, 0.99, 0.995, 0.994, 0.997, 0.996],
    }),
  },
  {
    id: "agent-spend",
    title: "Agent spend",
    description: "This week's usage across your accounts",
    prompt: "A small widget with this week's agent spend and a daily sparkline",
    source_label: "Argus",
    accent: "pink",
    sizes: ALL,
    source: { kind: "argus", dataset: "usage" },
    layout: {
      type: "stack",
      children: [
        caption("Agent spend"),
        {
          type: "metric",
          value: "{{ spend_week | money }}",
          label: "this week",
        },
        { type: "sparkline", items: "{{ days }}", field: "cost" },
        {
          type: "list",
          sizes: ["large"],
          items: "{{ runners }}",
          row: { title: "{{ item.name }}", badge: "{{ item.cost | money }}" },
        },
      ],
    },
    fixture: (now) => ({
      spend_week: 42.3,
      days: [4.1, 7.8, 5.2, 9.6, 6.4, 3.9, 5.3].map((cost, i) => ({
        at: now - (6 - i) * DAY,
        cost,
      })),
      runners: [
        { name: "Claude Code", cost: 36.8 },
        { name: "Codex", cost: 5.5 },
      ],
    }),
  },
  {
    id: "agents-at-work",
    title: "Agents at work",
    description: "Running and waiting agents per project",
    prompt: "A widget with my running and waiting agents per project",
    source_label: "Argus",
    accent: "graphite",
    sizes: ALL,
    source: { kind: "argus", dataset: "agents" },
    layout: {
      type: "stack",
      children: [
        { ...caption("Agents"), sizes: NARROW_TALL },
        {
          ...caption("Agents · {{ running }} running · {{ waiting }} waiting"),
          sizes: MEDIUM,
        },
        {
          type: "stack",
          sizes: NARROW_TALL,
          axis: "horizontal",
          spacing: 12,
          children: [
            { type: "metric", value: "{{ running }}", label: "running" },
            {
              type: "metric",
              value: "{{ waiting }}",
              label: "waiting",
              tone: "warn",
            },
          ],
        },
        {
          type: "list",
          sizes: WIDE,
          items: "{{ projects }}",
          row: {
            title: "{{ item.name }}",
            caption: "{{ item.running }} running",
            badge: "{{ item.waiting }} waiting",
            tone: "warn",
          },
          empty: "No agents at work",
        },
      ],
    },
    fixture: () => ({
      running: 5,
      waiting: 2,
      projects: [
        { name: "argus", running: 3, waiting: 1 },
        { name: "peacock", running: 1, waiting: 1 },
        { name: "houwert.dev", running: 1, waiting: 0 },
      ],
    }),
  },
  {
    id: "on-call",
    title: "On-call",
    description: "Who is on call, and until when",
    prompt:
      "A small widget showing who is on call for our team and until when, from our on-call script",
    source_label: "Script",
    accent: "red",
    sizes: ["small", "medium"],
    source: {
      kind: "command",
      command: "./scripts/on-call.sh --json",
      repo_root: "",
      approved: false,
    },
    layout: {
      type: "stack",
      children: [
        caption("On call"),
        { type: "text", style: "title", text: "{{ name }}", max_lines: 1 },
        caption("until {{ until | date }}"),
        {
          type: "text",
          style: "body",
          sizes: ["medium"],
          text: "Next: {{ next }}",
        },
      ],
    },
    fixture: (now) => ({
      name: "Maya Chen",
      until: new Date(now + 2 * DAY).toISOString(),
      next: "Sam Okafor",
    }),
  },
];

export function templateSpec(id: string): TemplateSpec | null {
  return TEMPLATE_SPECS.find((t) => t.id === id) ?? null;
}

export function listTemplates(now = Date.now()): WidgetTemplate[] {
  return TEMPLATE_SPECS.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    prompt: t.prompt,
    source_label: t.source_label,
    accent: t.accent,
    sizes: t.sizes,
    view: renderWidget(t.layout, t.fixture(now), now),
  }));
}
