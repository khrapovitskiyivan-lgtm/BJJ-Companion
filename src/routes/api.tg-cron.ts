import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import {
  CATALOG_MIN_TECHS,
  canSendCatalogFirstNudge,
  canSendCatalogVideo,
  decide,
  type TgChatRow,
} from "@/lib/bjj/tgRemind";
import { TECH_BY_ID } from "@/lib/bjj/data";
import type { DiaryEntry, ProgressStatus } from "@/lib/bjj/types";

// Ежедневный крон напоминаний (vercel.json: 17:00 UTC = 20:00 МСК).
// Обогащает напоминания персональными данными из bjj_tg_state и свежими видео
// из bjj_channel_posts (@myownbjj), добавляет 1-тап кнопки отметки тренировки.

const APP_URL = "https://bjj-companionkhr.vercel.app";
const MSK_MS = 3 * 60 * 60 * 1000;
const PAGE_SIZE = 1000;

interface TgStateSlim {
  tg_user_id: number;
  diary_data?: DiaryEntry[];
  progress_data?: Record<string, ProgressStatus>;
  favorites_data?: Record<string, boolean>;
}

interface FreshChannelPost {
  msg_id: number;
  techniques?: number[];
  posted_at?: string;
}

type InlineBtn =
  | { text: string; web_app: { url: string } }
  | { text: string; callback_data: string };

function bearerMatches(got: string | null, expectedSecret: string): boolean {
  const expected = `Bearer ${expectedSecret}`;
  if (!got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Анализ состояния игрока: техника в процессе, главная «дыра» из caughtBy (30д),
// количество техник за неделю и пересечение со свежими видео тренера.
function buildPersonalHints(
  state: TgStateSlim | undefined,
  freshTechIds: Set<number>,
  mondayIso: string,
  cutoff30Iso: string,
) {
  if (!state) return null;
  const progress = state.progress_data ?? {};
  const favorites = state.favorites_data ?? {};
  const diary = Array.isArray(state.diary_data) ? state.diary_data : [];

  const inProgressIds = Object.entries(progress)
    .filter(([, st]) => st === "in_progress")
    .map(([id]) => Number(id))
    .filter((id) => Boolean(TECH_BY_ID[id]));

  const favIds = Object.entries(favorites)
    .filter(([, v]) => Boolean(v))
    .map(([id]) => Number(id))
    .filter((id) => Boolean(TECH_BY_ID[id]));

  const caughtCounts = new Map<number, number>();
  const weekTechIds = new Set<number>();

  for (const e of diary) {
    if (e.date >= mondayIso) {
      for (const tid of e.techniqueIds ?? []) weekTechIds.add(tid);
    }
    if (e.date >= cutoff30Iso) {
      for (const cid of e.caughtBy ?? []) {
        if (TECH_BY_ID[cid]) caughtCounts.set(cid, (caughtCounts.get(cid) ?? 0) + 1);
      }
    }
  }

  let topCaughtId: number | null = null;
  let topCaughtN = 0;
  for (const [id, n] of caughtCounts.entries()) {
    if (n > topCaughtN) {
      topCaughtN = n;
      topCaughtId = id;
    }
  }

  // Ищем свежее видео тренера по интересам игрока (в процессе -> дыры -> избранное)
  const interestOrder = [
    ...inProgressIds,
    ...(topCaughtId ? [topCaughtId] : []),
    ...favIds,
  ];
  const freshMatchId = interestOrder.find((id) => freshTechIds.has(id)) ?? null;
  const focusId = inProgressIds[0] ?? favIds[0] ?? null;

  return {
    weekTechCount: weekTechIds.size,
    topCaughtId,
    freshMatchId,
    focusId,
  };
}

export const Route = createFileRoute("/api/tg-cron")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const cronSecret = process.env.CRON_SECRET;
        const supaUrl = process.env.VITE_SUPABASE_URL;
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        const botToken = process.env.TELEGRAM_BOT_TOKEN;
        if (!cronSecret || !supaUrl || !serviceKey || !botToken) {
          return new Response("not configured", { status: 503 });
        }
        if (!bearerMatches(request.headers.get("authorization"), cronSecret)) {
          return new Response("forbidden", { status: 403 });
        }

        const msk = new Date(Date.now() + MSK_MS);
        const todayIso = msk.toISOString().slice(0, 10);
        const dow = msk.getUTCDay() === 0 ? 7 : msk.getUTCDay(); // 1=Пн..7=Вс
        const monday = new Date(msk);
        monday.setUTCDate(monday.getUTCDate() - (dow - 1));
        const mondayIso = monday.toISOString().slice(0, 10);

        const d30 = new Date(msk);
        d30.setUTCDate(d30.getUTCDate() - 30);
        const cutoff30Iso = d30.toISOString().slice(0, 10);

        const d7 = new Date(Date.now() - 7 * 86400_000).toISOString();

        const supaHeaders = {
          apikey: serviceKey,
          authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        };

        // 1) Активные чаты
        const rows: TgChatRow[] = [];
        for (let offset = 0; offset < 20000; offset += PAGE_SIZE) {
          const page = (await fetch(
            `${supaUrl}/rest/v1/bjj_tg_chats?muted=eq.false&select=*&order=tg_user_id.asc`,
            {
              headers: { ...supaHeaders, Range: `${offset}-${offset + PAGE_SIZE - 1}` },
              signal: AbortSignal.timeout(5000),
            },
          )
            .then((r) => (r.ok ? r.json() : []))
            .catch((err) => {
              console.error("[tg-cron] fetch chats failed:", err);
              return [];
            })) as TgChatRow[];
          rows.push(...page);
          if (page.length < PAGE_SIZE) break;
        }

        // Предварительно отбираем дневниковые напоминания и потенциальных каталогизаторов (без last_entry)
        const pending = rows
          .map((row) => ({ row, decision: decide(row, todayIso, dow, mondayIso) }))
          .filter((x) => x.decision.kind !== "none");

        const catalogCandidates = rows.filter(
          (row) =>
            !row.last_entry &&
            (canSendCatalogVideo(row, CATALOG_MIN_TECHS, todayIso) ||
              canSendCatalogFirstNudge(row, 1, todayIso)),
        );

        // 2) Свежие посты канала @myownbjj за последние 7 дней + персональные состояния из bjj_tg_state
        const freshTechIds = new Set<number>();
        const stateByTg = new Map<number, TgStateSlim>();

        const neededTgIds = Array.from(
          new Set([
            ...pending.map((p) => p.row.tg_user_id),
            ...catalogCandidates.map((r) => r.tg_user_id),
          ]),
        );

        if (neededTgIds.length > 0) {
          const chunks: number[][] = [];
          for (let i = 0; i < neededTgIds.length; i += 150) {
            chunks.push(neededTgIds.slice(i, i + 150));
          }
          const [postsRes, ...stateChunks] = await Promise.all([
            fetch(
              `${supaUrl}/rest/v1/bjj_channel_posts?posted_at=gte.${encodeURIComponent(d7)}&has_video=eq.true&select=msg_id,techniques,posted_at&order=posted_at.desc&limit=30`,
              { headers: supaHeaders, signal: AbortSignal.timeout(5000) },
            )
              .then((r) => {
                if (!r.ok) {
                  console.error("[tg-cron] fetch channel posts failed:", r.status);
                  return [];
                }
                return r.json();
              })
              .catch((err) => {
                console.error("[tg-cron] fetch channel posts error:", err);
                return [];
              }) as Promise<FreshChannelPost[]>,
            ...chunks.map(
              (ids) =>
                fetch(
                  `${supaUrl}/rest/v1/bjj_tg_state?tg_user_id=in.(${ids.join(",")})&select=tg_user_id,diary_data,progress_data,favorites_data`,
                  { headers: supaHeaders, signal: AbortSignal.timeout(5000) },
                )
                  .then((r) => (r.ok ? r.json() : []))
                  .catch(() => []) as Promise<TgStateSlim[]>,
            ),
          ]);

          for (const p of postsRes) {
            for (const tid of p.techniques ?? []) freshTechIds.add(tid);
          }
          for (const arr of stateChunks) {
            for (const st of arr) {
              stateByTg.set(st.tg_user_id, st);
            }
          }
        }

        // Формируем очередь контентных уведомлений и 1-разового триггера для каталогизаторов
        type QueueItem =
          | { row: TgChatRow; kind: "remind" | "recap" | "soft"; text: string }
          | { row: TgChatRow; kind: "catalog_video" | "catalog_nudge"; text: string; techId: number; techLabel: string };

        const queue: QueueItem[] = pending.flatMap(({ row, decision: d }) =>
          d.kind === "none" ? [] : [{ row, kind: d.kind, text: d.text }],
        );

        for (const row of catalogCandidates) {
          const state = stateByTg.get(row.tg_user_id);
          const prog = state?.progress_data ?? {};
          const favs = state?.favorites_data ?? {};
          const markedEntries = Object.entries(prog).filter(
            ([id, st]) => (st === "in_progress" || st === "done") && Boolean(TECH_BY_ID[Number(id)]),
          );

          const inProgIds = markedEntries
            .filter(([, st]) => st === "in_progress")
            .map(([id]) => Number(id));
          const favIds = Object.entries(favs)
            .filter(([id, v]) => Boolean(v) && Boolean(TECH_BY_ID[Number(id)]))
            .map(([id]) => Number(id));
          const doneIds = markedEntries
            .filter(([, st]) => st === "done")
            .map(([id]) => Number(id));
          const orderedIds = [...inProgIds, ...favIds, ...doneIds];

          if (freshTechIds.size > 0 && canSendCatalogVideo(row, markedEntries.length, todayIso)) {
            const matchId = orderedIds.find((id) => freshTechIds.has(id));
            if (matchId !== undefined) {
              const t = TECH_BY_ID[matchId];
              queue.push({
                row,
                kind: "catalog_video",
                techId: t.id,
                techLabel: t.label,
                text: `На @myownbjj вышел свежий разбор по технике из твоего списка: «${t.nameRu}».\n\nОтключить уведомления: /mute`,
              });
              continue;
            }
          }

          if (canSendCatalogFirstNudge(row, markedEntries.length, todayIso) && orderedIds.length > 0) {
            const t = TECH_BY_ID[orderedIds[0]];
            queue.push({
              row,
              kind: "catalog_nudge",
              techId: t.id,
              techLabel: t.label,
              text: `Ты уже отметил(а) в BJJ Companion «${t.nameRu}». Если на этой неделе был(а) на ковре, отметь тренировку в 1 тап - откроется серия недель и план повторения.\n\nОтключить уведомления: /mute`,
            });
          }
        }

        let sent = 0;
        let catalogSent = 0;
        let mutedDead = 0;
        let errors = 0;

        for (const item of queue) {
          const { row } = item;
          let text = item.text;
          let keyboard: InlineBtn[][];

          if (item.kind === "catalog_video") {
            keyboard = [
              [{ text: `Открыть: ${item.techLabel}`, web_app: { url: `${APP_URL}/technique/${item.techId}` } }],
              [{ text: "Был на тренировке (1 тап)", callback_data: "quick_log" }],
            ];
          } else if (item.kind === "catalog_nudge") {
            keyboard = [
              [{ text: "Был на тренировке (1 тап)", callback_data: "quick_log" }],
              [{ text: `Открыть: ${item.techLabel}`, web_app: { url: `${APP_URL}/technique/${item.techId}` } }],
            ];
          } else if (item.kind === "recap") {
            const hints = buildPersonalHints(stateByTg.get(row.tg_user_id), freshTechIds, mondayIso, cutoff30Iso);
            const extraLines: string[] = [];
            const row2: InlineBtn[] = [];

            if (hints && hints.weekTechCount > 0) {
              extraLines.push(`За неделю в дневнике отмечено техник: ${hints.weekTechCount}.`);
            }
            if (hints?.topCaughtId && TECH_BY_ID[hints.topCaughtId]) {
              const t = TECH_BY_ID[hints.topCaughtId];
              extraLines.push(`Чаще всего тебя ловили на: «${t.nameRu}» - глянь защиту перед новой неделей.`);
              row2.push({
                text: `Контры: ${t.label}`,
                web_app: { url: `${APP_URL}/situations?mode=vs&t=${t.id}` },
              });
            } else if (hints?.focusId && TECH_BY_ID[hints.focusId]) {
              const t = TECH_BY_ID[hints.focusId];
              extraLines.push(`Фокус на следующую неделю: «${t.nameRu}».`);
              row2.push({
                text: `Открыть: ${t.label}`,
                web_app: { url: `${APP_URL}/technique/${t.id}` },
              });
            }
            if (extraLines.length) text += "\n\n" + extraLines.join("\n");

            keyboard = [[{ text: "Открыть Сегодня", web_app: { url: `${APP_URL}/progress` } }]];
            if (row2.length) keyboard.push(row2);
          } else {
            const hints = buildPersonalHints(stateByTg.get(row.tg_user_id), freshTechIds, mondayIso, cutoff30Iso);
            // Вечерние напоминания (soft / remind): 1-тап отметка + фокус или свежее видео тренера
            const extraBtn: InlineBtn[] = [];
            if (hints?.freshMatchId && TECH_BY_ID[hints.freshMatchId]) {
              const t = TECH_BY_ID[hints.freshMatchId];
              text += `\n\nКстати, на @myownbjj вышел свежий разбор по твоей теме: «${t.nameRu}».`;
              extraBtn.push({
                text: `Видео: ${t.label}`,
                web_app: { url: `${APP_URL}/technique/${t.id}` },
              });
            } else if (hints?.focusId && TECH_BY_ID[hints.focusId]) {
              const t = TECH_BY_ID[hints.focusId];
              text += `\n\nФокус на ближайший мат: «${t.nameRu}».`;
              extraBtn.push({
                text: `Фокус: ${t.label}`,
                web_app: { url: `${APP_URL}/technique/${t.id}` },
              });
            }

            keyboard = [
              [
                { text: "Был на тренировке (1 тап)", callback_data: "quick_log" },
                { text: "Записать (+техники)", web_app: { url: `${APP_URL}/diary?add=true` } },
              ],
              [{ text: "Сегодня отдых", callback_data: "skip_today" }, ...extraBtn],
            ];
          }

          const sendOne = () =>
            fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: row.tg_user_id,
                text,
                reply_markup: { inline_keyboard: keyboard },
              }),
              signal: AbortSignal.timeout(5000),
            }).catch((err) => {
              console.error(`[tg-cron] sendMessage network error for ${row.tg_user_id}:`, err);
              return null;
            });

          let res = await sendOne();
          if (res?.status === 429) {
            const body = (await res.json().catch(() => null)) as { parameters?: { retry_after?: number } } | null;
            const waitSec = Math.min(body?.parameters?.retry_after ?? 1, 5);
            await new Promise((r) => setTimeout(r, waitSec * 1000));
            res = await sendOne();
          }

          if (res?.ok) {
            sent++;
            if (item.kind === "catalog_video" || item.kind === "catalog_nudge") catalogSent++;
            const patch: Record<string, unknown> = { last_ping: todayIso };
            if (item.kind === "soft" || item.kind === "remind") {
              const used = row.soft_ping_week === mondayIso ? row.soft_ping_count : 0;
              patch.soft_ping_week = mondayIso;
              patch.soft_ping_count = used + 1;
            }
            await fetch(`${supaUrl}/rest/v1/bjj_tg_chats?tg_user_id=eq.${row.tg_user_id}`, {
              method: "PATCH",
              headers: { ...supaHeaders, Prefer: "return=minimal" },
              body: JSON.stringify(patch),
              signal: AbortSignal.timeout(5000),
            }).catch((err) => console.error(`[tg-cron] patch failed for ${row.tg_user_id}:`, err));
          } else if (res?.status === 403 || res?.status === 400) {
            const errText = res.status === 400 ? await res.text().catch(() => "") : "";
            const isDead = res.status === 403 || /chat not found|user is deactivated/i.test(errText);
            if (isDead) {
              mutedDead++;
              await fetch(`${supaUrl}/rest/v1/bjj_tg_chats?tg_user_id=eq.${row.tg_user_id}`, {
                method: "PATCH",
                headers: { ...supaHeaders, Prefer: "return=minimal" },
                body: JSON.stringify({ muted: true }),
                signal: AbortSignal.timeout(5000),
              }).catch(() => {});
            } else {
              errors++;
              console.error(`[tg-cron] HTTP 400 for ${row.tg_user_id}: ${errText}`);
            }
          } else {
            errors++;
          }
        }

        return Response.json({ ok: true, day: todayIso, dow, checked: rows.length, sent, catalogSent, mutedDead, errors });
      },
    },
  },
});
