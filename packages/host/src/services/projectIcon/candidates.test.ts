import { describe, expect, it } from "vitest";
import { appIconImages, expoIcon, rankCandidates } from "./candidates";

describe("rankCandidates", () => {
  it("puts declared app icons before launcher icons before web icons", () => {
    const ranked = rankCandidates([
      "public/favicon.ico",
      "web/public/apple-touch-icon.png",
      "android/app/src/main/res/mipmap-hdpi/ic_launcher.png",
      "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png",
      "ios/App/Assets.xcassets/AppIcon.appiconset/Contents.json",
      "icon.png",
    ]);

    expect(ranked.map((c) => c.path)).toEqual([
      "ios/App/Assets.xcassets/AppIcon.appiconset/Contents.json",
      "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png",
      "android/app/src/main/res/mipmap-hdpi/ic_launcher.png",
      "web/public/apple-touch-icon.png",
      "public/favicon.ico",
      "icon.png",
    ]);
  });

  it("puts the app's own Icon Composer icon before an alternate", () => {
    const ranked = rankCandidates([
      "app/App/Alternate.icon/icon.json",
      "app/App/AppIcon.icon/icon.json",
      "app.json",
    ]);

    expect(ranked.map((c) => c.path)).toEqual([
      "app/App/AppIcon.icon/icon.json",
      "app/App/Alternate.icon/icon.json",
      "app.json",
    ]);
  });

  it("prefers the shallower of two matches in a tier", () => {
    const ranked = rankCandidates([
      "apps/site/public/favicon.ico",
      "public/favicon.ico",
    ]);

    expect(ranked[0]!.path).toBe("public/favicon.ico");
  });

  it("ignores icons that belong to dependencies, examples and templates", () => {
    expect(
      rankCandidates([
        "vendor/lib/favicon.ico",
        "examples/demo/public/favicon.ico",
        "packages/create-app/templates/web/public/favicon.ico",
        "src/__tests__/fixtures/AppIcon.appiconset/Contents.json",
        ".storybook/favicon.png",
      ]),
    ).toEqual([]);
  });

  it("only trusts a bare icon.png or logo.png at the root", () => {
    expect(rankCandidates(["docs/logo.png", "src/icon.png"])).toEqual([]);
  });
});

describe("appIconImages", () => {
  it("lists the light images biggest first", () => {
    const contents = JSON.stringify({
      images: [
        { filename: "small.png", size: "20x20", scale: "2x" },
        { filename: "marketing.png", size: "1024x1024", scale: "1x" },
        {
          filename: "dark.png",
          size: "1024x1024",
          appearances: [{ appearance: "luminosity", value: "dark" }],
        },
        { size: "60x60", scale: "3x" },
      ],
    });

    expect(appIconImages(contents)).toEqual(["marketing.png", "small.png"]);
  });
});

describe("expoIcon", () => {
  it("reads expo.icon", () => {
    expect(
      expoIcon(JSON.stringify({ expo: { icon: "./assets/icon.png" } })),
    ).toBe("./assets/icon.png");
  });

  it("is null for an app.json that isn't Expo's", () => {
    expect(expoIcon(JSON.stringify({ name: "heroku-app" }))).toBeNull();
  });
});
