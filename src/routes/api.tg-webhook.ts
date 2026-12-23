import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { handleChannelPost, type TgChannelPost } from "@/lib/channelBot";
import { TECHNIQUES, TECH_BY_ID } from "@/lib/bjj/data";
import { buildChannelIndex, matchCaption, type ChannelIndex } from "@/lib/bjj/channelTag";
import { nextQuickLogWeek } from "@/lib/bjj/tgRemind";
import type { DiaryEntry, PausePeriod, Technique } from "@/lib/bjj/types";

// Вебхук Telegram-бота:
// - команды /start, /help, /about, /train, /diary, /guide, /mute, /unmute, /pause, /resume
// - свободный текстовый поиск приёма или контрдействия прямо в чате
// - callback_query для 1-тап отметки тренировки из вечерних напоминаний
// - channel_post / edited_channel_post канала тренера (@myownbjj)

const APP_URL = "https://bjj-companionkhr.vercel.app";
// ?v=N сбрасывает кэш Telegram при обновлении PDF-инструкции (scripts/build-guide.mjs)
const GUIDE_URL = APP_URL + "/BJJ-Companion-guide.pdf?v=14";
const MSK_MS = 3 * 60 * 60 * 1000;
const TOTAL_TECHS = TECHNIQUES.length;

let channelIdx: ChannelIndex | null = null;

function todayMskIso(): string {
  return new Date(Date.now() + MSK_MS).toISOString().slice(0, 10);
}

function secretMatches(got: string | null, expected: string): boolean {
  if (!got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const COMMANDS_HINT = [
  "Команды:",
  "/help - как пользоваться",
  "/about - что это за приложение",
  "/train - готовая отработка",
  "/diary - отметить тренировку",
  "/guide - инструкция (PDF)",
  "/pause, /resume - пауза (отпуск, травма)",
  "/mute, /unmute - выключить или включить напоминания",
  "",
  "А ещё можешь просто написать название приёма (например, «кимура» или «нислайс») - пришлю разбор и контры.",
].join("\n");

const WELCOME = [
  "Привет! Это BJJ Companion - ежедневник для бразильского джиу-джитсу.",
  "",
  `Отмечай тренировки в дневнике, смотри свой стиль и прогресс, разбирай ситуации и контры, получай рекомендации, что учить дальше. База: ${TOTAL_TECHS} приёмов и позиций от белого до коричневого пояса, видео-разборы из @myownbjj и автоматическая синхронизация по Telegram.`,
  "",
  COMMANDS_HINT,
  "",
  "Открой приложение кнопкой ниже или через кнопку меню в этом чате.",
].join("\n");

const HELP = [
  "Как пользоваться:",
  "",
  "Дневник - отмечай каждую тренировку (можно в 1 тап прямо из напоминания): календарь покажет план недели и серию недель в плане.",
  "Отработка - готовый комплекс по профилю или по дневнику, с таймером и звуком, плюс сценарии спарринга.",
  "Техники - вкладка «Старт» для белого пояса, библиотека с видео из @myownbjj, вертикальная карта связей, «Что если» (позиции и «Против приёма») и словарь.",
  "Моя игра - стиль, характеристики, прогресс по поясам, партнёры по залу и автоматическая облачная синхронизация.",
  "",
  "Напоминания: приходят мягко (не чаще 2 раз в неделю и минимум через день, по твоим тренировочным дням) плюс короткий итог в воскресенье. Выключить: /mute, включить: /unmute.",
  "Уезжаешь или травма? Поставь паузу: /pause - план и серия замрут, бот замолчит. Снять: /resume.",
  "",
  COMMANDS_HINT,
].join("\n");

const ABOUT = [
  "BJJ Companion - не справочник, а ежедневник для бразильского джиу-джитсу.",
  "",
  `Логируешь тренировки - приложение видит твой стиль, считает план и подсказывает, что учить и что повторить. ${TOTAL_TECHS} приёмов и позиций от белого до коричневого пояса, разбор ситуаций и контрдействий, готовые отработки с таймером и видео тренера.`,
  "",
  "Бесплатно, работает прямо в Telegram, прогресс синхронизируется автоматически.",
].join("\n");

// Кнопка открытия приложения (web_app-кнопки работают в личке с ботом)
const appButton = (label: string, path = "") => ({
  inline_keyboard: [[{ text: label, web_app: { url: APP_URL + path } }]],
});

const REPLIES: Record<string, { text: string; reply_markup: unknown }> = {
  "/start": { text: WELCOME, reply_markup: appButton("Открыть BJJ Companion") },
  "/help": { text: HELP, reply_markup: appButton("Открыть BJJ Companion") },
  "/about": { text: ABOUT, reply_markup: appButton("Открыть BJJ Companion") },
  "/train": {
    text: "Готовая отработка уже собрана - открой и жми Старт.",
    reply_markup: appButton("Открыть отработку", "/workout"),
  },
  "/diary": {
    text: "Отметь сегодняшнюю тренировку - календарь и план обновятся сами.",
    reply_markup: appButton("Записать тренировку", "/diary?add=true"),
  },
};

interface TgCallbackQuery {
  id: string;
  from?: { id?: number };
  data?: string;
  message?: { message_id?: number; chat?: { id?: number; type?: string }; text?: string };
}

interface TgUpdate {
  message?: { chat?: { id?: number; type?: string }; text?: string };
  callback_query?: TgCallbackQuery;
  channel_post?: TgChannelPost;
  edited_channel_post?: TgChannelPost;
}

function supaConfig() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return {
    url,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
  };
}

async function tgCall(token: string, method: string, body: Record<string, unknown>): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  }).catch((err) => console.error(`[tg-webhook] ${method} error:`, err));
}

async function sendGuide(chatId: number, token: string, caption: string): Promise<void> {
  await tgCall(token, "sendDocument", { chat_id: chatId, document: GUIDE_URL, caption });
}

async function setMuted(chatId: number, muted: boolean): Promise<boolean> {
  const cfg = supaConfig();
  if (!cfg) return false;
  try {
    const r = await fetch(`${cfg.url}/rest/v1/rpc/bjj_tg_set_muted`, {
      method: "POST",
      headers: cfg.headers,
      body: JSON.stringify({ p_tg: chatId, p_muted: muted }),
      signal: AbortSignal.timeout(5000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

const MUTE_REPLIES: Record<string, { ok: string; fail: string; muted: boolean }> = {
  "/mute": {
    muted: true,
    ok: "Напоминания выключены. Включить обратно: /unmute",
    fail: "Не получилось выключить напоминания, попробуй позже.",
  },
  "/unmute": {
    muted: false,
    ok: "Напоминания включены: пишу мягко (не чаще 2 раз в неделю по твоим дням) и подвожу итог в воскресенье.",
    fail: "Не получилось включить напоминания, попробуй позже.",
  },
};

// Синхронизация паузы между bjj_tg_chats и bjj_tg_state.profile_data.pauses,
// чтобы открытие Mini App не перезатирало паузу, поставленную в боте.
async function syncPauseToTgState(chatId: number, paused: boolean): Promise<void> {
  const cfg = supaConfig();
  if (!cfg) return;
  try {
    const r = await fetch(
      `${cfg.url}/rest/v1/bjj_tg_state?tg_user_id=eq.${chatId}&select=profile_data`,
      { headers: cfg.headers, signal: AbortSignal.timeout(5000) },
    );
    if (!r.ok) return;
    const rows = (await r.json().catch(() => [])) as { profile_data?: Record<string, unknown> }[];
    if (!rows.length) return;
    const prof = { ...(rows[0].profile_data ?? {}) };
    const pauses: PausePeriod[] = Array.isArray(prof.pauses) ? [...(prof.pauses as PausePeriod[])] : [];
    const today = todayMskIso();
    if (paused) {
      const hasOpen = pauses.some((p) => !p.to);
      if (!hasOpen) pauses.push({ from: today });
    } else {
      for (let i = 0; i < pauses.length; i++) {
        if (!pauses[i].to) pauses[i] = { ...pauses[i], to: today };
      }
    }
    prof.pauses = pauses;
    await fetch(`${cfg.url}/rest/v1/bjj_tg_state?tg_user_id=eq.${chatId}`, {
      method: "PATCH",
      headers: { ...cfg.headers, Prefer: "return=minimal" },
      body: JSON.stringify({ profile_data: prof, updated_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    console.error("[tg-webhook] syncPauseToTgState failed:", err);
  }
}

async function setPause(chatId: number, until: string | null): Promise<boolean> {
  const cfg = supaConfig();
  if (!cfg) return false;
  try {
    const r = await fetch(`${cfg.url}/rest/v1/rpc/bjj_tg_set_pause`, {
      method: "POST",
      headers: cfg.headers,
      body: JSON.stringify({ p_tg: chatId, p_until: until }),
      signal: AbortSignal.timeout(5000),
    });
    await syncPauseToTgState(chatId, until !== null);
    return r.ok;
  } catch {
    return false;
  }
}

const PAUSE_REPLIES: Record<string, { until: string | null; ok: string; fail: string }> = {
  "/pause": {
    until: "2099-12-31",
    ok: "Поставил на паузу. Напоминания молчат, план и серия заморожены (в приложении тоже синхронизируется). Вернёшься - сними: /resume.",
    fail: "Не получилось поставить паузу, попробуй позже.",
  },
  "/resume": {
    until: null,
    ok: "С возвращением! Пауза снята, напоминания снова активны.",
    fail: "Не получилось снять паузу, попробуй позже.",
  },
};

// 1-тап запись тренировки из вечернего пуша в bjj_tg_state.diary_data + bjj_tg_chats
async function quickLogTraining(chatId: number): Promise<{ ok: boolean; alreadyLogged?: boolean }> {
  const cfg = supaConfig();
  if (!cfg) return { ok: false };
  const today = todayMskIso();
  try {
    const stateRes = await fetch(
      `${cfg.url}/rest/v1/bjj_tg_state?tg_user_id=eq.${chatId}&select=diary_data`,
      { headers: cfg.headers, signal: AbortSignal.timeout(5000) },
    );
    const rows = stateRes.ok
      ? ((await stateRes.json().catch(() => [])) as { diary_data?: DiaryEntry[] }[])
      : [];
    const existing = Array.isArray(rows[0]?.diary_data) ? rows[0].diary_data : [];
    const alreadyLogged = existing.some((e) => e.date === today);

    const chatRes = await fetch(
      `${cfg.url}/rest/v1/bjj_tg_chats?tg_user_id=eq.${chatId}&select=week_done,week_start,device_id`,
      { headers: cfg.headers, signal: AbortSignal.timeout(5000) },
    );
    const chatRows = chatRes.ok
      ? ((await chatRes.json().catch(() => [])) as {
          week_done?: number;
          week_start?: string | null;
          device_id?: string | null;
        }[])
      : [];

    if (!alreadyLogged) {
      const entry: DiaryEntry = {
        id: `${today}-bot-${Date.now().toString(36)}`,
        date: today,
        techniqueIds: [],
        note: "Отмечено в 1 тап через бота",
      };
      const nextDiary = [entry, ...existing];
      const stateWriteRes =
        rows.length > 0
          ? await fetch(`${cfg.url}/rest/v1/bjj_tg_state?tg_user_id=eq.${chatId}`, {
              method: "PATCH",
              headers: { ...cfg.headers, Prefer: "return=minimal" },
              body: JSON.stringify({ diary_data: nextDiary, updated_at: new Date().toISOString() }),
              signal: AbortSignal.timeout(5000),
            })
          : await fetch(`${cfg.url}/rest/v1/bjj_tg_state`, {
              method: "POST",
              headers: { ...cfg.headers, Prefer: "return=minimal" },
              body: JSON.stringify({
                tg_user_id: chatId,
                diary_data: nextDiary,
                updated_at: new Date().toISOString(),
              }),
              signal: AbortSignal.timeout(5000),
            });
      if (!stateWriteRes.ok) {
        console.error("[tg-webhook] quickLogTraining bjj_tg_state write failed:", stateWriteRes.status);
        return { ok: false };
      }

      // Обновляем week_start и week_done в bjj_tg_chats (UTC-безопасно по понедельнику)
      const wk = nextQuickLogWeek(chatRows[0]?.week_start, chatRows[0]?.week_done, today);
      const chatWriteRes = await fetch(`${cfg.url}/rest/v1/bjj_tg_chats?tg_user_id=eq.${chatId}`, {
        method: "PATCH",
        headers: { ...cfg.headers, Prefer: "return=minimal" },
        body: JSON.stringify({
          last_entry: today,
          week_start: wk.week_start,
          week_done: wk.week_done,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!chatWriteRes.ok) {
        console.error("[tg-webhook] quickLogTraining bjj_tg_chats patch failed:", chatWriteRes.status);
      }
    }

    // Анонимное событие 1-тап записи в телеметрию (fire-and-forget)
    const devId = chatRows[0]?.device_id;
    if (devId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(devId)) {
      try {
        await fetch(`${cfg.url}/rest/v1/rpc/bjj_track`, {
          method: "POST",
          headers: cfg.headers,
          body: JSON.stringify({
            p_device: devId,
            p_event: "quick_log_bot",
            p_detail: alreadyLogged ? "dup" : "ok",
          }),
          signal: AbortSignal.timeout(3000),
        });
      } catch {
        // сбой телеметрии не мешает записи тренировки
      }
    }
    return { ok: true, alreadyLogged };
  } catch (err) {
    console.error("[tg-webhook] quickLogTraining error:", err);
    return { ok: false };
  }
}

// Поиск 1-3 техник по произвольному сообщению в чате бота
function searchTechniquesForChat(raw: string): Technique[] {
  const q = raw.trim().toLowerCase().replace(/ё/g, "е");
  if (q.length < 2) return [];
  const scored: { tech: Technique; score: number }[] = [];
  const seen = new Set<number>();

  // 1) Прямой и алиасный поиск
  for (const t of TECHNIQUES) {
    const ru = t.nameRu.toLowerCase().replace(/ё/g, "е");
    const en = t.nameEn.toLowerCase();
    const lb = t.label.toLowerCase().replace(/ё/g, "е");
    const als = (t.aliases ?? []).map((a) => a.toLowerCase().replace(/ё/g, "е"));
    let score = 0;
    if (ru === q || lb === q || en === q || als.includes(q)) score = 100;
    else if (ru.startsWith(q) || lb.startsWith(q) || als.some((a) => a.startsWith(q))) score = 70;
    else if (ru.includes(q) || lb.includes(q) || en.includes(q) || als.some((a) => a.includes(q))) score = 40;
    if (score > 0) {
      scored.push({ tech: t, score });
      seen.add(t.id);
    }
  }

  // 2) Фоллбэк через стемминг channelTag (понимает «кимуру», «как уйти из маунта» и т.п.)
  if (scored.length < 3) {
    channelIdx ??= buildChannelIndex(TECHNIQUES);
    const m = matchCaption(raw, channelIdx);
    for (const id of m.ids) {
      if (!seen.has(id) && TECH_BY_ID[id]) {
        scored.push({ tech: TECH_BY_ID[id], score: 30 });
        seen.add(id);
      }
    }
  }

  scored.sort((a, b) => b.score - a.score || a.tech.difficulty - b.tech.difficulty || a.tech.id - b.tech.id);
  return scored.slice(0, 3).map((s) => s.tech);
}

export const Route = createFileRoute("/api/tg-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
        // без секрета не принимаем ничего: иначе любой шлёт поддельные апдейты
        if (!token || !secret) return new Response("not configured", { status: 503 });
        if (!secretMatches(request.headers.get("x-telegram-bot-api-secret-token"), secret)) {
          return new Response("forbidden", { status: 403 });
        }
        try {
          const update = (await request.json()) as TgUpdate;

          // 1) Посты канала тренера
          const post = update.channel_post ?? update.edited_channel_post;
          if (post) {
            await handleChannelPost(post, token);
            return new Response("ok");
          }

          // 2) Нажатия inline-кнопок (1-тап отметка тренировки / отдых)
          const cb = update.callback_query;
          if (cb?.id && cb.from?.id) {
            const chatId = cb.message?.chat?.id ?? cb.from.id;
            const msgId = cb.message?.message_id;
            if (cb.data === "quick_log") {
              const res = await quickLogTraining(cb.from.id);
              const toast = !res.ok
                ? "Не удалось записать, попробуй открыть дневник."
                : res.alreadyLogged
                  ? "Сегодняшняя тренировка уже отмечена!"
                  : "Записано! Тренировка за сегодня в дневнике.";
              await tgCall(token, "answerCallbackQuery", { callback_query_id: cb.id, text: toast });
              if (res.ok && msgId) {
                await tgCall(token, "editMessageText", {
                  chat_id: chatId,
                  message_id: msgId,
                  text: res.alreadyLogged
                    ? "Сегодняшняя тренировка уже есть в дневнике. Можно дописать техники или заметки:"
                    : "Отмечено! Тренировка за сегодня добавлена в дневник. При желании допиши техники:",
                  reply_markup: appButton("Открыть дневник", "/diary"),
                });
              }
            } else if (cb.data === "skip_today") {
              await tgCall(token, "answerCallbackQuery", {
                callback_query_id: cb.id,
                text: "Хорошего отдыха! Увидимся на следующей тренировке.",
              });
              if (msgId) {
                await tgCall(token, "editMessageReplyMarkup", {
                  chat_id: chatId,
                  message_id: msgId,
                  reply_markup: { inline_keyboard: [] },
                });
              }
            } else {
              await tgCall(token, "answerCallbackQuery", { callback_query_id: cb.id });
            }
            return Response.json({ ok: true });
          }

          // 3) Личные сообщения (только private-чаты)
          if (update.message?.chat?.type && update.message.chat.type !== "private") {
            return Response.json({ ok: true });
          }
          const chatId = update.message?.chat?.id;
          const text = (update.message?.text ?? "").trim();
          if (!chatId || !text) return Response.json({ ok: true });

          const command = text.startsWith("/") ? text.split(/[\s@]/, 1)[0].toLowerCase() : "";
          const muteCmd = MUTE_REPLIES[command];
          const reply = REPLIES[command];

          if (muteCmd) {
            const ok = await setMuted(chatId, muteCmd.muted);
            await tgCall(token, "sendMessage", { chat_id: chatId, text: ok ? muteCmd.ok : muteCmd.fail });
          } else if (PAUSE_REPLIES[command]) {
            const pc = PAUSE_REPLIES[command];
            const ok = await setPause(chatId, pc.until);
            await tgCall(token, "sendMessage", { chat_id: chatId, text: ok ? pc.ok : pc.fail });
          } else if (command === "/guide") {
            await sendGuide(chatId, token, "Инструкция: как пользоваться BJJ Companion.");
          } else if (reply) {
            await tgCall(token, "sendMessage", {
              chat_id: chatId,
              text: reply.text,
              reply_markup: reply.reply_markup,
            });
            if (command === "/start") {
              await sendGuide(chatId, token, "Подробная инструкция по приложению.");
            }
          } else if (command) {
            // Неизвестная команда -> подсказка вместо молчания
            await tgCall(token, "sendMessage", {
              chat_id: chatId,
              text: `Не знаю команду ${command}.\n\n${COMMANDS_HINT}`,
              reply_markup: appButton("Открыть BJJ Companion"),
            });
          } else {
            // Свободный текстовый запрос -> быстрый поиск приёма и контрдействий
            const hits = searchTechniquesForChat(text);
            if (hits.length > 0) {
              const keyboard: { text: string; web_app: { url: string } }[][] = [];
              for (const t of hits) {
                const row: { text: string; web_app: { url: string } }[] = [
                  { text: t.nameRu, web_app: { url: `${APP_URL}/technique/${t.id}` } },
                ];
                if (t.hasCounters || (t.counters && t.counters.length > 0)) {
                  row.push({ text: "Контры", web_app: { url: `${APP_URL}/situations?mode=vs&t=${t.id}` } });
                }
                keyboard.push(row);
              }
              await tgCall(token, "sendMessage", {
                chat_id: chatId,
                text: `Нашёл по запросу «${text.slice(0, 40)}»:`,
                reply_markup: { inline_keyboard: keyboard },
              });
            } else {
              await tgCall(token, "sendMessage", {
                chat_id: chatId,
                text: `По запросу «${text.slice(0, 40)}» точного совпадения нет. Открой библиотеку или поиск по описанию в приложении:`,
                reply_markup: {
                  inline_keyboard: [
                    [{ text: "Найти в библиотеке", web_app: { url: `${APP_URL}/library` } }],
                    [{ text: "Разбор «Что если»", web_app: { url: `${APP_URL}/situations` } }],
                  ],
                },
              });
            }
          }
        } catch (err) {
          console.error("[tg-webhook] unhandled error:", err);
        }
        return Response.json({ ok: true });
      },
    },
  },
});
