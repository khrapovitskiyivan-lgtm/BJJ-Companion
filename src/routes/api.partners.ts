import { createFileRoute } from "@tanstack/react-router";
import { validateInitData } from "@/lib/tgValidate";

// Доверенный роут партнёров: проверяет подпись Telegram initData ботовым токеном,
// достаёт ПРОВЕРЕННЫЙ tg id (имя/фото — тоже из подписанных данных, не от клиента),
// и зовёт security definer RPC сервисным ключом. Клиент напрямую в базу по
// партнёрам не ходит — подделать чужой id нельзя. Токен и сервисный ключ в env.

interface PartnersBody {
  initData?: string;
  action?: "publish" | "accept" | "list" | "remove" | "nudge";
  payload?: Record<string, unknown>;
}

const APP_URL = "https://bjj-companionkhr.vercel.app";
const NUDGE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const nudgeSentAt = new Map<string, number>();

async function sendPartnerMsg(
  token: string,
  chatId: number,
  text: string,
  btnLabel: string,
  path: string,
): Promise<boolean> {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        reply_markup: { inline_keyboard: [[{ text: btnLabel, web_app: { url: APP_URL + path } }]] },
      }),
      signal: AbortSignal.timeout(5000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

async function callRpc(fn: string, body: Record<string, unknown>): Promise<unknown> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) return null;
  return r.json().catch(() => null);
}

// Публикуемый профиль виден партнёрам: клиенту не доверяем ни типы, ни размеры (аудит 2026-10-23)
const BELTS = new Set(["white", "blue", "purple", "brown", "black"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null;
// статы: до 12 ключей-идентификаторов, значения 0..1000
function cleanStats(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 12)) {
    const n = num(x, 0, 1000);
    if (/^[a-z_]{1,24}$/.test(k) && n !== null) out[k] = n;
  }
  return out;
}

// Отображаемое имя из подписанных данных Telegram (имя не берём с клиента)
function displayName(u: { first_name?: string; last_name?: string; username?: string }): string {
  return [u.first_name, u.last_name].filter(Boolean).join(" ").trim() || u.username || "";
}

export const Route = createFileRoute("/api/partners")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        const supaUrl = process.env.VITE_SUPABASE_URL;
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!token || !supaUrl || !serviceKey) {
          return new Response("not configured", { status: 503 });
        }

        let body: PartnersBody;
        try {
          body = (await request.json()) as PartnersBody;
        } catch {
          return new Response("bad request", { status: 400 });
        }

        const { ok, user } = validateInitData(body.initData ?? "", token);
        if (!ok || !user?.id) {
          return new Response("forbidden", { status: 403 });
        }

        const tg = user.id;
        const p = body.payload ?? {};

        switch (body.action) {
          case "publish": {
            const code = await callRpc("bjj_partner_publish", {
              p_tg: tg,
              p_device: typeof p.device === "string" ? p.device.slice(0, 64) : null,
              p_name: displayName(user).slice(0, 64),
              p_photo: user.photo_url ?? null,
              p_belt: BELTS.has(p.belt as string) ? (p.belt as string) : null,
              p_gi: p.gi !== false,
              p_nogi: p.nogi !== false,
              p_style: typeof p.style === "string" ? p.style.slice(0, 32) : null,
              p_stats: cleanStats(p.stats),
              p_week_start: typeof p.weekStart === "string" && ISO_DATE.test(p.weekStart) ? p.weekStart : null,
              p_week_done: num(p.weekDone, 0, 14) ?? 0,
              p_quota: num(p.quota, 1, 7),
              p_streak: num(p.streak, 0, 1000) ?? 0,
              p_level: num(p.level, 1, 500) ?? 1,
              p_paused: p.paused === true,
            });
            return Response.json({ code });
          }
          case "accept": {
            const ref = (p.ref as string) ?? "";
            const status = await callRpc("bjj_partner_accept", {
              p_tg: tg,
              p_ref: ref,
            });
            // Уведомляем пригласившего через бота о новом партнёре
            if (status === "ok" && ref) {
              const inviterRes = await fetch(
                `${supaUrl}/rest/v1/bjj_partner_profiles?ref_code=eq.${encodeURIComponent(ref)}&select=tg_user_id`,
                {
                  headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
                  signal: AbortSignal.timeout(4000),
                },
              ).catch((err) => {
                console.error("[partners] fetch inviter error:", err);
                return null;
              });
              if (inviterRes && !inviterRes.ok) {
                console.error("[partners] fetch inviter failed:", inviterRes.status);
              }
              const rows = inviterRes?.ok
                ? ((await inviterRes.json().catch(() => [])) as { tg_user_id?: number }[])
                : [];
              const inviterId = rows[0]?.tg_user_id;
              if (inviterId && inviterId !== tg) {
                const who = displayName(user) || "Твой друг";
                await sendPartnerMsg(
                  token,
                  inviterId,
                  `${who} принял твоё приглашение в партнёры в BJJ Companion! Теперь вы видите недельный статус друг друга.`,
                  "Открыть «Моя игра»",
                  "/progress",
                );
              }
            }
            return Response.json({ status });
          }
          case "nudge": {
            const other = num(p.other, 1, Number.MAX_SAFE_INTEGER);
            if (!other || other === tg) return Response.json({ ok: false, reason: "bad_target" });
            // Проверяем, что адресат действительно в списке партнёров отправителя
            const partners = (await callRpc("bjj_partner_list", { p_tg: tg })) as
              | { tg_user_id: number; paused?: boolean }[]
              | null;
            const target = (partners ?? []).find((x) => x.tg_user_id === other);
            if (!target) return Response.json({ ok: false, reason: "not_partner" });
            if (target.paused) return Response.json({ ok: false, reason: "paused" });

            const key = `${tg}->${other}`;
            const prev = nudgeSentAt.get(key) ?? 0;
            if (Date.now() - prev < NUDGE_TTL_MS) {
              return Response.json({ ok: false, reason: "cooldown" });
            }
            const who = displayName(user) || "Твой партнёр по залу";
            const ok = await sendPartnerMsg(
              token,
              other,
              `${who} зовёт тебя на ковёр! Открой план недели и не теряй серию.`,
              "Открыть дневник",
              "/diary?add=true",
            );
            if (ok) nudgeSentAt.set(key, Date.now());
            return Response.json({ ok });
          }
          case "list": {
            const partners = await callRpc("bjj_partner_list", { p_tg: tg });
            return Response.json({ partners: partners ?? [] });
          }
          case "remove": {
            await callRpc("bjj_partner_remove", { p_tg: tg, p_other: (p.other as number) ?? 0 });
            return Response.json({ ok: true });
          }
          default:
            return new Response("bad action", { status: 400 });
        }
      },
    },
  },
});
