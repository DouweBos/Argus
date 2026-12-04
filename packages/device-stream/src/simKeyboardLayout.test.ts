import { describe, expect, it } from "vitest";
import {
  hardwareLayoutFor,
  hardwareLayoutOf,
  isUsHardwareLayout,
  parseDefaultsArray,
  withHardwareLayout,
} from "./simKeyboardLayout";

const layouts = {
  US: { KeyLayoutName: "US" },
  German: { KeyLayoutName: "German" },
  "Swiss French": { KeyLayoutName: "Swiss French" },
  "Dvorak - Left": { KeyLayoutName: "Dvorak - Left" },
  "British-PC": { KeyLayoutName: "British-PC" },
  "US Extended": { KeyLayoutName: "US Extended" },
  "Brazilian - Pro": { KeyLayoutName: "Brazilian Pro" },
};

describe("hardwareLayoutFor", () => {
  it("matches macOS layout ids by name, ignoring spaces and dots", () => {
    expect(hardwareLayoutFor("com.apple.keylayout.German", layouts)).toBe(
      "German",
    );
    expect(hardwareLayoutFor("com.apple.keylayout.US", layouts)).toBe("US");
    expect(hardwareLayoutFor("com.apple.keylayout.SwissFrench", layouts)).toBe(
      "Swiss French",
    );
    expect(hardwareLayoutFor("com.apple.keylayout.Dvorak-Left", layouts)).toBe(
      "Dvorak - Left",
    );
    expect(hardwareLayoutFor("com.apple.keylayout.USExtended", layouts)).toBe(
      "US Extended",
    );
    expect(hardwareLayoutFor("com.apple.keylayout.British-PC", layouts)).toBe(
      "British-PC",
    );
  });

  it("falls back to the plist's display name", () => {
    expect(hardwareLayoutFor("com.apple.keylayout.BrazilianPro", layouts)).toBe(
      "Brazilian - Pro",
    );
  });

  it("returns null for unknown layouts and input methods", () => {
    expect(
      hardwareLayoutFor("com.apple.keylayout.Klingon", layouts),
    ).toBeNull();
    expect(
      hardwareLayoutFor("com.apple.inputmethod.Kotoeri.Japanese", layouts),
    ).toBeNull();
  });
});

describe("appleKeyboards", () => {
  it("parses defaults' old-style arrays", () => {
    expect(
      parseDefaultsArray(
        '(\n    "en_US@sw=QWERTY;hw=Automatic",\n    "emoji@sw=Emoji",\n    plain\n)\n',
      ),
    ).toEqual(["en_US@sw=QWERTY;hw=Automatic", "emoji@sw=Emoji", "plain"]);
  });

  it("reads the hardware layout", () => {
    expect(
      hardwareLayoutOf(["emoji@sw=Emoji", "de_DE@sw=QWERTZ;hw=German"]),
    ).toBe("German");
    expect(hardwareLayoutOf(["emoji@sw=Emoji"])).toBeNull();
  });

  it("rewrites or adds hw= on every keyboard", () => {
    expect(
      withHardwareLayout(
        ["en_US@sw=QWERTY;hw=Automatic", "emoji@sw=Emoji", "nl_NL"],
        "German",
        "en_US",
      ),
    ).toEqual([
      "en_US@sw=QWERTY;hw=German",
      "emoji@sw=Emoji;hw=German",
      "nl_NL@hw=German",
    ]);
  });

  it("gives a fresh device its locale's keyboard and emoji", () => {
    expect(withHardwareLayout([], "French", "fr_FR")).toEqual([
      "fr_FR@sw=QWERTY;hw=French",
      "emoji@sw=Emoji;hw=French",
    ]);
  });

  it("treats US-like and unset layouts as US", () => {
    expect(isUsHardwareLayout(null)).toBe(true);
    expect(isUsHardwareLayout("Automatic")).toBe(true);
    expect(isUsHardwareLayout("ABC")).toBe(true);
    expect(isUsHardwareLayout("German")).toBe(false);
  });
});
