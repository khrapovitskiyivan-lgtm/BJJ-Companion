import { getTelegram, isTelegram } from "../telegram";
import { STYLE_META } from "./constants";
import { STAT_META, ARCHETYPE_STATS } from "./stats";
import type { StyleScore } from "./styleProfile";
import type { Frequency } from "./types";

// Шеринг в Telegram: текстовые карточки (стиль, итог недели) через штатный
// выбор чата t.me/share/url (Bot API 6.1+, инлайн-режим бота не нужен).
// В браузере Web Share API, фоллбэк — копирование в буфер.
// Содержимое дневника (техники, заметки) в текст не попадает.

export const BOT_LINK = "https://t.me/companionminiapp_bot";
// Deep-link, открывающий Main Mini App напрямую у получателя (не чат бота).
// startapp -> start_param внутри приложения; параметр 'invite' пока маркерный,
// безопасный реферальный код придёт в Шаге Б (без device_id в ссылке).
export const INVITE_LINK = `${BOT_LINK}?startapp=invite`;

// Личная ссылка-приглашение партнёра: код вместо device_id.
export function buildInviteLink(code: string): string {
  return `${BOT_LINK}?startapp=${encodeURIComponent(code)}`;
}

// Ссылка на карточку техники: открывает приложение сразу на ней (посты канала тренера).
// Формат t<id>: не пересекается с кодами приглашений (8 символов A-Z0-9).
export function buildTechniqueLink(id: number): string {
  return `${BOT_LINK}?startapp=t${id}`;
}

export function techniqueFromStartParam(param: string | null): number | null {
  const m = param?.match(/^t(\d{1,4})$/);
  return m ? Number(m[1]) : null;
}

// Маркер техники, открытой по диплинку (?startapp=t<id>), для телеметрии technique_view.
let pendingDeepLinkTechId: number | null = null;

export function markDeepLinkTech(id: number): void {
  pendingDeepLinkTechId = id;
}

export function consumeDeepLinkTech(id: number): boolean {
  if (pendingDeepLinkTechId === id) {
    pendingDeepLinkTechId = null;
    return true;
  }
  return false;
}

// Текст карточки стиля: топ-архетип + прогресс
export function buildStyleShare(top: StyleScore, doneCount: number, total: number): string {
  const stat = STAT_META[ARCHETYPE_STATS[top.style].primary].ru;
  return (
    `Мой стиль в BJJ: ${STYLE_META[top.style].ru} (${top.pct}% игры), ` +
    `ключевой стат: ${stat}. Изучено ${doneCount} из ${total} техник. Определи свой:`
  );
}

// Текст итога недели: с частотой — план и серия, без — просто счёт
export function buildWeekShare(done: number, quota: Frequency | undefined, weekStreak: number): string {
  if (!quota) {
    return `Тренировок BJJ на этой неделе: ${done}. Веду дневник тут:`;
  }
  const base = done >= quota ? `Неделя в плане: ${done} из ${quota} тренировок` : `Неделя: ${done} из ${quota} тренировок`;
  const streak = weekStreak > 1 ? `, серия ${weekStreak} нед. подряд` : "";
  return `${base}${streak}. Веду дневник BJJ тут:`;
}

// Отправка: Telegram — выбор чата, браузер — Web Share, фоллбэк — буфер.
// Возвращает "tg" | "share" | "copied" | null (для тоста «Скопировано»).
// link — что вшить в сообщение (по умолчанию общий INVITE_LINK; для приглашения
// партнёра передаётся личная ссылка с кодом).
export async function shareText(
  text: string,
  link: string = INVITE_LINK,
): Promise<"tg" | "share" | "copied" | null> {
  if (typeof window === "undefined") return null;
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  const tg = getTelegram();
  if (isTelegram() && tg?.openTelegramLink) {
    try {
      tg.openTelegramLink(url);
      return "tg";
    } catch {
      /* дальше по фоллбэкам */
    }
  }
  const full = `${text} ${link}`;
  if (navigator.share) {
    try {
      await navigator.share({ text: full });
      return "share";
    } catch {
      return null; // пользователь закрыл системный диалог — не считаем ошибкой
    }
  }
  try {
    await navigator.clipboard.writeText(full);
    return "copied";
  } catch {
    return null;
  }
}
