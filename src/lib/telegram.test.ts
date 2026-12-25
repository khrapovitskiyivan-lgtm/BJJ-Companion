import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  detectAutoTheme,
  inRealTelegram,
  initTelegram,
  isDarkHex,
  openTelegramUrl,
  syncTelegramChromeColors,
} from "./telegram";

interface MockTg {
  ready: () => void;
  expand: () => void;
  initData: string;
  platform?: string;
  colorScheme?: "light" | "dark";
  themeParams?: { bg_color?: string };
  isFullscreen?: boolean;
  isVersionAtLeast?: (version: string) => boolean;
  requestFullscreen?: () => void;
  exitFullscreen?: () => void;
  close?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  openLink?: (url: string) => void;
  onEvent?: (event: string, cb: () => void) => void;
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

describe("inRealTelegram", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("detects Telegram by initData or valid platform", () => {
    setMockEnv({ ready: () => {}, expand: () => {}, initData: "user=1" }, false);
    expect(inRealTelegram()).toBe(true);

    setMockEnv({ ready: () => {}, expand: () => {}, initData: "", platform: "ios" }, false);
    expect(inRealTelegram()).toBe(true);

    setMockEnv({ ready: () => {}, expand: () => {}, initData: "", platform: "unknown" }, false);
    expect(inRealTelegram()).toBe(false);

    setMockEnv(null, false);
    expect(inRealTelegram()).toBe(false);
  });
});

describe("openTelegramUrl", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("exits fullscreen, opens via openTelegramLink, and optionally closes", () => {
    const exitFullscreen = vi.fn();
    const openTelegramLink = vi.fn();
    const close = vi.fn();
    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "user=1",
        isFullscreen: true,
        exitFullscreen,
        openTelegramLink,
        close,
      },
      false,
    );
    const res = openTelegramUrl("https://t.me/myownbjj/2372", { exitFullscreen: true, closeAfter: true });
    expect(res).toBe("tg");
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    expect(openTelegramLink).toHaveBeenCalledWith("https://t.me/myownbjj/2372");
    expect(close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(150);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("falls back to openLink when openTelegramLink throws", () => {
    const openTelegramLink = vi.fn(() => {
      throw new Error("boom");
    });
    const openLink = vi.fn();
    setMockEnv(
      {
        ready: () => {},
        expand: () => {},
        initData: "",
        platform: "android",
        openTelegramLink,
        openLink,
      },
      false,
    );
    const res = openTelegramUrl("https://t.me/myownbjj/2372");
    expect(res).toBe("tg_link");
    expect(openLink).toHaveBeenCalledWith("https://t.me/myownbjj/2372");
  });

  it("falls back to window.open outside Telegram", () => {
    const open = vi.fn(() => ({} as Window));
    vi.stubGlobal("window", {
      open,
      matchMedia: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    });
    const res = openTelegramUrl("https://t.me/myownbjj/2372");
    expect(res).toBe("window");
    expect(open).toHaveBeenCalledWith("https://t.me/myownbjj/2372", "_blank", "noopener,noreferrer");
  });
});

describe("initTelegram single-shot guard without forced fullscreen", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("calls ready/expand once and does not call requestFullscreen", () => {
    const ready = vi.fn();
    const expand = vi.fn();
    const requestFullscreen = vi.fn();
    const doc = {
      addEventListener: vi.fn(),
      visibilityState: "visible",
    };
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", {
      Telegram: {
        WebApp: {
          ready,
          expand,
          initData: "user=1",
          requestFullscreen,
          onEvent: vi.fn(),
        },
      },
      matchMedia: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    });
    initTelegram(() => {});
    initTelegram(() => {});
    vi.advanceTimersByTime(200);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(expand).toHaveBeenCalledTimes(1);
    expect(requestFullscreen).not.toHaveBeenCalled();
  });
});
