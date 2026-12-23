import type { DiaryEntry } from "./types";
import { dayKey, trainedByDate } from "./plan";

// Напоминания бота: чистая логика, общая для клиента (отчёт недели) и крона
// (решение «слать или молчать»). Модель недели: тренировочные дни Пн-Сб,
// воскресенье всегда выходной (последняя тренировка недели — суббота утро).
// Пн-Пт вечером напоминаем, только когда «план горит»; сб — тишина;
// вс — итог недели. Все даты параметрами: тестируемость и SSR-безопасность.

// Понедельник недели данной даты (локальное время)
export function weekMonday(d: Date): Date {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  return t;
}

// Отчёт недели для bjj_tg_report: тренировочные дни текущей недели и последняя запись
export function weekReport(
  entries: DiaryEntry[],
  now: Date,
): { weekStart: string; weekDone: number; lastEntry: string | null } {
  const monday = weekMonday(now);
  const trained = trainedByDate(entries);
  let done = 0;
  const c = new Date(monday);
  for (let i = 0; i < 7; i++) {
    if (trained.has(dayKey(c))) done++;
    c.setDate(c.getDate() + 1);
  }
  let last: string | null = null;
  for (const e of entries) if (!last || e.date > last) last = e.date;
  return { weekStart: dayKey(monday), weekDone: done, lastEntry: last };
}

// Строка bjj_tg_chats (снейк-кейс как в Postgres)
export interface TgChatRow {
  tg_user_id: number;
  frequency: number | null;
  week_start: string | null;
  week_done: number;
  last_entry: string | null;
  training_days: number[] | null; // 0=Пн..6=Вс; null/пусто = дефолт Пн-Сб
  muted: boolean;
  last_ping: string | null;
  soft_ping_week: string | null; // понедельник недели последнего мягкого нуджа
  soft_ping_count: number; // сколько мягких нуджей на этой неделе
  paused_until: string | null; // пауза тренировок: молчим, пока todayIso <= paused_until (null = не на паузе)
  updated_at: string;
}

export type CronDecision =
  | { kind: "none" }
  | { kind: "remind" | "recap" | "soft"; text: string };

export const EVENING_CAP = 2; // макс вечерних нуджей (remind + soft) в неделю
const MIN_GAP_DAYS = 2; // не пингуем два вечера подряд (минимум через день)
const STALE_DAYS = 14; // 14 дней не открывал приложение - отступаем, не спамим
const SOFT_TEXT =
  "Была тренировка сегодня? Отметь в дневнике за пару тапов, чтобы не забыть. Отключить: /mute";

function dayWord(n: number): string {
  if (n === 1) return "день";
  if (n >= 2 && n <= 4) return "дня";
  return "дней";
}

// Решение по одному чату. dow: 1=Пн..7=Вс (по МСК), mondayIso - понедельник текущей недели.
// Тренировочные дни - из row.training_days (0=Пн..6=Вс); пусто/null = дефолт Пн-Сб.
export function decide(row: TgChatRow, todayIso: string, dow: number, mondayIso: string): CronDecision {
  if (row.muted || !row.frequency) return { kind: "none" };
  if (row.paused_until && todayIso <= row.paused_until) return { kind: "none" }; // на паузе - молчим
  if (row.last_ping === todayIso) return { kind: "none" }; // не чаще раза в день
  // Тем, кто ещё ни разу не записывал тренировку, напоминания не шлём (защита от мьюта при первом заходе)
  if (!row.last_entry) return { kind: "none" };

  // 14 дней не открывал приложение - ушёл, не спамим
  const staleMs = Date.parse(todayIso) - Date.parse(row.updated_at);
  if (Number.isNaN(staleMs) || staleMs > STALE_DAYS * 86_400_000) return { kind: "none" };

  // Счётчик недели актуален, только если приложение открывали на этой неделе
  const fresh = row.week_start === mondayIso;
  const done = fresh ? row.week_done : 0;
  const quota = row.frequency;

  const days = row.training_days && row.training_days.length ? row.training_days : [0, 1, 2, 3, 4, 5];
  const set = new Set(days);
  const d0 = dow - 1; // 0=Пн..6=Вс

  // Воскресенье: итог недели (конец календарной недели)
  if (d0 === 6) {
    if (!fresh) return { kind: "none" }; // неактивная неделя - нечего подводить
    const text =
      done >= quota
        ? `Неделя закрыта: ${done} из ${quota}. Открой «Сегодня» на 3 минуты и повтори, что показывали.`
        : `На этой неделе ${done} из ${quota}. Открой «Сегодня» на 3 минуты и повтори перед новой неделей.`;
    return { kind: "recap", text };
  }

  // Не тренировочный день - молчим
  if (!set.has(d0)) return { kind: "none" };

  // Пауза между вечерними пингами: не пишем два дня подряд
  if (row.last_ping) {
    const gapMs = Date.parse(todayIso) - Date.parse(row.last_ping);
    if (!Number.isNaN(gapMs) && gapMs < MIN_GAP_DAYS * 86_400_000) return { kind: "none" };
  }

  // Оставшиеся тренировочные дни строго после сегодня (до вс включительно)
  let after = 0;
  for (let d = d0 + 1; d <= 6; d++) if (set.has(d)) after++;
  // Сегодня последний тренировочный день недели - к вечеру окно прошло, молчим
  if (after === 0) return { kind: "none" };

  // Горит, когда будущих тренировочных дней уже не хватает на недостающие тренировки
  const need = quota - done;
  if (need <= 0) return { kind: "none" };
  if (row.last_entry === todayIso) return { kind: "none" }; // сегодня уже отметился
  // Общий недельный кап вечерних нуджей (remind + soft = 2/нед)
  const usedThisWeek = row.soft_ping_week === mondayIso ? row.soft_ping_count : 0;
  if (usedThisWeek >= EVENING_CAP) return { kind: "none" };
  if (need < after) {
    // План не горит: мягкий вечерний нудж
    return { kind: "soft", text: SOFT_TEXT };
  }
  const text = `На этой неделе ${done} из ${quota}, впереди ещё ${after} ${dayWord(after)}. Если тренировался, отметь в два тапа. Отключить: /mute`;
  return { kind: "remind", text };
}

// Вычисление актуальной пары (week_start, week_done) для 1-тап отметки из бота:
// UTC-безопасно по строке YYYY-MM-DD, чтобы новая неделя сбрасывала счётчик до 1.
export function nextQuickLogWeek(
  prevWeekStart: string | null | undefined,
  prevDone: number | null | undefined,
  todayIso: string,
): { week_start: string; week_done: number } {
  const [y, m, d] = todayIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  const mondayIso = dt.toISOString().slice(0, 10);
  if (prevWeekStart === mondayIso) {
    return { week_start: mondayIso, week_done: Math.max(0, prevDone ?? 0) + 1 };
  }
  return { week_start: mondayIso, week_done: 1 };
}

export const CATALOG_MIN_TECHS = 3; // мин. отмеченных техник (in_progress/done) для каталогизатора
export const CATALOG_COOLDOWN_DAYS = 10; // не чаще 1 раза в 10 дней
export const CATALOG_STALE_DAYS = 45; // после 45 дней неактивности молчим

// Разрешение на редкий контентный пуш по свежему видео @myownbjj для тех,
// кто отмечает техники в каталоге, но ещё не ведёт дневник (last_entry === null).
export function canSendCatalogVideo(
  row: TgChatRow,
  markedTechCount: number,
  todayIso: string,
): boolean {
  if (row.muted) return false;
  if (row.paused_until && todayIso <= row.paused_until) return false;
  if (row.last_entry) return false;
  if (markedTechCount < CATALOG_MIN_TECHS) return false;

  const todayMs = Date.parse(todayIso);
  const staleMs = todayMs - Date.parse(row.updated_at);
  if (Number.isNaN(staleMs) || staleMs > CATALOG_STALE_DAYS * 86_400_000) return false;

  if (row.last_ping) {
    const gapMs = todayMs - Date.parse(row.last_ping);
    if (!Number.isNaN(gapMs) && gapMs < CATALOG_COOLDOWN_DAYS * 86_400_000) return false;
  }
  return true;
}

export const CATALOG_NUDGE_MIN_DAYS = 3; // ждём 3 дня после отметки техник
export const CATALOG_NUDGE_MAX_DAYS = 30; // не тревожим тех, кто пропал > 30 дней

// Одноразовый бережный триггер для тех, кто отмечает техники, но ещё ни разу
// не записал тренировку (last_entry === null) и ни разу не получал пуш (last_ping === null).
// Жёсткий кап 1 раз без SQL-миграции.
export function canSendCatalogFirstNudge(
  row: TgChatRow,
  markedTechCount: number,
  todayIso: string,
): boolean {
  if (row.muted) return false;
  if (row.paused_until && todayIso <= row.paused_until) return false;
  if (row.last_entry) return false;
  if (row.last_ping) return false;
  if (markedTechCount < 1) return false;
  const gapMs = Date.parse(todayIso) - Date.parse(row.updated_at);
  if (Number.isNaN(gapMs)) return false;
  const gapDays = gapMs / 86_400_000;
  return gapDays >= CATALOG_NUDGE_MIN_DAYS && gapDays <= CATALOG_NUDGE_MAX_DAYS;
}
