import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { handleChannelPost, type TgChannelPost } from "@/lib/channelBot";

function secretMatches(got: string | null, expected: string): boolean {
  if (!got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Вебхук Telegram-бота (@companionminiapp_bot): вступительное сообщение на /start.
// Токен и секрет живут в env БЕЗ префикса VITE_ — на сервере, в бандл не попадают.
// Настройка: setWebhook на https://bjj-companionkhr.vercel.app/api/tg-webhook
// с secret_token; чужие запросы отсекаются по заголовку.

const APP_URL = "https://bjj-companionkhr.vercel.app";
// PDF-инструкция лежит в public/ и отдаётся Vercel по URL; бот шлёт её sendDocument
const GUIDE_URL = APP_URL + "/BJJ-Companion-guide.pdf?v=12";

const COMMANDS_HINT = [
  "Команды:",
  "/help — как пользоваться",
  "/about — что это за приложение",
  "/train — готовая отработка",
  "/diary — отметить тренировку",
  "/guide — инструкция (файл)",
  "/mute — выключить напоминания",
  "/pause — пауза (уехал, травма, перерыв)",
].join("\n");

const WELCOME = [
  "Привет! Это BJJ Companion — ежедневник для бразильского джиу-джитсу.",
  "",
  "Отмечай тренировки в дневнике, смотри свой стиль и прогресс, разбирай ситуации и получай рекомендации, что учить дальше. База: 358 приёмов и позиций от белого до коричневого пояса.",
  "",
  COMMANDS_HINT,
  "",
  "Открой приложение кнопкой ниже — или через кнопку меню в этом чате.",
].join("\n");

const HELP = [
  "Как пользоваться:",
  "",
  "Дневник — отмечай каждую тренировку: календарь покажет план недели и серию недель в плане.",
  "Отработка — готовый комплекс по профилю или по дневнику, с таймером и звуком.",
  "Техники — библиотека, карта связей, разбор ситуаций «Что если» и словарь.",
  "Моя игра — стиль, характеристики, прогресс по поясам и группам.",
  "",
  "Напоминания: если план недели горит, бот напомнит вечером (пн-пт) и подведёт итог в воскресенье. Выключить: /mute, включить: /unmute.",
  "Уезжаешь или травма? Поставь паузу: /pause — план и серия замрут, бот замолчит. Снять: /resume.",
  "",
  COMMANDS_HINT,
].join("\n");

const ABOUT = [
  "BJJ Companion — не справочник, а ежедневник для бразильского джиу-джитсу.",
  "",
  "Логируешь тренировки — приложение видит твой стиль, считает план и подсказывает, что учить и что повторить. 358 приёмов и позиций от белого до коричневого пояса, готовые отработки с таймером, разбор ситуаций.",
  "",
  "Бесплатно, работает прямо в Telegram.",
].join("\n");

// Кнопка открытия приложения (web_app-кнопки работают в личке с ботом)
const appButton = (label: string, path = "") => ({
  inline_keyboard: [[{ text: label, web_app: { url: APP_URL + path } }]],
});

// Ответы бота: команда -> текст + кнопка в нужный раздел
const REPLIES: Record<string, { text: string; reply_markup: unknown }> = {
  "/start": { text: WELCOME, reply_markup: appButton("Открыть BJJ Companion") },
  "/help": { text: HELP, reply_markup: appButton("Открыть BJJ Companion") },
  "/about": { text: ABOUT, reply_markup: appButton("Открыть BJJ Companion") },
  "/train": {
    text: "Готовая отработка уже собрана — открой и жми Старт.",
    reply_markup: appButton("Открыть отработку", "/workout"),
  },
  "/diary": {
    text: "Отметь сегодняшнюю тренировку — календарь и план обновятся сами.",
    reply_markup: appButton("Открыть дневник", "/diary"),
  },
};

interface TgUpdate {
  message?: { chat?: { id?: number; type?: string }; text?: string };
  channel_post?: TgChannelPost;
  edited_channel_post?: TgChannelPost;
}

// Отправить PDF-инструкцию (Telegram сам забирает файл по URL из public/)
async function sendGuide(chatId: number, token: string, caption: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, document: GUIDE_URL, caption }),
    signal: AbortSignal.timeout(5000),
  });
}

// /mute и /unmute: security definer RPC сервисным ключом (chat id доверенный: апдейт проверен секретом)
async function setMuted(chatId: number, muted: boolean): Promise<boolean> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/bjj_tg_set_muted`, {
      method: "POST",
      headers: { apikey: key, authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_tg: chatId, p_muted: muted }),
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
    ok: "Напоминания включены: если план недели горит, напомню вечером (пн-пт), в воскресенье подведу итог.",
    fail: "Не получилось включить напоминания, попробуй позже.",
  },
};

// /pause и /resume: тот же security-definer паттерн, что и mute (сервисный ключ).
// until: дата (сентинел 2099-12-31 для без-срока) на паузу, null — снять.
async function setPause(chatId: number, until: string | null): Promise<boolean> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/bjj_tg_set_pause`, {
      method: "POST",
      headers: { apikey: key, authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_tg: chatId, p_until: until }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

const PAUSE_REPLIES: Record<string, { until: string | null; ok: string; fail: string }> = {
  "/pause": {
    until: "2099-12-31",
    ok: "Поставил на паузу. Напоминания молчат, план и серия заморожены. Вернёшься — сними: /resume. Поправляйся.",
    fail: "Не получилось поставить паузу, попробуй позже.",
  },
  "/resume": {
    until: null,
    ok: "С возвращением! Пауза снята, напоминания снова активны.",
    fail: "Не получилось снять паузу, попробуй позже.",
  },
};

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
          // посты канала тренера: распознать техники, сохранить, дописать хэштеги
          const post = update.channel_post ?? update.edited_channel_post;
          if (post) {
            await handleChannelPost(post, token);
            return new Response("ok");
          }
          // личные команды обрабатываем только в private-чатах (в группах web_app-кнопки и /mute ломаются)
          if (update.message?.chat?.type && update.message.chat.type !== "private") {
            return Response.json({ ok: true });
          }
          const chatId = update.message?.chat?.id;
          const text = update.message?.text ?? "";
          // «/команда» и «/команда@имябота» из меню команд
          const command = text.split(/[\s@]/, 1)[0];
          const muteCmd = MUTE_REPLIES[command];
          const reply = REPLIES[command];
          if (chatId && muteCmd) {
            const ok = await setMuted(chatId, muteCmd.muted);
            await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chat_id: chatId, text: ok ? muteCmd.ok : muteCmd.fail }),
              signal: AbortSignal.timeout(5000),
            });
          } else if (chatId && PAUSE_REPLIES[command]) {
            const pc = PAUSE_REPLIES[command];
            const ok = await setPause(chatId, pc.until);
            await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chat_id: chatId, text: ok ? pc.ok : pc.fail }),
              signal: AbortSignal.timeout(5000),
            });
          } else if (chatId && command === "/guide") {
            await sendGuide(chatId, token, "Инструкция: как пользоваться BJJ Companion.");
          } else if (chatId && reply) {
            await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chat_id: chatId, text: reply.text, reply_markup: reply.reply_markup }),
              signal: AbortSignal.timeout(5000),
            });
            // На /start прикладываем PDF-инструкцию вместе с приветствием
            if (command === "/start") {
              await sendGuide(chatId, token, "Подробная инструкция по приложению.");
            }
          }
        } catch (err) {
          console.error("[tg-webhook] unhandled error:", err);
          // битый апдейт: отвечаем 200, чтобы Telegram не заваливал ретраями
        }
        return Response.json({ ok: true });
      },
    },
  },
});
