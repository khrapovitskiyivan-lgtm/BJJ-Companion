import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { decide, type TgChatRow } from "@/lib/bjj/tgRemind";

// Ежедневный крон напоминаний (vercel.json: 17:00 UTC = 20:00 МСК).
// Читает bjj_tg_chats service-role-ключом (только env, в бандл не попадает),
// решает по каждому чату через decide() и шлёт сообщения ботом.
// Защита: Vercel сам шлёт Authorization: Bearer CRON_SECRET.

const APP_URL = "https://bjj-companionkhr.vercel.app";
const MSK_MS = 3 * 60 * 60 * 1000; // МСК = UTC+3, переходов на летнее время нет
const PAGE_SIZE = 1000;

function bearerMatches(got: string | null, expectedSecret: string): boolean {
  const expected = `Bearer ${expectedSecret}`;
  if (!got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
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

        // «Сегодня» по Москве: сдвигаем UTC и читаем UTC-геттеры
        const msk = new Date(Date.now() + MSK_MS);
        const todayIso = msk.toISOString().slice(0, 10);
        const dow = msk.getUTCDay() === 0 ? 7 : msk.getUTCDay(); // 1=Пн..7=Вс
        const monday = new Date(msk);
        monday.setUTCDate(monday.getUTCDate() - (dow - 1));
        const mondayIso = monday.toISOString().slice(0, 10);

        const supaHeaders = {
          apikey: serviceKey,
          authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        };

        // Постраничное чтение bjj_tg_chats, чтобы не обрезаться на лимите PostgREST (1000 строк)
        const rows: TgChatRow[] = [];
        for (let offset = 0; offset < 20000; offset += PAGE_SIZE) {
          const page = (await fetch(
            `${supaUrl}/rest/v1/bjj_tg_chats?muted=eq.false&frequency=not.is.null&select=*&order=tg_user_id.asc`,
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

        let sent = 0;
        let mutedDead = 0;
        let errors = 0;
        for (const row of rows) {
          const d = decide(row, todayIso, dow, mondayIso);
          if (d.kind === "none") continue;
          // Воскресный итог ведёт на экран «Сегодня» (TodayAction), остальные - в дневник
          const btnUrl = d.kind === "recap" ? `${APP_URL}/progress` : `${APP_URL}/diary`;
          const btnText = d.kind === "recap" ? "Открыть Сегодня" : "Открыть дневник";

          const sendOne = () =>
            fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: row.tg_user_id,
                text: d.text,
                reply_markup: {
                  inline_keyboard: [[{ text: btnText, web_app: { url: btnUrl } }]],
                },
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
            const patch: Record<string, unknown> = { last_ping: todayIso };
            // Оба вечерних нуджа (soft и remind) считаются в общий недельный кап
            if (d.kind === "soft" || d.kind === "remind") {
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

        return Response.json({ ok: true, day: todayIso, dow, checked: rows.length, sent, mutedDead, errors });
      },
    },
  },
});
