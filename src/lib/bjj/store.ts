// === STORE (localStorage + optional Cloud sync с 3s timeout) ===
import { useEffect, useState, useCallback } from "react";
import type { DiaryEntry, ProgressStatus, StyleProfile } from "./types";
import { supabase } from "@/lib/supabase";
import { detectAutoTheme, getTelegram, isTelegram, isThemeManual } from "@/lib/telegram";
import { CONSENT_VERSION, hasConsent } from "./consent";
import {
  extractSyncableProfile,
  mergeDiary,
  mergeFavorites,
  mergeNotes,
  mergeProfile,
  mergeProgress,
  pullTgState,
  pushTgState,
  type TgSyncPatch,
} from "./tgSync";

// Ре-экспорт для потребителей, уже импортирующих из store (AppShell)
export { CONSENT_VERSION, hasConsent };

const PROFILE_KEY = "bjj.profile.v1";
const PROGRESS_KEY = "bjj.progress.v1";
const DIARY_KEY = "bjj.diary.v1";
const NOTES_KEY = "bjj.notes.v1";
const REVIEWED_KEY = "bjj.reviewed.v1";
const FAVORITES_KEY = "bjj.favorites.v1";
const DEVICE_KEY = "bjj.device.v1";

const DEFAULT_PROFILE: StyleProfile = {
  belt: "white",
  gi: true,
  noGi: true,
  theme: "light",
  locale: "ru",
  onboardingDone: false,
  trainingDays: [0, 1, 2, 3, 4, 5], // Пн-Сб по умолчанию
};

function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON<T>(key: string, value: T) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function safeRandomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getDeviceId(): string {
  if (typeof window === "undefined") return "ssr";
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = safeRandomId();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

// === PROFILE HOOK ===
// Общая шина профиля: useProfile вызывается из нескольких мест одновременно
// (страница рендерит AppShell, у обоих свой экземпляр useState). Без общего
// снимка запись из одного экземпляра (онбординг, настройки в AvatarMenu)
// не доходит до остальных до перемонтирования. Схема та же, что у useProgress.
let profileSnapshot: StyleProfile | null = null;
const profileListeners = new Set<(p: StyleProfile) => void>();

function publishProfile(next: StyleProfile) {
  profileSnapshot = next;
  for (const listener of profileListeners) listener(next);
}

export function useProfile() {
  const [profile, setProfile] = useState<StyleProfile>(DEFAULT_PROFILE);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    // merge с дефолтом: у старых профилей могут отсутствовать новые поля (locale и т.п.).
    // На первом запуске сессии тема определяется автоматически (Telegram/ОС),
    // чтобы старый light из localStorage не перебивал ночной режим.
    const initial: StyleProfile =
      profileSnapshot ?? {
        ...DEFAULT_PROFILE,
        ...readJSON<Partial<StyleProfile>>(PROFILE_KEY, {}),
        ...(!isThemeManual() ? { theme: detectAutoTheme() } : {}),
      };
    profileSnapshot = initial;
    setProfile(initial);
    setHydrated(true);
    profileListeners.add(setProfile);
    ensureTgSyncStarted();
    return () => {
      profileListeners.delete(setProfile);
    };
  }, []);

  const update = useCallback((patch: Partial<StyleProfile>) => {
    const prev = profileSnapshot ?? DEFAULT_PROFILE;
    const next = { ...prev, ...patch };
    writeJSON(PROFILE_KEY, next);
    publishProfile(next);
    if (patch.consentChoice === "accepted" && prev.consentChoice !== "accepted") {
      void syncTelegramCloudNow();
    } else if (hasConsent()) {
      const prevSyncable = extractSyncableProfile(prev);
      const nextSyncable = extractSyncableProfile(next);
      if (JSON.stringify(prevSyncable) !== JSON.stringify(nextSyncable)) {
        scheduleTgPush({ profile: nextSyncable });
      }
    }
  }, []);

  return { profile, update, hydrated };
}

// === PROGRESS HOOK ===
// Ключи — id техник (number). В JSON сериализуется как строки — работаем через Record<number,...>.
export type ProgressMap = Record<number, ProgressStatus>;

// Общая шина прогресса. useProgress вызывается из нескольких мест одновременно
// (AppShell + страница, которая его же и рендерит), а каждый вызов хука заводит свой
// useState. Без общего снимка экземпляры расходятся: один пишет localStorage, другие
// об этом не узнают и показывают устаревшие данные до перемонтирования.
// Держим единый снимок + подписчиков, чтобы запись из любого места дошла до всех.
let progressSnapshot: ProgressMap | null = null;
const progressListeners = new Set<(m: ProgressMap) => void>();

function publishProgress(next: ProgressMap) {
  progressSnapshot = next;
  for (const listener of progressListeners) listener(next);
}

export function useProgress() {
  const [progress, setProgressState] = useState<ProgressMap>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    // Снимок уже есть (другой экземпляр гидратировался раньше) — берём его, не читаем заново
    const initial = progressSnapshot ?? readJSON<ProgressMap>(PROGRESS_KEY, {});
    progressSnapshot = initial;
    setProgressState(initial);
    setHydrated(true);
    progressListeners.add(setProgressState);

    trySyncFromCloud().then((remote) => {
      if (remote) {
        // Merge стратегия: облако + локальное (локальное имеет приоритет)
        const merged = { ...remote, ...(progressSnapshot ?? {}) };
        writeJSON(PROGRESS_KEY, merged);
        publishProgress(merged);
      }
    });

    return () => {
      progressListeners.delete(setProgressState);
    };
  }, []);

  const setStatus = useCallback((techniqueId: number, status: ProgressStatus) => {
    const next = { ...(progressSnapshot ?? {}), [techniqueId]: status };
    writeJSON(PROGRESS_KEY, next);
    void trySyncToCloud(next);
    scheduleTgPush({ progress: next });
    publishProgress(next);
  }, []);

  const cycleStatus = useCallback(
    (techniqueId: number) => {
      const order: ProgressStatus[] = ["not_started", "in_progress", "done"];
      const current = (progressSnapshot ?? {})[techniqueId] ?? "not_started";
      const idx = order.indexOf(current);
      const next = order[(idx + 1) % order.length];
      setStatus(techniqueId, next);
    },
    [setStatus],
  );

  // Массовая замена (импорт прогресса, засев из онбординга)
  const setProgress = useCallback((map: ProgressMap) => {
    writeJSON(PROGRESS_KEY, map);
    void trySyncToCloud(map);
    scheduleTgPush({ progress: map });
    publishProgress(map);
  }, []);

  // Полный сброс прогресса
  const clearProgress = useCallback(() => {
    writeJSON(PROGRESS_KEY, {});
    void trySyncToCloud({});
    scheduleTgPush({ progress: {} });
    publishProgress({});
  }, []);

  return { progress, setStatus, cycleStatus, setProgress, clearProgress, hydrated };
}

// === DIARY HOOK ===
// Дневник тренировок. Общая шина (как у useProfile/useProgress), чтобы AppShell
// сразу видел свежие записи из /diary без перемонтирования.
let diarySnapshot: DiaryEntry[] | null = null;
const diaryListeners = new Set<(entries: DiaryEntry[]) => void>();

function publishDiary(next: DiaryEntry[], sync = true) {
  const sorted = [...next].sort((a, b) => b.date.localeCompare(a.date));
  diarySnapshot = sorted;
  writeJSON(DIARY_KEY, sorted);
  if (sync) scheduleTgPush({ diary: sorted });
  for (const fn of diaryListeners) fn(sorted);
}

export function useDiary() {
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (diarySnapshot === null) {
      const list = readJSON<DiaryEntry[]>(DIARY_KEY, []);
      list.sort((a, b) => b.date.localeCompare(a.date));
      diarySnapshot = list;
    }
    setEntries(diarySnapshot);
    setHydrated(true);
    diaryListeners.add(setEntries);
    return () => {
      diaryListeners.delete(setEntries);
    };
  }, []);

  const persist = useCallback((next: DiaryEntry[]) => {
    publishDiary(next);
  }, []);

  const addEntry = useCallback((entry: Omit<DiaryEntry, "id">): string => {
    const base = diarySnapshot ?? [];
    // Уникальный id без коллизий при удалении и повторном добавлении в ту же дату
    const id = `${entry.date}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    publishDiary([{ ...entry, id }, ...base]);
    return id;
  }, []);

  const updateEntry = useCallback((id: string, patch: Partial<Omit<DiaryEntry, "id">>) => {
    const base = diarySnapshot ?? [];
    publishDiary(base.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }, []);

  const deleteEntry = useCallback((id: string) => {
    const base = diarySnapshot ?? [];
    publishDiary(base.filter((e) => e.id !== id));
  }, []);

  // Сколько раз каждая техника отработана (для рекомендаций «повтори»)
  const practiceCount = useCallback(
    () => {
      const m: Record<number, number> = {};
      for (const e of entries) for (const id of e.techniqueIds) m[id] = (m[id] ?? 0) + 1;
      return m;
    },
    [entries],
  );

  return { entries, addEntry, updateEntry, deleteEntry, practiceCount, persist, hydrated };
}

// === NOTES HOOK ===
// Заметки к техникам: Record<techId, string>. Та же схема, что у useProgress:
// общая шина + localStorage + облако (отдельная колонка notes_data, чтобы не
// толкаться с progress_data при синхронизации с двух устройств).
export type NotesMap = Record<number, string>;

let notesSnapshot: NotesMap | null = null;
const notesListeners = new Set<(m: NotesMap) => void>();

function publishNotes(next: NotesMap) {
  notesSnapshot = next;
  for (const listener of notesListeners) listener(next);
}

export function useNotes() {
  const [notes, setNotesState] = useState<NotesMap>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const initial = notesSnapshot ?? readJSON<NotesMap>(NOTES_KEY, {});
    notesSnapshot = initial;
    setNotesState(initial);
    setHydrated(true);
    notesListeners.add(setNotesState);

    trySyncNotesFromCloud().then((remote) => {
      if (remote) {
        // Как у прогресса: облако + локальное, локальное главнее по ключу
        const merged = { ...remote, ...(notesSnapshot ?? {}) };
        writeJSON(NOTES_KEY, merged);
        publishNotes(merged);
      }
    });

    return () => {
      notesListeners.delete(setNotesState);
    };
  }, []);

  // Пустая строка удаляет заметку (не копим пустые ключи)
  const setNote = useCallback((techniqueId: number, text: string) => {
    const next = { ...(notesSnapshot ?? {}) };
    if (text.trim()) next[techniqueId] = text;
    else delete next[techniqueId];
    writeJSON(NOTES_KEY, next);
    void trySyncNotesToCloud(next);
    scheduleTgPush({ notes: next });
    publishNotes(next);
  }, []);

  return { notes, setNote, hydrated };
}

// === REVIEWED HOOK ===
// Что пользователь уже «разобрал» (открыл карточку) после лога в дневнике.
// Локально, per-device: это UI-нюанс очистки блока «Разбери показанное», а не
// пользовательские данные — облако не нужно. Общая шина как у useNotes:
// пометка ставится на карточке техники, а блок живёт на «Моей игре».
export type ReviewedMap = Record<number, number>; // techId -> момент разбора (ms)

let reviewedSnapshot: ReviewedMap | null = null;
const reviewedListeners = new Set<(m: ReviewedMap) => void>();

function publishReviewed(next: ReviewedMap) {
  reviewedSnapshot = next;
  for (const listener of reviewedListeners) listener(next);
}

export function useReviewed() {
  const [reviewed, setReviewedState] = useState<ReviewedMap>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const initial = reviewedSnapshot ?? readJSON<ReviewedMap>(REVIEWED_KEY, {});
    reviewedSnapshot = initial;
    setReviewedState(initial);
    setHydrated(true);
    reviewedListeners.add(setReviewedState);
    return () => {
      reviewedListeners.delete(setReviewedState);
    };
  }, []);

  const markReviewed = useCallback((id: number) => {
    const next = { ...(reviewedSnapshot ?? {}), [id]: Date.now() };
    writeJSON(REVIEWED_KEY, next);
    publishReviewed(next);
  }, []);

  return { reviewed, markReviewed, hydrated };
}

// === FAVORITES HOOK ===
// Избранные техники: Record<techId, true>. Схема как у useNotes: общая шина +
// localStorage + облако (колонка favorites_data, чтобы не толкаться с progress/notes).
export type FavoritesMap = Record<number, true>;

let favoritesSnapshot: FavoritesMap | null = null;
const favoritesListeners = new Set<(m: FavoritesMap) => void>();

function publishFavorites(next: FavoritesMap) {
  favoritesSnapshot = next;
  for (const listener of favoritesListeners) listener(next);
}

export function useFavorites() {
  const [favorites, setFavoritesState] = useState<FavoritesMap>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const initial = favoritesSnapshot ?? readJSON<FavoritesMap>(FAVORITES_KEY, {});
    favoritesSnapshot = initial;
    setFavoritesState(initial);
    setHydrated(true);
    favoritesListeners.add(setFavoritesState);

    trySyncFavoritesFromCloud().then((remote) => {
      if (remote) {
        const merged = { ...remote, ...(favoritesSnapshot ?? {}) };
        writeJSON(FAVORITES_KEY, merged);
        publishFavorites(merged);
      }
    });

    return () => {
      favoritesListeners.delete(setFavoritesState);
    };
  }, []);

  const toggleFavorite = useCallback((techniqueId: number) => {
    const next = { ...(favoritesSnapshot ?? {}) };
    if (next[techniqueId]) delete next[techniqueId];
    else next[techniqueId] = true;
    writeJSON(FAVORITES_KEY, next);
    void trySyncFavoritesToCloud(next);
    scheduleTgPush({ favorites: next });
    publishFavorites(next);
  }, []);

  return { favorites, toggleFavorite, hydrated };
}

// === TELEGRAM CLOUD SYNC (по проверенному initData / tg_user_id) ===
const TG_DIRTY_KEY = "bjj.tgDirty.v1";
const ALL_TG_DIRTY_KEYS = ["progress", "diary", "notes", "favorites", "profile"] as const;
type TgDirtyKey = (typeof ALL_TG_DIRTY_KEYS)[number];
export type TgSyncState = "idle" | "syncing" | "synced" | "pending" | "offline" | "error";

export interface SyncStatus {
  online: boolean;
  pending: boolean;
  state: TgSyncState;
}

const SSR_SYNC_STATUS: SyncStatus = { online: true, pending: false, state: "idle" };

let tgSyncBooted = false;
let tgPushTimer: number | null = null;
let tgFlushInFlight = false;
let tgSyncState: TgSyncState = "idle";
const dirtyRevision: Record<TgDirtyKey, number> = {
  progress: 0,
  diary: 0,
  notes: 0,
  favorites: 0,
  profile: 0,
};
const syncListeners = new Set<(s: SyncStatus) => void>();

function readTgDirty(): TgDirtyKey[] {
  if (typeof window === "undefined") return [];
  const raw = readJSON<unknown>(TG_DIRTY_KEY, []);
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.filter((k): k is TgDirtyKey => typeof k === "string" && (ALL_TG_DIRTY_KEYS as readonly string[]).includes(k))),
  );
}

function writeTgDirty(keys: TgDirtyKey[]): void {
  if (typeof window === "undefined") return;
  try {
    if (keys.length === 0) window.localStorage.removeItem(TG_DIRTY_KEY);
    else window.localStorage.setItem(TG_DIRTY_KEY, JSON.stringify(Array.from(new Set(keys))));
  } catch {
    /* ignore */
  }
}

function markTgDirty(keys: TgDirtyKey[]): void {
  if (keys.length === 0) return;
  const set = new Set<TgDirtyKey>(readTgDirty());
  for (const k of keys) {
    set.add(k);
    dirtyRevision[k]++;
  }
  writeTgDirty(Array.from(set));
  notifySyncStatus();
}

function getSyncStatusSnapshot(): SyncStatus {
  if (typeof window === "undefined") return SSR_SYNC_STATUS;
  const online = typeof navigator !== "undefined" ? navigator.onLine !== false : true;
  const pending = readTgDirty().length > 0;
  const state: TgSyncState = !online ? "offline" : tgSyncState;
  return { online, pending, state };
}

function notifySyncStatus(): void {
  const snap = getSyncStatusSnapshot();
  for (const l of syncListeners) l(snap);
}

function setTgSyncState(next: TgSyncState): void {
  tgSyncState = next;
  notifySyncStatus();
}

export function useSyncStatus(): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>(SSR_SYNC_STATUS);
  useEffect(() => {
    setStatus(getSyncStatusSnapshot());
    syncListeners.add(setStatus);
    return () => {
      syncListeners.delete(setStatus);
    };
  }, []);
  return status;
}

function buildDirtyPatch(keys: TgDirtyKey[]): TgSyncPatch {
  const patch: TgSyncPatch = {};
  for (const k of keys) {
    if (k === "progress") patch.progress = progressSnapshot ?? readJSON<ProgressMap>(PROGRESS_KEY, {});
    else if (k === "diary") patch.diary = diarySnapshot ?? readJSON<DiaryEntry[]>(DIARY_KEY, []);
    else if (k === "notes") patch.notes = notesSnapshot ?? readJSON<NotesMap>(NOTES_KEY, {});
    else if (k === "favorites") patch.favorites = favoritesSnapshot ?? readJSON<FavoritesMap>(FAVORITES_KEY, {});
    else if (k === "profile") {
      const prof = profileSnapshot ?? {
        ...DEFAULT_PROFILE,
        ...readJSON<Partial<StyleProfile>>(PROFILE_KEY, {}),
      };
      patch.profile = extractSyncableProfile(prof);
    }
  }
  return patch;
}

function getTgInitData(): string | null {
  if (typeof window === "undefined" || !isTelegram() || !hasConsent()) return null;
  const raw = getTelegram()?.initData;
  return raw && raw.length > 0 ? raw : null;
}

function scheduleTgPush(patch: TgSyncPatch): void {
  if (typeof window === "undefined" || !isTelegram() || !hasConsent()) return;
  const keys = Object.keys(patch).filter((k): k is TgDirtyKey =>
    (ALL_TG_DIRTY_KEYS as readonly string[]).includes(k),
  );
  if (keys.length === 0) return;

  // Сразу фиксируем dirty-ключи в localStorage, чтобы не потерять правки при офлайне/сбоях
  markTgDirty(keys);
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setTgSyncState("offline");
    return;
  }
  setTgSyncState("pending");

  if (tgPushTimer != null) window.clearTimeout(tgPushTimer);
  tgPushTimer = window.setTimeout(() => {
    tgPushTimer = null;
    void flushDirtyTgSync();
  }, 800);
}

// Досылает все накопленные локальные изменения (dirty-ключи) в Telegram-облако.
// Не сбрасывает ключ, если запрос упал или ключ изменили повторно во время запроса.
export async function flushDirtyTgSync(): Promise<boolean> {
  if (typeof window === "undefined") return true;
  if (tgFlushInFlight) return false;
  const keysToSend = readTgDirty();
  if (keysToSend.length === 0) return true;

  const initData = getTgInitData();
  if (!initData) {
    setTgSyncState("pending");
    return false;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setTgSyncState("offline");
    return false;
  }

  const revsAtStart: Partial<Record<TgDirtyKey, number>> = {};
  for (const k of keysToSend) revsAtStart[k] = dirtyRevision[k];
  const patch = buildDirtyPatch(keysToSend);

  tgFlushInFlight = true;
  setTgSyncState("syncing");
  try {
    const ok = await pushTgState(initData, patch);
    if (!ok) {
      setTgSyncState(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error");
      return false;
    }
    const stillDirty = readTgDirty().filter(
      (k) => !keysToSend.includes(k) || dirtyRevision[k] !== revsAtStart[k],
    );
    writeTgDirty(stillDirty);
    if (stillDirty.length > 0) {
      setTgSyncState("pending");
      if (tgPushTimer == null) {
        tgPushTimer = window.setTimeout(() => {
          tgPushTimer = null;
          void flushDirtyTgSync();
        }, 800);
      }
    } else {
      setTgSyncState("synced");
    }
    return true;
  } finally {
    tgFlushInFlight = false;
  }
}

// Одноразовая авто-синхронизация при открытии Mini App (ждём появления initData до ~2с)
// плюс подписка на online/offline/visibilitychange для автоповтора dirty-очереди.
function ensureTgSyncStarted(): void {
  if (typeof window === "undefined" || tgSyncBooted) return;
  tgSyncBooted = true;

  window.addEventListener("online", () => {
    notifySyncStatus();
    if (readTgDirty().length > 0) void flushDirtyTgSync();
  });
  window.addEventListener("offline", () => {
    setTgSyncState("offline");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && readTgDirty().length > 0) {
      void flushDirtyTgSync();
    }
  });

  let tries = 0;
  const attempt = () => {
    if (getTgInitData()) {
      void syncTelegramCloudNow();
      return;
    }
    if (tries++ < 12) window.setTimeout(attempt, 200);
  };
  attempt();
}

// Полный цикл pull -> merge -> (при необходимости) push для Telegram Mini App.
// Возвращает true, если сервер ответил успешно.
export async function syncTelegramCloudNow(): Promise<boolean> {
  const initData = getTgInitData();
  if (!initData) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setTgSyncState("offline");
    return false;
  }

  if (tgFlushInFlight) return false;
  const revsAtStart: Record<TgDirtyKey, number> = { ...dirtyRevision };

  const localProfile = profileSnapshot ?? {
    ...DEFAULT_PROFILE,
    ...readJSON<Partial<StyleProfile>>(PROFILE_KEY, {}),
  };
  const localProgress = progressSnapshot ?? readJSON<ProgressMap>(PROGRESS_KEY, {});
  const localDiary = diarySnapshot ?? readJSON<DiaryEntry[]>(DIARY_KEY, []);
  const localNotes = notesSnapshot ?? readJSON<NotesMap>(NOTES_KEY, {});
  const localFavorites = favoritesSnapshot ?? readJSON<FavoritesMap>(FAVORITES_KEY, {});
  const dirtyKeys = readTgDirty();
  const hasDirty = dirtyKeys.length > 0;

  tgFlushInFlight = true;
  setTgSyncState("syncing");
  try {
    const remote = await pullTgState(initData);
    const unchanged = (k: TgDirtyKey) => dirtyRevision[k] === revsAtStart[k];

    if (remote) {
      const mergedProgress = unchanged("progress")
        ? mergeProgress(remote.progress, localProgress)
        : (progressSnapshot ?? localProgress);
      const mergedDiary = unchanged("diary")
        ? mergeDiary(remote.diary, localDiary)
        : (diarySnapshot ?? localDiary);
      const mergedNotes = unchanged("notes")
        ? mergeNotes(remote.notes, localNotes)
        : (notesSnapshot ?? localNotes);
      const mergedFavorites = unchanged("favorites")
        ? mergeFavorites(remote.favorites, localFavorites)
        : (favoritesSnapshot ?? localFavorites);
      const mergedProfile = unchanged("profile")
        ? mergeProfile(remote.profile, localProfile)
        : (profileSnapshot ?? localProfile);

      if (unchanged("progress")) {
        writeJSON(PROGRESS_KEY, mergedProgress);
        publishProgress(mergedProgress);
      }
      if (unchanged("diary")) {
        publishDiary(mergedDiary, false);
      }
      if (unchanged("notes")) {
        writeJSON(NOTES_KEY, mergedNotes);
        publishNotes(mergedNotes);
      }
      if (unchanged("favorites")) {
        writeJSON(FAVORITES_KEY, mergedFavorites);
        publishFavorites(mergedFavorites);
      }
      if (unchanged("profile")) {
        writeJSON(PROFILE_KEY, mergedProfile);
        publishProfile(mergedProfile);
      }

      const hasExtraLocal =
        hasDirty ||
        ALL_TG_DIRTY_KEYS.some((k) => !unchanged(k)) ||
        Object.keys(mergedProgress).length > Object.keys(remote.progress).length ||
        mergedDiary.length > remote.diary.length ||
        Object.keys(mergedNotes).length > Object.keys(remote.notes).length ||
        Object.keys(mergedFavorites).length > Object.keys(remote.favorites).length ||
        (mergedProfile.onboardingDone && !remote.profile.onboardingDone);
      if (hasExtraLocal) {
        const pushRevs: Record<TgDirtyKey, number> = { ...dirtyRevision };
        const ok = await pushTgState(initData, {
          progress: mergedProgress,
          diary: mergedDiary,
          notes: mergedNotes,
          favorites: mergedFavorites,
          profile: extractSyncableProfile(mergedProfile),
        });
        if (ok) {
          const stillDirty = readTgDirty().filter((k) => dirtyRevision[k] !== pushRevs[k]);
          writeTgDirty(stillDirty);
          setTgSyncState(stillDirty.length > 0 ? "pending" : "synced");
        } else {
          setTgSyncState(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error");
        }
        return ok;
      }
      setTgSyncState("synced");
      return true;
    }

    // В облаке ещё пусто: если локально уже есть данные — делаем первичный бэкап
    const hasAnyLocal =
      hasDirty ||
      Object.keys(localProgress).length > 0 ||
      localDiary.length > 0 ||
      Object.keys(localNotes).length > 0 ||
      Object.keys(localFavorites).length > 0 ||
      localProfile.onboardingDone;
    if (hasAnyLocal) {
      const pushRevs: Record<TgDirtyKey, number> = { ...dirtyRevision };
      const ok = await pushTgState(initData, {
        progress: localProgress,
        diary: localDiary,
        notes: localNotes,
        favorites: localFavorites,
        profile: extractSyncableProfile(localProfile),
      });
      if (ok) {
        const stillDirty = readTgDirty().filter((k) => dirtyRevision[k] !== pushRevs[k]);
        writeTgDirty(stillDirty);
        setTgSyncState(stillDirty.length > 0 ? "pending" : "synced");
      } else {
        setTgSyncState(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error");
      }
      return ok;
    }
    setTgSyncState("synced");
    return true;
  } finally {
    tgFlushInFlight = false;
  }
}

// === CLOUD SYNC (best-effort, 3s timeout) ===
// Построители Supabase — thenable, не Promise: оборачиваем, чтобы был .catch
async function withTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T | null> {
  return await Promise.race([
    Promise.resolve(p).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

async function trySyncFromCloud(): Promise<ProgressMap | null> {
  try {
    if (!hasConsent()) return null;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const query = supabase
      .from("bjj_progress")
      .select("progress_data")
      .eq("user_id", user.id)
      .maybeSingle();

    const result = await withTimeout(query, 3000);
    if (!result || result.error || !result.data) return null;

    // Преобразуем JSONB в ProgressMap
    const progressMap: ProgressMap = {};
    const data = (result.data.progress_data ?? {}) as Record<string, ProgressStatus>;
    for (const [key, value] of Object.entries(data)) {
      const numKey = Number(key);
      if (!isNaN(numKey) && value) {
        progressMap[numKey] = value;
      }
    }

    return progressMap;
  } catch (e) {
    console.warn("Ошибка синхронизации из облака:", e);
    return null;
  }
}

async function trySyncNotesFromCloud(): Promise<NotesMap | null> {
  try {
    if (!hasConsent()) return null;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const query = supabase
      .from("bjj_progress")
      .select("notes_data")
      .eq("user_id", user.id)
      .maybeSingle();

    const result = await withTimeout(query, 3000);
    if (!result || result.error || !result.data) return null;

    const map: NotesMap = {};
    const data = (result.data.notes_data ?? {}) as Record<string, string>;
    for (const [key, value] of Object.entries(data)) {
      const numKey = Number(key);
      if (!isNaN(numKey) && typeof value === "string" && value) map[numKey] = value;
    }
    return map;
  } catch {
    return null;
  }
}

async function trySyncNotesToCloud(notes: NotesMap): Promise<void> {
  try {
    if (!hasConsent()) return; // локальный режим: заметки не выгружаем
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Upsert только своей колонки: progress_data не трогаем
    const notesData: Record<string, string> = {};
    for (const [key, value] of Object.entries(notes)) notesData[String(key)] = value;

    const query = supabase.from("bjj_progress").upsert(
      { user_id: user.id, notes_data: notesData },
      { onConflict: "user_id" },
    );
    const result = await withTimeout(query, 3000);
    if (result && "error" in result && result.error) {
      console.warn("Ошибка сохранения заметок в облако:", result.error.message);
    }
  } catch {
    /* молча: заметки не должны ломать приложение */
  }
}

async function trySyncFavoritesFromCloud(): Promise<FavoritesMap | null> {
  try {
    if (!hasConsent()) return null;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const query = supabase
      .from("bjj_progress")
      .select("favorites_data")
      .eq("user_id", user.id)
      .maybeSingle();

    const result = await withTimeout(query, 3000);
    if (!result || result.error || !result.data) return null;

    const map: FavoritesMap = {};
    const data = (result.data.favorites_data ?? {}) as Record<string, unknown>;
    for (const key of Object.keys(data)) {
      const numKey = Number(key);
      if (!isNaN(numKey) && data[key]) map[numKey] = true;
    }
    return map;
  } catch {
    return null;
  }
}

async function trySyncFavoritesToCloud(favorites: FavoritesMap): Promise<void> {
  try {
    if (!hasConsent()) return; // локальный режим: избранное не выгружаем
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const favData: Record<string, boolean> = {};
    for (const key of Object.keys(favorites)) favData[String(key)] = true;

    const query = supabase.from("bjj_progress").upsert(
      { user_id: user.id, favorites_data: favData },
      { onConflict: "user_id" },
    );
    const result = await withTimeout(query, 3000);
    if (result && "error" in result && result.error) {
      console.warn("Ошибка сохранения избранного в облако:", result.error.message);
    }
  } catch {
    /* молча: избранное не должно ломать приложение */
  }
}

async function trySyncToCloud(progress: ProgressMap): Promise<void> {
  try {
    if (!hasConsent()) return; // локальный режим: прогресс не выгружаем
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Преобразуем ProgressMap в Record<string, ProgressStatus> для JSONB
    const progressData: Record<string, ProgressStatus> = {};
    for (const [key, value] of Object.entries(progress)) {
      progressData[String(key)] = value;
    }

    const query = supabase.from("bjj_progress").upsert(
      {
        user_id: user.id,
        progress_data: progressData,
      },
      { onConflict: "user_id" }
    );

    const result = await withTimeout(query, 3000);
    if (result && 'error' in result && result.error) {
      console.warn("Ошибка сохранения в облако:", result.error.message);
    }
  } catch (e) {
    console.warn("Ошибка синхронизации в облако:", e);
  }
}
