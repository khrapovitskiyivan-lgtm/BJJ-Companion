// Серверная часть: новые и отредактированные посты Telegram-канала тренера.
// Вебхук бота (админ канала) получает channel_post / edited_channel_post:
// 1) распознаём техники (хэштеги + названия), 2) сохраняем пост в Supabase —
// приложение покажет его на карточках техник, 3) дописываем недостающие хэштеги.
// Только для сервера (сервисный ключ, токен бота) — в клиентский бандл не тянуть.
import { TECHNIQUES, TECH_BY_ID } from "./bjj/data";
import { buildAppLine, buildChannelIndex, matchCaption, missingTags, stripAppLine, type ChannelIndex } from "./bjj/channelTag";

export interface TgChannelPost {
  message_id: number;
  media_group_id?: string;
  date: number;
  chat?: { id?: number; username?: string };
  text?: string;
  caption?: string;
  entities?: unknown[];
  caption_entities?: unknown[];
  video?: unknown;
}

const CHANNEL = (process.env.TG_CHANNEL_USERNAME ?? "myownbjj").toLowerCase();
const CHANNEL_ID = process.env.TG_CHANNEL_ID ? Number(process.env.TG_CHANNEL_ID) : null;
let index: ChannelIndex | null = null;

async function rpc(fn: string, body: Record<string, unknown>): Promise<boolean> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: key, authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) console.error(`[channelBot] rpc ${fn} failed: HTTP ${r.status}`);
    return r.ok;
  } catch (err) {
    console.error(`[channelBot] rpc ${fn} error:`, err);
    return false;
  }
}

function isTargetChannel(chat?: { id?: number; username?: string }): boolean {
  if (CHANNEL_ID !== null && Number.isFinite(CHANNEL_ID)) {
    return chat?.id === CHANNEL_ID;
  }
  return (chat?.username ?? "").toLowerCase() === CHANNEL;
}

export async function handleChannelPost(post: TgChannelPost, token: string): Promise<void> {
  if (!isTargetChannel(post.chat)) return; // только свой канал
  index ??= buildChannelIndex(TECHNIQUES);

  const isCaption = post.caption !== undefined;
  const text = post.caption ?? post.text ?? "";
  // Снимаем собственную строку ссылок ДО матчинга, чтобы бот не читал свои же названия техник
  const base = text ? stripAppLine(text) : "";
  const ids = base ? matchCaption(base, index).ids : [];

  await rpc("bjj_channel_upsert", {
    p_msg: post.message_id,
    p_group: post.media_group_id ?? null,
    p_caption: base || null,
    p_has_video: !!post.video,
    p_techniques: ids,
    p_posted_at: new Date(post.date * 1000).toISOString(),
  });

  // Хэштеги: дописываем только отсутствующие; под видео строка со ссылками на карточки в приложении.
  // Правка вызовет edited_channel_post, но там уже ничего не будет не хватать - цикла нет.
  if (!text) return;
  // Старые посты (старше 14 дней) размечены вручную: не трогаем ни теги, ни строку ссылок
  const fresh = Date.now() / 1000 - post.date < 14 * 86400;
  if (!fresh) return;

  const limit = isCaption ? 1024 : 4096;
  const miss = ids.length ? missingTags(base, ids, TECH_BY_ID) : [];
  const withTags = miss.length ? base + (/#\S+\s*$/.test(base) ? " " : "\n\n") + miss.join(" ") : base;

  // Подбираем вариант, который укладывается в лимит Telegram:
  // 1) теги + до 3 ссылок -> 2) теги + 1 ссылка -> 3) без тегов + 1 ссылка -> 4) только ссылка на бота
  const buildCandidate = (bodyText: string, linkIds: number[]) => {
    const links: { type: "text_link"; offset: number; length: number; url: string }[] = [];
    let next = bodyText;
    if (post.video) {
      const app = buildAppLine(linkIds, TECH_BY_ID);
      next += "\n\n";
      for (const l of app.links) {
        links.push({ type: "text_link", offset: next.length + l.offset, length: l.length, url: l.url });
      }
      next += app.line;
    }
    return { next, links };
  };

  const candidates = post.video
    ? [
        buildCandidate(withTags, ids),
        buildCandidate(withTags, ids.slice(0, 1)),
        buildCandidate(base, ids.slice(0, 1)),
        buildCandidate(base, []),
      ]
    : [buildCandidate(withTags, [])];

  const picked = candidates.find((c) => c.next.length <= limit);
  if (!picked || picked.next === text) return;

  // Разметка сохраняется: entities внутри base оставляем, пересекающие границу - обрезаем по длине
  const keep = (e: unknown[] | undefined) => [
    ...(e ?? []).flatMap((x) => {
      const ent = x as { offset: number; length: number };
      if (ent.offset >= base.length) return [];
      const clipped = Math.min(ent.length, base.length - ent.offset);
      return clipped > 0 ? [{ ...ent, length: clipped }] : [];
    }),
    ...picked.links,
  ];
  const body = isCaption
    ? { chat_id: post.chat?.id, message_id: post.message_id, caption: picked.next, caption_entities: keep(post.caption_entities) }
    : { chat_id: post.chat?.id, message_id: post.message_id, text: picked.next, entities: keep(post.entities) };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${isCaption ? "editMessageCaption" : "editMessageText"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) {
      console.error(`[channelBot] editMessage failed for msg ${post.message_id}: HTTP ${r.status}`);
    }
  } catch (err) {
    console.error(`[channelBot] editMessage error for msg ${post.message_id}:`, err);
  }
}
