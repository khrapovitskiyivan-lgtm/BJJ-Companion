import { useEffect, useState, type ReactNode } from "react";
import { Check, ChevronDown, Copy, ExternalLink, PlayCircle, Send, X } from "lucide-react";
import { copyTextReliable, haptic, inRealTelegram, openTelegramUrl } from "@/lib/telegram";
import { supabase } from "@/lib/supabase";
import { track } from "@/lib/bjj/telemetry";
import { stripAppLine } from "@/lib/bjj/channelTag";

// Видео из Telegram-канала тренера: альбомы с тренировок, где упоминается техника.
// Один альбом может стоять в нескольких техниках (на тренировке разбирали связку).
// Ссылки лежат в отдельном ленивом файле — в стартовый бандл не попадают.

interface ChannelAlbum {
  post: number;
  videos: number;
  date?: string;
  text?: string;
}
interface ChannelData {
  channel: string | null;
  byTechnique: Record<string, ChannelAlbum[]>;
}

let cache: Promise<ChannelData> | null = null;
function loadChannel(): Promise<ChannelData> {
  if (!cache) {
    cache = import("@/lib/bjj/generated/channel-videos.json")
      .then((m) => m.default as unknown as ChannelData)
      .catch(() => {
        cache = null;
        return { channel: "myownbjj", byTechnique: {} };
      });
  }
  return cache;
}

const SHOWN = 4;

// Новые посты канала, распознанные ботом после разметки (таблица bjj_channel_posts).
// Ошибка сети/базы не ломает блок: остаются размеченные видео.
async function loadLive(techniqueId: number): Promise<ChannelAlbum[]> {
  try {
    const { data, error } = await supabase.rpc("bjj_channel_videos", { p_tech: techniqueId });
    if (error || !Array.isArray(data)) return [];
    return (data as { post: number; videos: number; posted_at: string | null; caption: string | null }[]).map((r) => {
      const clean = stripAppLine(r.caption ?? "");
      const first = clean.replace(/\s*#[\p{L}\p{N}_]+/gu, "").trim().split(String.fromCharCode(10))[0];
      return {
        post: Number(r.post),
        videos: r.videos,
        date: r.posted_at?.slice(0, 10),
        text: first.length > 72 ? first.slice(0, 72) + "…" : first,
      };
    });
  } catch {
    return [];
  }
}

function fmtDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
}

export function ChannelVideos({ techniqueId, fallback }: { techniqueId: number; fallback?: ReactNode }) {
  // первый рендер пустой и на сервере, и на клиенте — гидрация без расхождений
  const [data, setData] = useState<{ channel: string; albums: ChannelAlbum[] } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [all, setAll] = useState(false);
  const [opened, setOpened] = useState<{ post: number; url: string } | null>(null);
  const [copiedPost, setCopiedPost] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    setLoaded(false);
    setAll(false);
    setOpened(null);
    setCopiedPost(null);
    void Promise.all([loadChannel(), loadLive(techniqueId)]).then(([d, live]) => {
      if (!alive) return;
      const known = d.byTechnique[String(techniqueId)] ?? [];
      // бот хранит сообщение с подписью, а оно бывает не первым в альбоме: id внутри альбома = тот же альбом
      const inKnown = (p: number) => known.some((k) => p >= k.post && p < k.post + Math.max(k.videos, 1));
      const albums = [...known, ...live.filter((a) => !inKnown(a.post))].sort((a, b) => b.post - a.post);
      setData(d.channel && albums.length ? { channel: d.channel, albums } : null);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [techniqueId]);

  if (!data) return loaded ? <>{fallback}</> : null;
  const total = data.albums.reduce((n, a) => n + a.videos, 0);
  const list = all ? data.albums : data.albums.slice(0, SHOWN);

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <Send className="h-4 w-4 text-primary" />
        <span className="text-sm font-medium">Видео в канале «Моё БЖЖ»</span>
        <span className="ml-auto text-xs text-muted-foreground">{total} видео</span>
      </div>
      <ul className="space-y-2">
        {list.map((a) => {
          const url = `https://t.me/${data.channel}/${a.post}`;
          return (
            <li key={a.post}>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  haptic("light");
                  track("channel_video_click", `${techniqueId}:${a.post}`);
                  if (inRealTelegram()) {
                    e.preventDefault();
                    openTelegramUrl(url, { exitFullscreen: true });
                    setOpened({ post: a.post, url });
                    setCopiedPost(null);
                  }
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl bg-muted/60 px-3 py-2 text-left transition hover:bg-muted active:scale-[0.98] active:bg-muted"
              >
                <PlayCircle className="h-5 w-5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{a.text || "Тренировка"}</span>
                  <span className="block text-xs text-muted-foreground">
                    {a.videos > 1 ? `Альбом, ${a.videos} видео` : "1 видео"}
                    {fmtDate(a.date) && ` · ${fmtDate(a.date)}`}
                  </span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </a>
            </li>
          );
        })}
      </ul>
      {opened && (
        <div
          role="status"
          className="mt-3 rounded-xl border border-primary/25 bg-primary-soft p-3 text-xs text-foreground"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="leading-snug">
              Открываем пост в @{data.channel}. Не переключилось?
            </p>
            <button
              type="button"
              aria-label="Скрыть"
              onClick={() => setOpened(null)}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-background/60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                haptic("light");
                openTelegramUrl(opened.url, { exitFullscreen: true, closeAfter: true });
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition active:scale-[0.97]"
            >
              Свернуть и открыть
            </button>
            <button
              type="button"
              onClick={async () => {
                haptic("light");
                const ok = await copyTextReliable(opened.url);
                if (ok) {
                  setCopiedPost(opened.post);
                  window.setTimeout(() => setCopiedPost(null), 2000);
                }
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted active:scale-[0.97]"
            >
              {copiedPost === opened.post ? (
                <>
                  <Check className="h-3.5 w-3.5 text-primary" />
                  Скопировано
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Скопировать
                </>
              )}
            </button>
          </div>
        </div>
      )}
      {data.albums.length > SHOWN && !all && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-2 inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ChevronDown className="h-4 w-4" />
          Ещё {data.albums.length - SHOWN}
        </button>
      )}
    </section>
  );
}
