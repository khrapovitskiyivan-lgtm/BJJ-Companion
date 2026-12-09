import type { DiaryEntry, Technique } from "./types";

// «Что тебя ловит»: статистика пропущенных сабмишенов из дневника («Чем поймали»)
// и защиты от них. Защиты берутся из графа без новых данных: техника защищает от
// сабмишена, если он есть в её setup_from (побеги ссылаются на сабмишены именно так).

// Сколько раз ловили каждым сабмишеном
export function caughtCounts(entries: DiaryEntry[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const e of entries) {
    for (const id of e.caughtBy ?? []) map.set(id, (map.get(id) ?? 0) + 1);
  }
  return map;
}

// Локальная полночь 'yyyy-mm-dd' в ms
function dayMs(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

// Чем ловят: 2+ раз — закономерность, один раз — случайность.
// opts.sinceMs — учитывать только записи начиная с этой полночи (окно свежести).
export function topCatchers(
  entries: DiaryEntry[],
  limit = 3,
  opts?: { sinceMs?: number },
): { id: number; count: number }[] {
  const within = opts?.sinceMs != null ? entries.filter((e) => dayMs(e.date) >= opts.sinceMs!) : entries;
  return [...caughtCounts(within)]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit)
    .map(([id, count]) => ({ id, count }));
}

// Защиты от сабмишна: объединяем явные counters цели и обратные setup_from.
// Побеги и удержание гарда первыми, затем переходы и остальное.
export function defensesFor(catcherId: number, techniques: Technique[], limit = 4): Technique[] {
  const catcher = techniques.find((t) => t.id === catcherId);
  const explicit = new Set<number>(catcher?.counters ?? []);
  const rank = (t: Technique) =>
    t.group === "escape" ? 0 : t.group === "retention" ? 1 : t.group === "transition" ? 2 : 3;
  return techniques
    .filter((t) => t.id !== catcherId && (explicit.has(t.id) || t.setup_from.includes(catcherId)))
    .sort((a, b) => rank(a) - rank(b) || a.difficulty - b.difficulty || a.id - b.id)
    .slice(0, limit);
}
