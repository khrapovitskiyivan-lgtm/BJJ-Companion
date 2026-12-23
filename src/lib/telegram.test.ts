import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { detectAutoTheme, isDarkHex, syncTelegramChromeColors } from "./telegram";

interface MockTg {
  ready: () => void;
  expand: () => void;
  initData: string;
  platform?: string;
  colorScheme?: "light" | "dark";
  themeParams?: { bg_color?: string };
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
}

function setMockEnv(tg: MockTg | null, osDark: boolean) {
  const win = {
    Telegram: tg ? { WebApp: tg } : undefined,
    matchMedia: vi.fn((query: string) => ({
      matches: query === "(prefers-color-scheme: dark)" ? osDark : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  };
  vi.stubGlobal("window", win);
}

describe("isDarkHex", () => {
  it("detects dark hex colors (6-digit and 3-digit)", () => {
    expect(isDarkHex("#060910")).toBe(true);
    expect(isDarkHex("#17212b")).toBe(true);
    expect(isDarkHex("#000")).toBe(true);
    expect(isDarkHex(" #123 ")).toBe(true);
  });

  it("detects light hex colors (6-digit and 3-digit)", () => {
    expect(isDarkHex("#ffffff")).toBe(false);
    expect(isDarkHex("#f3f4f9")).toBe(false);
    expect(isDarkHex("#fff")).toBe(false);
  });

  it("returns null for invalid or missing values", () => {
    expect(isDarkHex(undefined)).toBeNull();
    expect(isDarkHex("")).toBeNull();
    expect(isDarkHex("rgb(0,0,0)")).toBeNull();
    expect(isDarkHex("#12345")).toBeNull();
    expect(isDarkHex("#zzz")).toBeNull();
  });
});

describe("detectAutoTheme", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("prefers Telegram themeParams.bg_color over colorScheme and OS", () => {
    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "user=1",
        colorScheme: "light",
        themeParams: { bg_color: "#17212b" },
      },
      false,
    );
    expect(detectAutoTheme()).toBe("dark");

    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "user=1",
        colorScheme: "dark",
        themeParams: { bg_color: "#ffffff" },
      },
      true,
    );
    expect(detectAutoTheme()).toBe("light");
  });

  it("works in Telegram when platform is set even before initData arrives", () => {
    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "",
        platform: "ios",
        themeParams: { bg_color: "#0e1621" },
      },
      false,
    );
    expect(detectAutoTheme()).toBe("dark");
  });

  it("falls back to Telegram colorScheme when bg_color is missing or invalid", () => {
    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "user=1",
        colorScheme: "dark",
        themeParams: { bg_color: "invalid" },
      },
      false,
    );
    expect(detectAutoTheme()).toBe("dark");
  });

  it("falls back to OS prefers-color-scheme inside Telegram if neither bg_color nor colorScheme is set", () => {
    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "user=1",
      },
      true,
    );
    expect(detectAutoTheme()).toBe("dark");
  });

  it("uses OS prefers-color-scheme outside Telegram even if SDK stub reports light", () => {
    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "",
        platform: "unknown",
        colorScheme: "light",
        themeParams: { bg_color: "#ffffff" },
      },
      true,
    );
    expect(detectAutoTheme()).toBe("dark");

    setMockEnv(null, false);
    expect(detectAutoTheme()).toBe("light");
  });
});

describe("syncTelegramChromeColors", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("updates header and background colors inside Telegram", () => {
    const setHeaderColor = vi.fn();
    const setBackgroundColor = vi.fn();
    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "user=1",
        setHeaderColor,
        setBackgroundColor,
      },
      true,
    );
    syncTelegramChromeColors("dark");
    expect(setHeaderColor).toHaveBeenCalledWith("#060910");
    expect(setBackgroundColor).toHaveBeenCalledWith("#060910");

    syncTelegramChromeColors("light");
    expect(setHeaderColor).toHaveBeenCalledWith("#f3f4f9");
    expect(setBackgroundColor).toHaveBeenCalledWith("#f3f4f9");
  });

  it("does nothing outside Telegram", () => {
    const setHeaderColor = vi.fn();
    const setBackgroundColor = vi.fn();
    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "",
        platform: "unknown",
        setHeaderColor,
        setBackgroundColor,
      },
      true,
    );
    syncTelegramChromeColors("dark");
    expect(setHeaderColor).not.toHaveBeenCalled();
    expect(setBackgroundColor).not.toHaveBeenCalled();
  });
});
