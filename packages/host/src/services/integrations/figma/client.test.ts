import { afterEach, describe, expect, it, vi } from "vitest";
import { FigmaApi, FigmaAuthError } from "./client";

const box = (width: number, height: number) => ({
  x: 0,
  y: 0,
  width,
  height,
});

const PAGE = {
  id: "96:10717",
  name: "Jason - DEC 4 (Experiment)",
  type: "CANVAS",
  children: [
    {
      id: "96:1",
      name: "TV (1920 x 1080)",
      type: "SECTION",
      children: [
        {
          id: "96:2",
          name: "Home",
          type: "FRAME",
          absoluteBoundingBox: box(1920, 1080),
        },
        {
          id: "96:3",
          name: "Player",
          type: "FRAME",
          absoluteBoundingBox: box(1920, 1080),
        },
      ],
    },
    {
      id: "96:4",
      name: "Web (1280 wide)",
      type: "SECTION",
      children: [
        {
          id: "96:5",
          name: "Landing",
          type: "COMPONENT",
          absoluteBoundingBox: box(1280, 3000),
        },
      ],
    },
    {
      id: "96:6",
      name: "Loose",
      type: "FRAME",
      absoluteBoundingBox: box(390, 844),
    },
    { id: "96:7", name: "Note", type: "TEXT" },
  ],
};

const GROUP = { id: "5:9", name: "Header group", type: "GROUP" };
const TREE = {
  id: "0:0",
  name: "Document",
  type: "DOCUMENT",
  children: [
    {
      id: "0:1",
      name: "Page",
      type: "CANVAS",
      children: [
        {
          id: "5:1",
          name: "Login",
          type: "FRAME",
          children: [GROUP],
        },
      ],
    },
  ],
};

interface Reply {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

function mockFigma(route: (url: string) => Reply) {
  const fetchMock = vi.fn((input: string) => {
    const { status, body, headers } = route(input);

    return Promise.resolve(
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers,
      }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
}

function nodes(id: string, document: unknown): Reply {
  return {
    status: 200,
    body: { nodes: { [id]: document ? { document } : null } },
  };
}

const api = new FigmaApi("token");

describe("figmaApi.target", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists a page's frames grouped by section", async () => {
    const fetchMock = mockFigma(() => nodes("96:10717", PAGE));

    const target = await api.target("K", "96:10717");

    expect(target).toEqual({
      kind: "container",
      id: "96:10717",
      name: "Jason - DEC 4 (Experiment)",
      type: "CANVAS",
      total: 4,
      frames: [
        {
          id: "96:2",
          name: "Home",
          type: "FRAME",
          width: 1920,
          height: 1080,
          section: "TV (1920 x 1080)",
        },
        {
          id: "96:3",
          name: "Player",
          type: "FRAME",
          width: 1920,
          height: 1080,
          section: "TV (1920 x 1080)",
        },
        {
          id: "96:5",
          name: "Landing",
          type: "COMPONENT",
          width: 1280,
          height: 3000,
          section: "Web (1280 wide)",
        },
        {
          id: "96:6",
          name: "Loose",
          type: "FRAME",
          width: 390,
          height: 844,
          section: null,
        },
      ],
    });
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("depth=2");
  });

  it("lists a section's frames under the section", async () => {
    const section = PAGE.children[0];
    mockFigma(() => nodes("96:1", section));

    const target = await api.target("K", "96:1");

    expect(target.kind).toBe("container");
    expect(
      target.kind === "container" && target.frames.map((f) => f.section),
    ).toEqual(["TV (1920 x 1080)", "TV (1920 x 1080)"]);
  });

  it("names a group's type and its nearest frame", async () => {
    mockFigma((url) =>
      url.includes("/nodes?")
        ? nodes("5:9", GROUP)
        : { status: 200, body: { document: TREE } },
    );

    await expect(api.target("K", "5:9")).rejects.toThrow(
      'Node 5:9 ("Header group") is a GROUP, not a frame: Argus reads FRAME, COMPONENT, COMPONENT_SET and INSTANCE nodes, and lists the frames on a page or in a section. Its nearest frame is 5:1 ("Login", FRAME): pass that node id instead.',
    );
  });

  it("says a deleted node isn't in the file", async () => {
    mockFigma(() => nodes("1:2", null));

    await expect(api.target("K", "1:2")).rejects.toThrow(
      /^Node 1:2 isn't in Figma file K: the node was deleted or the link's node-id is wrong/,
    );
  });

  it("tells no access to the file apart from a dead token", async () => {
    mockFigma(() => ({ status: 403, body: { status: 403, err: "Forbidden" } }));
    await expect(api.target("K", "1:2")).rejects.toThrow(
      /^No access to Figma file K \(HTTP 403\)/,
    );

    mockFigma(() => ({
      status: 403,
      body: { status: 403, err: "Invalid token" },
    }));
    await expect(api.target("K", "1:2")).rejects.toBeInstanceOf(FigmaAuthError);
  });

  it("says a missing file is missing", async () => {
    mockFigma(() => ({ status: 404, body: { status: 404, err: "Not found" } }));

    await expect(api.target("K", "1:2")).rejects.toThrow(
      /^Figma has no file K \(HTTP 404\)/,
    );
  });

  it("reports rate limits and server errors with their status", async () => {
    mockFigma(() => ({
      status: 429,
      body: "",
      headers: { "retry-after": "30" },
    }));
    await expect(api.target("K", "1:2")).rejects.toThrow(
      "Figma is rate-limiting requests (HTTP 429). Retry after 30 seconds.",
    );

    mockFigma(() => ({ status: 502, body: "" }));
    await expect(api.target("K", "1:2")).rejects.toThrow(
      /^Figma's API failed \(HTTP 502\)/,
    );
  });

  it("finds the first frame inside a section for a whole-file link", async () => {
    mockFigma(() => ({
      status: 200,
      body: { document: { children: [PAGE] } },
    }));

    await expect(api.target("K", null)).resolves.toMatchObject({
      kind: "frame",
      id: "96:2",
    });
  });
});

describe("figmaApi.frame", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("refuses a page with the frames to pick from", async () => {
    mockFigma(() => nodes("96:10717", PAGE));

    await expect(api.frame("K", "96:10717")).rejects.toThrow(
      'Node 96:10717 ("Jason - DEC 4 (Experiment)") is a page (CANVAS) with 4 frames, not a single frame. Pass one of its frames\' node ids, e.g. 96:2 ("Home")',
    );
  });
});
