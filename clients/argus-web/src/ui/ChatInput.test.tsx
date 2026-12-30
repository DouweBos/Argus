// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { Transport } from "@argus/remote-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgentsStore } from "../stores/agents";
import {
  receiveComposerDraft,
  resetComposerDrafts,
} from "../stores/composerDrafts";
import { useConnectionStore } from "../stores/connection";
import { useTranscriptsStore } from "../stores/transcripts";
import { ChatInput } from "./ChatInput";

vi.mock("../lib/videoFrame", () => ({
  readVideoFrame: vi.fn(async () => ({ posterUrl: "blob:poster", duration: 83 })),
}));

afterEach(() => {
  cleanup();
  resetComposerDrafts();
  localStorage.clear();
  useConnectionStore.setState({ identity: null, transport: null });
});

beforeEach(() => {
  useAgentsStore.setState({
    loadCapabilities: async () => {},
    loadAgentStatus: async () => {},
    statusByAgent: { a1: { status: "idle", model: "opus" } as never },
  });
});

describe("ChatInput", () => {
  it("offers the model and permission pickers by default", () => {
    render(<ChatInput agentId="a1" />);
    expect(screen.getByTitle("Switch model")).toBeTruthy();
    expect(screen.getByTitle("Link other projects")).toBeTruthy();
  });

  it("keeps only text, images and send when simple", () => {
    render(<ChatInput agentId="a1" simple placeholder="Describe a change" />);
    expect(screen.queryByTitle("Switch model")).toBeNull();
    expect(screen.queryByTitle("Link other projects")).toBeNull();
    expect(screen.getByPlaceholderText("Describe a change")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Attach files" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send message" })).toBeTruthy();
  });

  describe("a stopped agent", () => {
    function stopped(extra: object) {
      useConnectionStore.setState({ capabilities: ["monitor", "control"] });
      useAgentsStore.setState({
        statusByAgent: {
          a1: { status: "error", stop_reason: "crashed", ...extra } as never,
        },
      });
    }

    it("resumes before sending, and keeps the text when it can't", async () => {
      stopped({ runner_session_id: "r1" });
      const resumeAgent = vi
        .fn()
        .mockRejectedValueOnce("The disk is still full.")
        .mockResolvedValueOnce(undefined);
      const sendMessage = vi.fn(async () => {});
      useAgentsStore.setState({ resumeAgent });
      useTranscriptsStore.setState({ sendMessage });
      render(<ChatInput agentId="a1" />);
      expect(screen.getByText("The agent crashed")).toBeTruthy();
      const input = screen.getByPlaceholderText(
        "Message to resume the agent",
      ) as HTMLTextAreaElement;
      input.value = "keep going";
      fireEvent.input(input);

      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
      await screen.findByText("The disk is still full.");
      expect(resumeAgent).toHaveBeenCalledWith("a1", "send");
      expect(sendMessage).not.toHaveBeenCalled();
      expect(input.value).toBe("keep going");

      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
      await waitFor(() => expect(sendMessage).toHaveBeenCalled());
      expect(input.value).toBe("");
    });

    it("offers a new agent when it can't resume", () => {
      stopped({});
      render(<ChatInput agentId="a1" />);
      expect(
        (screen.getByPlaceholderText("Agent is not running") as HTMLTextAreaElement)
          .disabled,
      ).toBe(true);
      expect(screen.getByRole("button", { name: "Start New Agent" })).toBeTruthy();
    });
  });
});

describe("the shared draft", () => {
  /** A paired host holding `text` as the agent's draft; records what it's asked. */
  function pairedHost(text: string) {
    const methods: string[] = [];
    const draft = (t: string, rev: number) => ({
      draft: {
        agent_id: "a1",
        text: t,
        text_rev: rev,
        updated_at: 1,
        images: [],
        picked_elements: [],
      },
    });
    const transport = {
      request: vi.fn(async (method: string, params: { text?: string }) => {
        if (!method.startsWith("agents.draft_")) {
          throw new Error(`unknown method ${method}`);
        }
        methods.push(method);

        return method === "agents.draft_set_text"
          ? draft(params.text ?? "", 2)
          : draft(text, 1);
      }),
      disconnect: vi.fn(),
    };
    useConnectionStore.setState({
      transport: transport as unknown as Transport,
      connection: "ready",
      identity: { deviceId: "d" } as never,
      capabilities: ["monitor", "control"],
    });

    return methods;
  }

  const remoteText = (text: string, rev: number) =>
    act(() =>
      receiveComposerDraft({
        agent_id: "a1",
        kind: "text",
        origin: "mac-1",
        updated_at: 2,
        text,
        text_rev: rev,
      }),
    );

  it("opens on the draft another device saved", async () => {
    pairedHost("written on the mac");
    render(<ChatInput agentId="a1" />);
    const input = screen.getByLabelText("Message the agent") as HTMLTextAreaElement;
    await waitFor(() => expect(input.value).toBe("written on the mac"));
  });

  it("applies another device's text in place, keeping the caret", async () => {
    pairedHost("hello world");
    render(<ChatInput agentId="a1" />);
    const input = screen.getByLabelText("Message the agent") as HTMLTextAreaElement;
    await waitFor(() => expect(input.value).toBe("hello world"));
    input.focus();
    input.setSelectionRange(5, 5);
    remoteText("hello there, world", 5);
    expect(input.value).toBe("hello there, world");
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([5, 5]);
    remoteText("hey", 6);
    expect([input.selectionStart, input.selectionEnd]).toEqual([3, 3]);
  });

  it("never focuses the composer for another device's text", async () => {
    pairedHost("");
    render(<ChatInput agentId="a1" />);
    const input = screen.getByLabelText("Message the agent") as HTMLTextAreaElement;
    const send = screen.getByRole("button", { name: "Send message" });
    await waitFor(() => expect(document.activeElement).toBe(input));
    send.focus();
    remoteText("from the phone", 3);
    expect(input.value).toBe("from the phone");
    expect(document.activeElement).toBe(send);
  });

  it("clears on send and leaves clearing the shared copy to the host", async () => {
    const methods = pairedHost("");
    const sendMessage = vi.fn(async () => {});
    useTranscriptsStore.setState({ sendMessage });
    render(<ChatInput agentId="a1" />);
    const input = screen.getByLabelText("Message the agent") as HTMLTextAreaElement;
    await waitFor(() => expect(methods).toEqual(["agents.draft_get"]));
    input.value = "ship it";
    fireEvent.input(input);
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(sendMessage).toHaveBeenCalled());
    expect(input.value).toBe("");
    await new Promise((r) => setTimeout(r, 400));
    expect(methods).toEqual(["agents.draft_get"]);
  });
});

describe("file attachments", () => {
  /** A paired host that saves uploads once `finish` is called; records what it's asked. */
  function uploadingHost({ fail = false } = {}) {
    const methods: string[] = [];
    let finish: () => void = () => {};
    const uploaded = new Promise<void>((r) => {
      finish = r;
    });
    const transport = {
      request: vi.fn(async (method: string, params: { name?: string }) => {
        methods.push(method);
        if (method === "sessions.upload_attachment") {
          await uploaded;
          if (fail) {
            throw new Error("disk full");
          }
          const relative = `.argus/attachments/ab12/${params.name}`;

          return { path: `/w/${relative}`, relative_path: relative, name: params.name, size: 3 };
        }
        if (method.startsWith("agents.draft_")) {
          return {
            draft: {
              agent_id: "a1",
              text: "",
              text_rev: 1,
              updated_at: 1,
              images: [],
              picked_elements: [],
            },
          };
        }
        throw new Error(`unknown method ${method}`);
      }),
      disconnect: vi.fn(),
    };
    useConnectionStore.setState({
      transport: transport as unknown as Transport,
      connection: "ready",
      identity: { deviceId: "d" } as never,
      capabilities: ["monitor", "control"],
    });

    return { methods, finish: () => finish() };
  }

  function pick(container: HTMLElement, files: File[]) {
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: files, configurable: true });
    fireEvent.change(input);
  }

  it("attaches a picked file as a chip, waits for its upload, then sends its path", async () => {
    const host = uploadingHost();
    const sendMessage = vi.fn(async () => {});
    useTranscriptsStore.setState({ sendMessage });
    const { container } = render(<ChatInput agentId="a1" sessionId="s1" />);
    pick(container, [new File(["pdf"], "spec sheet.pdf", { type: "application/pdf" })]);

    expect(await screen.findByLabelText("spec sheet.pdf, uploading")).toBeTruthy();
    const send = screen.getByRole("button", { name: "Send message" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);

    act(() => host.finish());
    await screen.findByLabelText("Attached file spec sheet.pdf");
    expect(send.disabled).toBe(false);
    const input = screen.getByLabelText("Message the agent") as HTMLTextAreaElement;
    input.value = "read this";
    fireEvent.input(input);
    fireEvent.click(send);

    await waitFor(() => expect(sendMessage).toHaveBeenCalled());
    const [, message, , displayText] = sendMessage.mock.calls[0] as unknown as [
      string,
      string,
      unknown,
      string,
    ];
    expect(displayText).toBe(
      "read this\n\nAttached file: @.argus/attachments/ab12/spec\\ sheet.pdf",
    );
    expect(message).toContain("Attached file: @");
    expect(screen.queryByLabelText("Attached file spec sheet.pdf")).toBeNull();
    // Files stay out of the shared draft.
    expect(host.methods.filter((m) => m.startsWith("agents.draft_"))).toEqual([
      "agents.draft_get",
    ]);
  });

  it("removes a file whose upload fails and names it in an error", async () => {
    const host = uploadingHost({ fail: true });
    const { container } = render(<ChatInput agentId="a1" sessionId="s1" />);
    pick(container, [new File(["x"], "notes.txt", { type: "text/plain" })]);
    await screen.findByLabelText("notes.txt, uploading");
    act(() => host.finish());
    expect(await screen.findByText(/Couldn't attach notes\.txt/)).toBeTruthy();
    expect(screen.queryByLabelText("notes.txt, uploading")).toBeNull();
  });

  it("refuses a file over 8 MB, naming it", async () => {
    uploadingHost();
    const { container } = render(<ChatInput agentId="a1" sessionId="s1" />);
    const big = new File(["x"], "huge.zip");
    Object.defineProperty(big, "size", { value: 9 * 1024 * 1024 });
    pick(container, [big]);
    expect(await screen.findByText(/huge\.zip is too large/)).toBeTruthy();
  });

  it("splits a mixed drop into an image thumbnail and a file chip", async () => {
    uploadingHost();
    render(<ChatInput agentId="a1" sessionId="s1" />);
    const input = screen.getByLabelText("Message the agent");
    fireEvent.drop(input, {
      dataTransfer: {
        types: ["Files"],
        files: [
          new File(["png"], "shot.png", { type: "image/png" }),
          new File(["pdf"], "spec.pdf", { type: "application/pdf" }),
        ],
      },
    });
    expect(await screen.findByLabelText("spec.pdf, uploading")).toBeTruthy();
    expect(await screen.findByAltText("shot.png")).toBeTruthy();
    expect((input as HTMLTextAreaElement).value).toBe("");
  });

  it("opens a video chip in the viewer, playing", async () => {
    const host = uploadingHost();
    const createObjectURL = vi.fn(() => "blob:video");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const { container } = render(<ChatInput agentId="a1" sessionId="s1" />);
    pick(container, [new File(["mp4"], "demo.mp4", { type: "video/mp4" })]);
    act(() => host.finish());

    fireEvent.click(await screen.findByRole("button", { name: "Play demo.mp4" }));
    const video = (await waitFor(() => {
      const found = document.querySelector("video");
      expect(found).toBeTruthy();
      return found;
    })) as HTMLVideoElement;
    expect(video.getAttribute("src")).toBe("blob:video");
    expect(video.autoplay).toBe(true);
  });
});
