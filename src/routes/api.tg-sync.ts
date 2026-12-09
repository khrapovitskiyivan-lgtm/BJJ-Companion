import { createFileRoute } from "@tanstack/react-router";
import { validateInitData } from "@/lib/tgValidate";
import {
  sanitizeDiary,
  sanitizeFavorites,
  sanitizeNotes,
  sanitizeProfile,
  sanitizeProgress,
  type TgSyncPatch,
} from "@/lib/bjj/tgSync";

// Доверенный роут облачной синхронизации для Telegram Mini App.
// Проверяет подпись Telegram initData ботовым токеном, извлекает проверенный tg_user_id
// и читает/пишет состояние в таблицу bjj_tg_state через service_role ключ.
// Клиент напрямую к bjj_tg_state доступа не имеет (RLS без публичных политик).

interface SyncBody {
  initData?: string;
  action?: "pull" | "push";
  patch?: TgSyncPatch;
}

interface TgStateRow {
  tg_user_id: number;
  progress_data?: unknown;
  diary_data?: unknown;
  notes_data?: unknown;
  favorites_data?: unknown;
  profile_data?: unknown;
  updated_at?: string;
}

const FETCH_TIMEOUT_MS = 5000;

async function supaFetch(url: string, init: RequestInit): Promise<Response | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const Route = createFileRoute("/api/tg-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        const supaUrl = process.env.VITE_SUPABASE_URL;
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!token || !supaUrl || !serviceKey) {
          return new Response("not configured", { status: 503 });
        }

        let body: SyncBody;
        try {
          body = (await request.json()) as SyncBody;
        } catch {
          return new Response("bad request", { status: 400 });
        }

        const { ok, user } = validateInitData(body.initData ?? "", token);
        if (!ok || !user?.id) {
          return new Response("forbidden", { status: 403 });
        }

        const tgId = user.id;
        const headers = {
          apikey: serviceKey,
          authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        };

        if (body.action === "pull") {
          const r = await supaFetch(
            `${supaUrl}/rest/v1/bjj_tg_state?tg_user_id=eq.${tgId}&select=tg_user_id,progress_data,diary_data,notes_data,favorites_data,profile_data,updated_at&limit=1`,
            { method: "GET", headers },
          );
          if (!r || !r.ok) {
            return new Response("storage unavailable", { status: 503 });
          }
          const rows = (await r.json().catch(() => [])) as TgStateRow[];
          const row = rows[0];
          if (!row) return Response.json({ state: null });
          return Response.json({
            state: {
              progress: sanitizeProgress(row.progress_data),
              diary: sanitizeDiary(row.diary_data),
              notes: sanitizeNotes(row.notes_data),
              favorites: sanitizeFavorites(row.favorites_data),
              profile: sanitizeProfile(row.profile_data),
              updatedAt: row.updated_at,
            },
          });
        }

        if (body.action === "push") {
          const patch = body.patch ?? {};
          const payload: Record<string, unknown> = {
            tg_user_id: tgId,
            updated_at: new Date().toISOString(),
          };
          if (patch.progress !== undefined) payload.progress_data = sanitizeProgress(patch.progress);
          if (patch.diary !== undefined) payload.diary_data = sanitizeDiary(patch.diary);
          if (patch.notes !== undefined) payload.notes_data = sanitizeNotes(patch.notes);
          if (patch.favorites !== undefined) payload.favorites_data = sanitizeFavorites(patch.favorites);
          if (patch.profile !== undefined) payload.profile_data = sanitizeProfile(patch.profile);

          const r = await supaFetch(`${supaUrl}/rest/v1/bjj_tg_state?on_conflict=tg_user_id`, {
            method: "POST",
            headers: {
              ...headers,
              Prefer: "resolution=merge-duplicates,return=minimal",
            },
            body: JSON.stringify(payload),
          });
          if (!r || !r.ok) {
            return new Response("storage unavailable", { status: 503 });
          }
          return Response.json({ ok: true });
        }

        return new Response("bad action", { status: 400 });
      },
    },
  },
});
