import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleChannelPost } from "./channelBot";

describe("handleChannelPost", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.VITE_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("не редактирует старые посты старше 14 дней (ни теги, ни строку ссылок)", async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    const oldDate = Math.floor(Date.now() / 1000) - 20 * 86400;
    await handleChannelPost(
      {
        message_id: 100,
        date: oldDate,
        chat: { id: -1001, username: "myownbjj" },
        caption: "Омоплата из гарда",
        video: { file_id: "v1" },
      },
      "BOT_TOKEN",
    );

    expect(calls.some((u) => u.includes("bjj_channel_upsert"))).toBe(true);
    expect(calls.some((u) => u.includes("editMessageCaption"))).toBe(false);
  });

  it("снимает собственную строку ссылок до матчинга и обрезает пересекающиеся entities", async () => {
    let editBody: Record<string, unknown> | null = null;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("editMessageCaption") && init?.body) {
        editBody = JSON.parse(String(init.body));
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    const now = Math.floor(Date.now() / 1000);
    const caption = "Разбор тренировки\n\nСмотреть в приложении: Омоплата";
    await handleChannelPost(
      {
        message_id: 200,
        date: now,
        chat: { id: -1001, username: "myownbjj" },
        caption,
        caption_entities: [{ type: "bold", offset: 0, length: caption.length }],
        video: { file_id: "v2" },
      },
      "BOT_TOKEN",
    );

    // Омоплата была только в строке ссылок бота -> не должна распознаться как техника
    expect(editBody).not.toBeNull();
    const sent = editBody as unknown as { caption: string; caption_entities: { type: string; offset: number; length: number }[] };
    expect(sent.caption).toContain("BJJ Companion");
    expect(sent.caption).not.toContain("#омоплата");
    // bold entity обрезана до длины базового текста ("Разбор тренировки" = 17), а не удалена
    expect(sent.caption_entities[0]).toMatchObject({ type: "bold", offset: 0, length: 17 });
  });
});
