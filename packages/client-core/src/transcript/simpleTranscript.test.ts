import type { RemoteMessage, RemoteToolCall } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import { simpleStep, simpleTranscriptItems } from "./simpleTranscript";

// Same cases as ArgusCore's SimpleTranscriptTests and :core's SimpleTranscriptTest.
const user = (id: string): RemoteMessage => ({
  id,
  role: "user",
  text_blocks: ["make it orange"],
  tool_calls: [],
});

const say = (
  id: string,
  text: string,
  calls: RemoteToolCall[] = [],
): RemoteMessage => ({
  id,
  role: "assistant",
  text_blocks: [text],
  tool_calls: calls,
});

const work = (id: string, ...calls: RemoteToolCall[]): RemoteMessage => ({
  id,
  role: "assistant",
  text_blocks: [],
  tool_calls: calls,
});

const call = (
  id: string,
  name: string,
  input: Record<string, unknown> = {},
  extra: Partial<RemoteToolCall> = {},
): RemoteToolCall => ({
  id,
  name,
  input,
  result_blocks: [],
  status: "done",
  ...extra,
});

const bash = (id: string, command: string) => call(id, "Bash", { command });
const screenshot = (id: string, imageId: string) =>
  call(
    id,
    "Read",
    { file_path: ".playable/checked-ios.png" },
    {
      result_blocks: [
        { type: "image", image_id: imageId, media_type: "image/png" },
      ],
    },
  );

const shape = (items: ReturnType<typeof simpleTranscriptItems>) =>
  items.map((item) => {
    switch (item.kind) {
      case "message":
        return `${item.message.role}:${item.message.text_blocks.join("")}${item.message.tool_calls.length > 0 ? "+calls" : ""}`;
      case "steps":
        return `${item.working ? "working" : "done"}:${item.labels.join(" | ")}`;
      case "image":
        return `image:${item.imageId}`;
      case "decision":
        return `decision:${item.action}`;
    }
  });

describe("simpleStep", () => {
  it("reads edits, installs and device checks; hides the rest", () => {
    expect(simpleStep(call("1", "Write"))?.kind).toBe("update");
    expect(simpleStep(bash("2", "npx expo install expo-haptics"))?.kind).toBe(
      "install",
    );
    expect(simpleStep(bash("3", "pnpm add zod"))?.kind).toBe("install");
    expect(
      simpleStep(bash("4", "conductor tap-on --device emulator-5554 Roll")),
    ).toEqual({
      kind: "try",
      platform: "android",
    });
    expect(
      simpleStep(
        bash(
          "5",
          "conductor take-screenshot --device 1B2C3D4E-0000-4000-8000-00000000ABCD --output x.png",
        ),
      ),
    ).toEqual({ kind: "try", platform: "ios" });
    expect(simpleStep(bash("6", "conductor capture-ui"))).toEqual({
      kind: "try",
      platform: null,
    });
    expect(simpleStep(call("7", "Read"))).toBeNull();
    expect(simpleStep(call("8", "Grep"))).toBeNull();
    expect(simpleStep(bash("9", "npx tsc --noEmit"))).toBeNull();
    expect(simpleStep(bash("10", "git commit -m 'x'"))).toBeNull();
  });
});

describe("simpleTranscriptItems", () => {
  it("folds a finished turn's calls into one line, keeping every update, its screenshot and the reply", () => {
    const items = simpleTranscriptItems(
      [
        user("u1"),
        say("a1", "I'll make the button orange."),
        work("a2", call("c1", "Read"), call("c2", "Edit")),
        say("a3", "Checking it on the iPhone.", [
          bash(
            "c3",
            "conductor tap-on --device 1B2C3D4E-0000-4000-8000-00000000ABCD Roll",
          ),
        ]),
        work("a4", screenshot("c4", "img-1")),
        say("a5", "Roll is orange now. Give it a tap!"),
      ],
      false,
    );
    expect(shape(items)).toEqual([
      "user:make it orange",
      "assistant:I'll make the button orange.",
      "assistant:Checking it on the iPhone.",
      "done:Updated your app | Tried it on the iPhone",
      "image:img-1",
      "assistant:Roll is orange now. Give it a tap!",
    ]);
  });

  it("shows each update the agent writes while it works, before the working line", () => {
    const items = simpleTranscriptItems(
      [
        user("u1"),
        say("a1", "On it.", [call("c1", "Edit")]),
        say("a2", "Understood: the whole app should be orange.", [
          call("c2", "Edit"),
        ]),
      ],
      true,
    );
    expect(shape(items)).toEqual([
      "user:make it orange",
      "assistant:On it.",
      "assistant:Understood: the whole app should be orange.",
      "working:Updating your app",
    ]);
  });

  it("keeps the opening words that ride on the first call, without the call", () => {
    const items = simpleTranscriptItems(
      [
        user("u1"),
        say("a1", "On it.", [call("c1", "Write")]),
        say("a2", "Done."),
      ],
      false,
    );
    expect(shape(items)).toEqual([
      "user:make it orange",
      "assistant:On it.",
      "done:Updated your app",
      "assistant:Done.",
    ]);
  });

  it("says nothing for a turn that only looked around", () => {
    const items = simpleTranscriptItems(
      [
        user("u1"),
        work("a1", call("c1", "Read"), call("c2", "Grep")),
        say("a2", "It already does that."),
      ],
      false,
    );
    expect(shape(items)).toEqual([
      "user:make it orange",
      "assistant:It already does that.",
    ]);
  });

  it("names a new building block over the edits, and both devices", () => {
    const items = simpleTranscriptItems(
      [
        user("u1"),
        work(
          "a1",
          bash("c1", "npx expo install expo-haptics"),
          call("c2", "Edit"),
          bash("c3", "adb -s emulator-5554 shell am start"),
          bash("c4", "xcrun simctl openurl booted exp://127.0.0.1:8081"),
        ),
      ],
      false,
    );
    expect(shape(items)).toEqual([
      "user:make it orange",
      "done:Added a new building block | Tried it on the iPhone and Android",
    ]);
  });

  it("says what the newest turn is doing while the agent works", () => {
    const items = simpleTranscriptItems(
      [
        user("u1"),
        say("a1", "On it."),
        work(
          "a2",
          call("c1", "Edit"),
          bash("c2", "conductor capture-ui --device emulator-5554"),
        ),
      ],
      true,
    );
    expect(shape(items)).toEqual([
      "user:make it orange",
      "assistant:On it.",
      "working:Trying it on Android",
    ]);
  });

  it("shows the working line before the first call", () => {
    expect(shape(simpleTranscriptItems([user("u1")], true))).toEqual([
      "user:make it orange",
      "working:Working on your app",
    ]);
    expect(
      shape(simpleTranscriptItems([user("u1"), say("a1", "On it.")], true)),
    ).toEqual([
      "user:make it orange",
      "assistant:On it.",
      "working:Working on your app",
    ]);
  });

  it("only the newest turn works", () => {
    const items = simpleTranscriptItems(
      [
        user("u1"),
        work("a1", call("c1", "Edit")),
        say("a2", "Done."),
        user("u2"),
      ],
      true,
    );
    expect(shape(items)).toEqual([
      "user:make it orange",
      "done:Updated your app",
      "assistant:Done.",
      "user:make it orange",
      "working:Working on your app",
    ]);
  });

  it("asks for a waiting call in plain words", () => {
    const items = simpleTranscriptItems(
      [
        user("u1"),
        work(
          "a1",
          call(
            "c1",
            "Edit",
            {},
            { status: "pending", pending_permission: true },
          ),
        ),
      ],
      true,
    );
    expect(shape(items)).toEqual([
      "user:make it orange",
      "working:Updating your app",
      "decision:change your app",
    ]);
  });
});
