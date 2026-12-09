// === СИНХРОНИЗАЦИЯ ПРОГРЕССА ЧЕРЕЗ TELEGRAM (tg_user_id) ===
// Чистые функции санитизации и слияния + клиентские вызовы /api/tg-sync.
// Безопасность: сервер проверяет подпись initData ботовым токеном и работает
// только с tg_user_id из подписанных данных.

import type { DiaryEntry, ProgressStatus, StyleProfile } from "./types";
import type { FavoritesMap, NotesMap, ProgressMap } from "./store";

export type SyncableProfile = Pick<
  StyleProfile,
  | "belt"
  | "gi"
  | "noGi"
  | "onboardingDone"
  | "goal"
  | "frequency"
  | "trainingDays"
  | "preferredStyles"
  | "pauses"
  | "startedAt"
  | "onboardedAt"
>;

export interface TgSyncState {
  progress: ProgressMap;
  diary: DiaryEntry[];
  notes: NotesMap;
  favorites: FavoritesMap;
  profile: Partial<SyncableProfile>;
  updatedAt?: string;
}

export interface TgSyncPatch {
  progress?: ProgressMap;
  diary?: DiaryEntry[];
  notes?: NotesMap;
  favorites?: FavoritesMap;
  profile?: Partial<SyncableProfile>;
}

const VALID_STATUS = new Set<ProgressStatus>(["not_started", "in_progress", "done"]);
const VALID_BELTS = new Set(["white", "blue", "purple", "brown", "black"]);
const VALID_GOALS = new Set(["self-defense", "competition", "hobby", "health"]);
const VALID_INTENSITY = new Set(["light", "medium", "hard"]);
const VALID_STRUGGLE = new Set(["grip", "base", "timing", "reaction", "unsure"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeProgress(raw: unknown): ProgressMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: ProgressMap = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 1000) break;
    const id = Number(k);
    if (Number.isInteger(id) && id > 0 && VALID_STATUS.has(v as ProgressStatus)) {
      out[id] = v as ProgressStatus;
      count++;
    }
  }
  return out;
}

export function sanitizeNotes(raw: unknown): NotesMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: NotesMap = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 1000) break;
    const id = Number(k);
    if (Number.isInteger(id) && id > 0 && typeof v === "string" && v.trim()) {
      out[id] = v.slice(0, 2000);
      count++;
    }
  }
  return out;
}

export function sanitizeFavorites(raw: unknown): FavoritesMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: FavoritesMap = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 1000) break;
    const id = Number(k);
    if (Number.isInteger(id) && id > 0 && v) {
      out[id] = true;
      count++;
    }
  }
  return out;
}

export function sanitizeDiary(raw: unknown): DiaryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: DiaryEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 1500)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const e = item as Record<string, unknown>;
    if (typeof e.id !== "string" || !e.id.trim() || seen.has(e.id)) continue;
    if (typeof e.date !== "string" || !ISO_DATE.test(e.date)) continue;
    if (!Array.isArray(e.techniqueIds)) continue;
    const techniqueIds = e.techniqueIds
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 30);
    const clean: DiaryEntry = {
      id: e.id.slice(0, 80),
      date: e.date,
      techniqueIds,
    };
    if (typeof e.note === "string" && e.note.trim()) clean.note = e.note.slice(0, 2000);
    if (VALID_INTENSITY.has(e.intensity as string)) clean.intensity = e.intensity as DiaryEntry["intensity"];
    if (typeof e.wellbeing === "number" && Number.isFinite(e.wellbeing) && e.wellbeing >= 1 && e.wellbeing <= 5) {
      clean.wellbeing = Math.round(e.wellbeing);
    }
    if (typeof e.rounds === "number" && Number.isFinite(e.rounds) && e.rounds > 0 && e.rounds <= 100) {
      clean.rounds = Math.round(e.rounds);
    }
    if (typeof e.injury === "string" && e.injury.trim()) clean.injury = e.injury.slice(0, 500);
    if (Array.isArray(e.caughtBy)) {
      const caught = e.caughtBy
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0)
        .slice(0, 20);
      if (caught.length) clean.caughtBy = caught;
    }
    if (VALID_STRUGGLE.has(e.struggle as string)) clean.struggle = e.struggle as DiaryEntry["struggle"];
    seen.add(clean.id);
    out.push(clean);
  }
  out.sort((a, b) => b.date.localeCompare(a.date));
  return out;
}

export function sanitizeProfile(raw: unknown): Partial<SyncableProfile> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const p = raw as Record<string, unknown>;
  const out: Partial<SyncableProfile> = {};
  if (VALID_BELTS.has(p.belt as string)) out.belt = p.belt as StyleProfile["belt"];
  if (typeof p.gi === "boolean") out.gi = p.gi;
  if (typeof p.noGi === "boolean") out.noGi = p.noGi;
  if (typeof p.onboardingDone === "boolean") out.onboardingDone = p.onboardingDone;
  if (VALID_GOALS.has(p.goal as string)) out.goal = p.goal as StyleProfile["goal"];
  if (p.frequency === 1 || p.frequency === 2 || p.frequency === 3 || p.frequency === 4) {
    out.frequency = p.frequency;
  }
  if (Array.isArray(p.trainingDays)) {
    const days = [...new Set(p.trainingDays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (days.length) out.trainingDays = days;
  }
  if (Array.isArray(p.preferredStyles)) {
    const styles = p.preferredStyles
      .filter((s): s is string => typeof s === "string" && /^[a-z_]{2,24}$/.test(s))
      .slice(0, 10);
    out.preferredStyles = styles as StyleProfile["preferredStyles"];
  }
  if (Array.isArray(p.pauses)) {
    out.pauses = p.pauses
      .filter((x): x is { from: string; until?: string; to?: string } => {
        if (!x || typeof x !== "object") return false;
        const r = x as Record<string, unknown>;
        return typeof r.from === "string" && ISO_DATE.test(r.from);
      })
      .slice(0, 50)
      .map((x) => ({
        from: x.from,
        ...(typeof x.until === "string" && ISO_DATE.test(x.until) ? { until: x.until } : {}),
        ...(typeof x.to === "string" && ISO_DATE.test(x.to) ? { to: x.to } : {}),
      }));
  }
  if (typeof p.startedAt === "string" && p.startedAt.length <= 40) out.startedAt = p.startedAt;
  if (typeof p.onboardedAt === "string" && p.onboardedAt.length <= 40) out.onboardedAt = p.onboardedAt;
  return out;
}

export function extractSyncableProfile(profile: StyleProfile): Partial<SyncableProfile> {
  return sanitizeProfile(profile);
}

// === СТРАТЕГИИ СЛИЯНИЯ (облако + локальное, локальное имеет приоритет по ключу/id) ===

export function mergeProgress(remote: ProgressMap, local: ProgressMap): ProgressMap {
  return { ...remote, ...local };
}

export function mergeNotes(remote: NotesMap, local: NotesMap): NotesMap {
  return { ...remote, ...local };
}

export function mergeFavorites(remote: FavoritesMap, local: FavoritesMap): FavoritesMap {
  return { ...remote, ...local };
}

export function mergeDiary(remote: DiaryEntry[], local: DiaryEntry[]): DiaryEntry[] {
  const byId = new Map<string, DiaryEntry>();
  for (const e of remote) byId.set(e.id, e);
  for (const e of local) byId.set(e.id, e); // локальная версия важнее при совпадении id
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function mergeProfile(remote: Partial<SyncableProfile>, local: StyleProfile): StyleProfile {
  // Если локальный онбординг ещё не пройден, а в облаке уже есть готовый профиль — восстанавливаем облачный
  if (!local.onboardingDone && remote.onboardingDone) {
    return { ...local, ...remote };
  }
  // Иначе дополняем только отсутствующие локально поля
  return {
    ...local,
    ...(local.goal == null && remote.goal ? { goal: remote.goal } : {}),
    ...(local.frequency == null && remote.frequency ? { frequency: remote.frequency } : {}),
    ...(local.startedAt == null && remote.startedAt ? { startedAt: remote.startedAt } : {}),
    ...(local.onboardedAt == null && remote.onboardedAt ? { onboardedAt: remote.onboardedAt } : {}),
    ...(!local.preferredStyles?.length && remote.preferredStyles?.length
      ? { preferredStyles: remote.preferredStyles }
      : {}),
    ...(!local.pauses?.length && remote.pauses?.length ? { pauses: remote.pauses } : {}),
  };
}

// === КЛИЕНТСКИЕ ЗАПРОСЫ К /api/tg-sync ===

async function postTgSync<T>(body: Record<string, unknown>, timeoutMs = 4000): Promise<T | null> {
  if (typeof window === "undefined") return null;
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? window.setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch("/api/tg-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl?.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    if (timer != null) window.clearTimeout(timer);
  }
}

export async function pullTgState(initData: string): Promise<TgSyncState | null> {
  const res = await postTgSync<{ state: TgSyncState | null }>({ initData, action: "pull" });
  if (!res || !res.state) return null;
  return {
    progress: sanitizeProgress(res.state.progress),
    diary: sanitizeDiary(res.state.diary),
    notes: sanitizeNotes(res.state.notes),
    favorites: sanitizeFavorites(res.state.favorites),
    profile: sanitizeProfile(res.state.profile),
    updatedAt: res.state.updatedAt,
  };
}

export async function pushTgState(initData: string, patch: TgSyncPatch): Promise<boolean> {
  const res = await postTgSync<{ ok?: boolean }>({ initData, action: "push", patch });
  return res?.ok === true;
}
