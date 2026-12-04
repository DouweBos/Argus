import { describe, expect, it } from "vitest";
import {
  buildInjectTextMessages,
  buildSetClipboardMessage,
  adbInputTextCommand,
} from "./scrcpyText";
import { isAsciiTypeable, isUsTypeable, planText, usKeyFor } from "./textInput";

const us = (text: string) => isUsTypeable(text);

describe("planText", () => {
  it("types plain ASCII", () => {
    expect(planText("Hello, World!", us)).toEqual([
      { kind: "type", text: "Hello, World!" },
    ]);
  });

  it("pastes anything a US keyboard can't type, whole", () => {
    expect(planText("Grüße café 日本", us)).toEqual([
      { kind: "paste", text: "Grüße café 日本" },
    ]);
    expect(planText("👍", us)).toEqual([{ kind: "paste", text: "👍" }]);
  });

  it("turns trailing newlines into Return presses", () => {
    expect(planText("née\n", us)).toEqual([
      { kind: "paste", text: "née" },
      { kind: "enter" },
    ]);
    expect(planText("go\r\n\n", us)).toEqual([
      { kind: "type", text: "go" },
      { kind: "enter" },
      { kind: "enter" },
    ]);
    expect(planText("\n", us)).toEqual([{ kind: "enter" }]);
  });

  it("presses Return between typed lines", () => {
    expect(planText("a\n\nb", us)).toEqual([
      { kind: "type", text: "a" },
      { kind: "enter" },
      { kind: "enter" },
      { kind: "type", text: "b" },
    ]);
  });

  it("pastes everything when the layout isn't US", () => {
    expect(planText("hello", () => false)).toEqual([
      { kind: "paste", text: "hello" },
    ]);
  });

  it("is empty for empty text", () => {
    expect(planText("", us)).toEqual([]);
  });
});

describe("us keys", () => {
  it("maps letters, shifted symbols and whitespace", () => {
    expect(usKeyFor("a")).toEqual({ usage: 0x04, shift: false });
    expect(usKeyFor("Z")).toEqual({ usage: 0x1d, shift: true });
    expect(usKeyFor("0")).toEqual({ usage: 0x27, shift: false });
    expect(usKeyFor("?")).toEqual({ usage: 0x38, shift: true });
    expect(usKeyFor('"')).toEqual({ usage: 0x34, shift: true });
    expect(usKeyFor(" ")).toEqual({ usage: 0x2c, shift: false });
    expect(usKeyFor("é")).toBeNull();
  });

  it("types every printable ASCII character", () => {
    for (let c = 0x20; c < 0x7f; c++) {
      expect(isUsTypeable(String.fromCharCode(c))).toBe(true);
    }
    expect(isUsTypeable("ß")).toBe(false);
    expect(isAsciiTypeable("a b~")).toBe(true);
    expect(isAsciiTypeable("ü")).toBe(false);
  });
});

describe("scrcpy text messages", () => {
  it("splits injected text at 300 bytes", () => {
    const messages = buildInjectTextMessages("x".repeat(301));
    expect(messages).toHaveLength(2);
    expect(messages[0][0]).toBe(1);
    expect(messages[0].readUInt32BE(1)).toBe(300);
    expect(messages[1].readUInt32BE(1)).toBe(1);
  });

  it("sets the clipboard as UTF-8 and pastes it", () => {
    const message = buildSetClipboardMessage("日本");
    expect(message[0]).toBe(9);
    expect(message.readBigUInt64BE(1)).toBe(0n);
    expect(message[9]).toBe(1);
    expect(message.readUInt32BE(10)).toBe(6);
    expect(message.subarray(14).toString("utf8")).toBe("日本");
  });

  it("quotes adb input text for the shell", () => {
    expect(adbInputTextCommand("it's a test")).toBe(
      `input text 'it'\\''s%sa%stest'`,
    );
  });
});
