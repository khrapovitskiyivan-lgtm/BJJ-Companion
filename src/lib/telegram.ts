// === Telegram Mini App интеграция ===
// Повторяет рабочий подход из bjj-map: ready → expand → requestFullscreen (через 100мс),
// пользователь достаётся тремя способами (initDataUnsafe → парсинг initData → кэш).
// SDK-скрипт грузится асинхронно — поэтому ждём появления window.Telegram.WebApp.
import type { StyleProfile } from "./bjj/types";

interface TgUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
}

interface HapticFeedbackApi {
  impactOccurred?(style: "light" | "medium" | "heavy" | "rigid" | "soft"): void;
  notificationOccurred?(type: "error" | "success" | "warning"): void;
  selectionChanged?(): void;
}

interface TgBackButton {
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

interface TgThemeParams {
  bg_color?: string;
  secondary_bg_color?: string;
  header_bg_color?: string;
}

interface TgWebApp {
  ready(): void;
  expand(): void;
  initData: string;
  initDataUnsafe?: { user?: TgUser; start_param?: string };
  platform?: string;
  version?: string;
  isVersionAtLeast?(version: string): boolean;
  isFullscreen?: boolean;
  colorScheme?: "light" | "dark";
  themeParams?: TgThemeParams;
  isExpanded?: boolean;
  HapticFeedback?: HapticFeedbackApi;
  BackButton?: TgBackButton;
  disableVerticalSwipes?(): void;
  requestFullscreen?(): void;
  exitFullscreen?(): void;
  close?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  onEvent?(event: string, cb: () => void): void;
  openTelegramLink?(url: string): void;
  openLink?(url: string, options?: { try_instant_view?: boolean }): void;
}

// Синхронизация нативной кнопки «Назад» Telegram Mini App на дочерних экранах
export function syncTelegramBackButton(visible: boolean, onBack: () => void): () => void {
  const bb = getTelegram()?.BackButton;
  if (!bb || !isTelegram()) return () => {};
  try {
    if (visible) {
      bb.onClick(onBack);
      bb.show();
    } else {
      bb.hide();
    }
  } catch {
    /* ignore */
  }
  return () => {
    try {
      bb.offClick(onBack);
      if (visible) bb.hide();
    } catch {
      /* ignore */
    }
  };
}

const USER_CACHE_KEY = "bjj_telegram_user";

export function getTelegram(): TgWebApp | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp ?? null;
}

export function isTelegram(): boolean {
  const tg = getTelegram();
  return !!tg && typeof tg.initData === "string" && tg.initData.length > 0;
}

// === Тактильная отдача === (Telegram HapticFeedback, фоллбэк — navigator.vibrate)
type HapticStyle = "light" | "medium" | "heavy" | "rigid" | "soft";

export function haptic(style: HapticStyle = "light"): void {
  const hf = getTelegram()?.HapticFeedback;
  if (hf?.impactOccurred) {
    try {
      hf.impactOccurred(style);
      return;
    } catch {
      /* ignore */
    }
  }
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try {
      navigator.vibrate(style === "heavy" ? 30 : style === "medium" ? 18 : 10);
    } catch {
      /* ignore */
    }
  }
}

export function hapticSuccess(): void {
  const hf = getTelegram()?.HapticFeedback;
  if (hf?.notificationOccurred) {
    try {
      hf.notificationOccurred("success");
      return;
    } catch {
      /* ignore */
    }
  }
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try {
      navigator.vibrate([10, 40, 15]);
    } catch {
      /* ignore */
    }
  }
}

export function hapticSelection(): void {
  const hf = getTelegram()?.HapticFeedback;
  if (hf?.selectionChanged) {
    try {
      hf.selectionChanged();
    } catch {
      /* ignore */
    }
  }
}

export function hapticNotify(type: "warning" | "error"): void {
  const hf = getTelegram()?.HapticFeedback;
  if (hf?.notificationOccurred) {
    try {
      hf.notificationOccurred(type);
      return;
    } catch {
      /* ignore */
    }
  }
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try {
      navigator.vibrate([15, 35, 15]);
    } catch {
      /* ignore */
    }
  }
}

// Надёжное получение пользователя: три способа + кэш (как в bjj-map).
export function getTelegramUser(): TgUser | null {
  const tg = getTelegram();
  let user: TgUser | null = tg?.initDataUnsafe?.user ?? null;

  // Способ 2: парсинг строки initData
  if (!user && tg?.initData) {
    try {
      const params = new URLSearchParams(tg.initData);
      const s = params.get("user");
      if (s) user = JSON.parse(s) as TgUser;
    } catch {
      /* ignore */
    }
  }
  // Способ 3: кэш из localStorage
  if (!user && typeof window !== "undefined") {
    try {
      const cached = localStorage.getItem(USER_CACHE_KEY);
      if (cached) user = JSON.parse(cached) as TgUser;
    } catch {
      /* ignore */
    }
  }
  // сохраняем свежего пользователя в кэш
  if (user && typeof window !== "undefined") {
    try {
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    } catch {
      /* ignore */
    }
  }
  return user;
}

// start_param из deep-link (t.me/bot?startapp=CODE): сначала из initDataUnsafe,
// иначе парсим строку initData или query-параметр ?startapp= в web-PWA.
export function getStartParam(): string | null {
  const tg = getTelegram();
  const direct = tg?.initDataUnsafe?.start_param;
  if (direct) return direct;
  if (tg?.initData) {
    try {
      const fromInit = new URLSearchParams(tg.initData).get("start_param");
      if (fromInit) return fromInit;
    } catch {
      /* ignore */
    }
  }
  if (typeof window !== "undefined") {
    try {
      return new URLSearchParams(window.location.search).get("startapp");
    } catch {
      /* ignore */
    }
  }
  return null;
}

// === Тема сессии ===
// Модульные флаги живут ровно один запуск webview: новая сессия — снова авто.
let themeSynced = false; // авто-тема уже применена в этом запуске
let themeManual = false; // пользователь выбрал тему руками — авто молчит до конца сессии
let lastAppliedAutoTheme: "light" | "dark" | null = null;
let tgThemeBound = false;
let domThemeBound = false;
let tgInitDone = false;

const DARK_CHROME_COLOR = "#060910";
const LIGHT_CHROME_COLOR = "#f3f4f9";

// Яркость hex-цвета (#rgb или #rrggbb) по формуле YIQ: true = тёмный, false = светлый, null = невалидно.
export function isDarkHex(hex?: string): boolean | null {
  if (typeof hex !== "string") return null;
  const match = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  let body = match[1];
  if (body.length === 3) {
    body = body[0] + body[0] + body[1] + body[1] + body[2] + body[2];
  }
  const r = parseInt(body.slice(0, 2), 16);
  const g = parseInt(body.slice(2, 4), 16);
  const b = parseInt(body.slice(4, 6), 16);
  return (299 * r + 587 * g + 114 * b) / 1000 < 128;
}

export function inRealTelegram(tg: TgWebApp | null = getTelegram()): boolean {
  if (!tg) return false;
  const hasInitData = typeof tg.initData === "string" && tg.initData.length > 0;
  const hasPlatform = typeof tg.platform === "string" && tg.platform.length > 0 && tg.platform !== "unknown";
  return hasInitData || hasPlatform;
}

// Надёжное открытие t.me-ссылки внутри Telegram Mini App и в обычном браузере.
// В полноэкранном режиме Telegram по запросу сначала выходит из fullscreen,
// чтобы чат канала не остался скрытым под WebView.
export function openTelegramUrl(
  url: string,
  opts?: { exitFullscreen?: boolean; closeAfter?: boolean },
): "tg" | "tg_link" | "window" | "failed" {
  if (typeof window === "undefined") return "failed";
  const tg = getTelegram();
  if (inRealTelegram(tg)) {
    if (opts?.exitFullscreen && tg?.isFullscreen) {
      try {
        tg.exitFullscreen?.();
      } catch {
        /* ignore */
      }
    }
    if (tg?.openTelegramLink && (tg.isVersionAtLeast?.("6.1") ?? true)) {
      try {
        tg.openTelegramLink(url);
        if (opts?.closeAfter && tg.close) {
          setTimeout(() => {
            try {
              tg.close?.();
            } catch {
              /* ignore */
            }
          }, 120);
        }
        return "tg";
      } catch {
        /* fallback below */
      }
    }
    if (tg?.openLink) {
      try {
        tg.openLink(url);
        return "tg_link";
      } catch {
        /* fallback below */
      }
    }
  }
  try {
    const w = window.open(url, "_blank", "noopener,noreferrer");
    return w ? "window" : "failed";
  } catch {
    return "failed";
  }
}

// Копирование текста с фоллбэком для ограниченных WebView.
export async function copyTextReliable(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback below */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function prefersDarkOs(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return !!window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
  } catch {
    return false;
  }
}

// Зовётся тумблером темы в шапке: ручной выбор главнее авто до следующего запуска
export function markThemeManual(): void {
  themeManual = true;
}

export function isThemeManual(): boolean {
  return themeManual;
}

// Приоритет определения темы:
// 1. Внутри Telegram: яркость themeParams.bg_color -> colorScheme -> системная prefers-color-scheme.
// 2. Вне Telegram: системная prefers-color-scheme.
export function detectAutoTheme(): "light" | "dark" {
  const tg = getTelegram();
  if (inRealTelegram(tg)) {
    const byBg = isDarkHex(tg?.themeParams?.bg_color);
    if (byBg !== null) return byBg ? "dark" : "light";
    if (tg?.colorScheme === "dark" || tg?.colorScheme === "light") return tg.colorScheme;
  }
  return prefersDarkOs() ? "dark" : "light";
}

// Синхронизация цвета шапки и фона контейнера Telegram Mini App с текущей темой приложения
export function syncTelegramChromeColors(theme: "light" | "dark"): void {
  const tg = getTelegram();
  if (!inRealTelegram(tg)) return;
  const color = theme === "dark" ? DARK_CHROME_COLOR : LIGHT_CHROME_COLOR;
  try {
    tg?.setHeaderColor?.(color);
  } catch {
    /* ignore */
  }
  try {
    tg?.setBackgroundColor?.(color);
  } catch {
    /* ignore */
  }
}

// Инициализация: дождаться SDK → ready/expand/fullscreen → вытащить имя/фото/язык.
export function initTelegram(apply: (patch: Partial<StyleProfile>) => void): void {
  if (typeof window === "undefined") return;

  const applyAutoIfNeeded = () => {
    if (themeManual) return;
    const next = detectAutoTheme();
    if (!themeSynced || next !== lastAppliedAutoTheme) {
      themeSynced = true;
      lastAppliedAutoTheme = next;
      apply({ theme: next });
    }
  };

  if (!domThemeBound) {
    domThemeBound = true;
    try {
      window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener?.("change", () => {
        applyAutoIfNeeded();
      });
    } catch {
      /* ignore */
    }
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") applyAutoIfNeeded();
    });
  }

  let tries = 0;
  const run = () => {
    const tg = getTelegram();
    if (!tg) {
      applyAutoIfNeeded();
      if (tries++ < 25) setTimeout(run, 120); // ждём загрузки telegram-web-app.js (~до 3с)
      return;
    }

    const win = window as unknown as { __bjjTgInited?: boolean };
    if (!tgInitDone && !win.__bjjTgInited) {
      tgInitDone = true;
      win.__bjjTgInited = true;
      try {
        tg.ready();
        tg.expand();
        tg.disableVerticalSwipes?.();
        // requestFullscreen - именно он даёт «весь экран» (Bot API 8.0+); один раз за сессию
        setTimeout(() => {
          try {
            tg.requestFullscreen?.();
          } catch {
            /* ignore */
          }
        }, 100);
      } catch {
        /* ignore */
      }
    }

    // Тема автоматически следует за Telegram (themeParams.bg_color / colorScheme) и ОС.
    // Ручной выбор (markThemeManual) держится до конца текущей сессии.
    applyAutoIfNeeded();
    if (!tgThemeBound) {
      tgThemeBound = true;
      tg.onEvent?.("themeChanged", () => {
        applyAutoIfNeeded();
      });
    }

    const u = getTelegramUser();
    if (!u) return;

    const patch: Partial<StyleProfile> = {};
    const name = [u.first_name, u.last_name].filter(Boolean).join(" ").trim() || u.username || "";
    if (name) patch.name = name;
    if (u.photo_url) patch.avatarUrl = u.photo_url;
    if (u.language_code === "en") patch.locale = "en";

    if (Object.keys(patch).length) apply(patch);
  };

  run();
}
