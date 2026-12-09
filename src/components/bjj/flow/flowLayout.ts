// Слой данных нативного вертикального атласа /map (без React Flow).
// Две модели:
//   1) collectZones(focus, opts): зоны вокруг текущей техники (Откуда / Что дальше /
//      Сабмишны / Контры соперника / Альтернативы) с сортировкой по поясу и прогрессу.
//   2) buildOverviewPhases(progress, favorites): 4 фазы схватки с ключевыми позициями
//      и статистикой освоения 1-хоп окрестности (done / total / hasFav).
import type { Belt, Group, Technique } from "../../../lib/bjj/types";
import type { FavoritesMap, ProgressMap } from "../../../lib/bjj/store";
import { TECHNIQUES, TECH_BY_ID } from "../../../lib/bjj/data";
import { BELT_ORDER } from "../../../lib/bjj/constants";

export const ZONE_CAP = 4; // стартовый лимит карточек в зоне (2 ряда x 2 колонки)

export type ZoneKey = "up" | "down" | "subs" | "counters" | "alts";
export type ZoneFilter = "all" | "up" | "down" | "counters" | "alts";

// Контрастные OKLCH-токены групп из styles.css (WCAG AA в обеих темах)
export const GROUP_COLOR: Record<Group, string> = {
  fundamentals: "var(--group-fundamentals)",
  position: "var(--group-position)",
  submission: "var(--group-submission)",
  sweep: "var(--group-sweep)",
  guard_pass: "var(--group-guard_pass)",
  takedown: "var(--group-takedown)",
  transition: "var(--group-transition)",
  system: "var(--group-system)",
  escape: "var(--group-escape)",
  retention: "var(--group-retention)",
};

export interface FlowZones {
  up: Technique[];       // setup_from
  down: Technique[];     // chain_to без сабмишнов
  subs: Technique[];     // chain_to сабмишны
  counters: Technique[]; // защита и контры против этой техники
  alts: Technique[];     // альтернативы (та же группа, общий вход)
}

export interface FlowLayoutOptions {
  userBelt?: Belt;
  progress?: ProgressMap;
  favorites?: FavoritesMap;
  onlyMyProgress?: boolean;
}

const ATTACK_GROUPS = new Set<Group>(["submission", "guard_pass", "sweep", "takedown"]);

function beltIdx(b: Belt): number {
  const i = BELT_ORDER.indexOf(b);
  return i === -1 ? 9 : i;
}

// Сортировка внутри зоны: сначала подходящие под пояс, затем в процессе/избранное, затем проще
function sortZoneItems(
  items: Technique[],
  userBelt?: Belt,
  progress?: ProgressMap,
  favorites?: FavoritesMap,
): Technique[] {
  const maxBelt = userBelt ? beltIdx(userBelt) : 9;
  return [...items].sort((a, b) => {
    const aBeltOk = beltIdx(a.belt) <= maxBelt ? 0 : 1;
    const bBeltOk = beltIdx(b.belt) <= maxBelt ? 0 : 1;
    if (aBeltOk !== bBeltOk) return aBeltOk - bBeltOk;
    const aActive =
      (favorites?.[a.id] ? 2 : 0) + (progress?.[a.id] === "in_progress" ? 1 : 0);
    const bActive =
      (favorites?.[b.id] ? 2 : 0) + (progress?.[b.id] === "in_progress" ? 1 : 0);
    if (aActive !== bActive) return bActive - aActive;
    return a.difficulty - b.difficulty || a.id - b.id;
  });
}

// Собрать зоны соседства фокусной техники (включая новые counters) без дублей
export function collectZones(focus: Technique, opts?: FlowLayoutOptions): FlowZones {
  const seen = new Set<number>([focus.id]);
  const passProgress = (t: Technique) => {
    if (!opts?.onlyMyProgress) return true;
    return (
      opts.progress?.[t.id] === "done" ||
      opts.progress?.[t.id] === "in_progress" ||
      !!opts.favorites?.[t.id]
    );
  };

  const take = (ids: number[]) => {
    const out: Technique[] = [];
    for (const id of ids) {
      const t = TECH_BY_ID[id];
      if (!t || seen.has(id) || !passProgress(t)) continue;
      seen.add(id);
      out.push(t);
    }
    return out;
  };

  const up = sortZoneItems(take(focus.setup_from), opts?.userBelt, opts?.progress, opts?.favorites);
  const chain = take(focus.chain_to);
  const down = sortZoneItems(
    chain.filter((t) => t.group !== "submission"),
    opts?.userBelt,
    opts?.progress,
    opts?.favorites,
  );
  const subs = sortZoneItems(
    chain.filter((t) => t.group === "submission"),
    opts?.userBelt,
    opts?.progress,
    opts?.favorites,
  );

  // Контры: явные focus.counters + обратные escape/retention для атакующих групп
  const counterIds: number[] = [...(focus.counters ?? [])];
  if (ATTACK_GROUPS.has(focus.group)) {
    for (const t of TECHNIQUES) {
      if (
        (t.group === "escape" || t.group === "retention") &&
        (t.setup_from.includes(focus.id) || t.common_setups.includes(focus.id))
      ) {
        counterIds.push(t.id);
      }
    }
  }
  const counters = sortZoneItems(take(counterIds), opts?.userBelt, opts?.progress, opts?.favorites);

  // Альтернативы: та же группа, общий вход (setup_from пересекается)
  const inSet = new Set(focus.setup_from);
  const rawAlts = TECHNIQUES.filter(
    (t) =>
      !seen.has(t.id) &&
      t.group === focus.group &&
      t.setup_from.some((s) => inSet.has(s)) &&
      passProgress(t),
  );
  const alts = sortZoneItems(rawAlts, opts?.userBelt, opts?.progress, opts?.favorites).slice(0, 12);
  for (const a of alts) seen.add(a.id);

  return { up, down, subs, counters, alts };
}

// === РЕЖИМ «ОБЗОР»: 4 фазы схватки ===
export interface OverviewPhaseItem {
  tech: Technique;
  title: string;
  done: number;
  total: number;
  hasFav: boolean;
}

export interface OverviewPhase {
  label: string;
  items: OverviewPhaseItem[];
}

export const OVERVIEW_PHASES: { label: string; items: { id: number; title: string }[] }[] = [
  { label: "Стойка", items: [{ id: 21, title: "Стойка" }] },
  {
    label: "Гарды снизу",
    items: [
      { id: 1, title: "Закрытый гард" },
      { id: 3, title: "Халф гард" },
      { id: 5, title: "Батерфляй" },
      { id: 8, title: "Де ла Рива" },
    ],
  },
  {
    label: "Контроль и черепаха",
    items: [
      { id: 14, title: "Сайд контроль" },
      { id: 24, title: "Колено на животе" },
      { id: 19, title: "Черепаха" },
      { id: 22, title: "Север-юг" },
    ],
  },
  {
    label: "Доминирование и ноги",
    items: [
      { id: 16, title: "Маунт" },
      { id: 17, title: "Контроль спины" },
      { id: 300, title: "Одинарный X-гард" },
      { id: 440, title: "4/11" },
    ],
  },
];

export function buildOverviewPhases(
  progress: ProgressMap,
  favorites: FavoritesMap,
): OverviewPhase[] {
  const clusterStats = (posId: number) => {
    const pos = TECH_BY_ID[posId];
    if (!pos) return { done: 0, total: 0, hasFav: false };
    const ids = new Set<number>([posId, ...pos.chain_to]);
    for (const t of TECHNIQUES) {
      if (t.setup_from.includes(posId)) ids.add(t.id);
    }
    let done = 0;
    let hasFav = false;
    for (const id of ids) {
      if (progress[id] === "done") done++;
      if (favorites[id]) hasFav = true;
    }
    return { done, total: ids.size, hasFav };
  };

  return OVERVIEW_PHASES.map((phase) => ({
    label: phase.label,
    items: phase.items
      .filter((it) => Boolean(TECH_BY_ID[it.id]))
      .map((it) => {
        const st = clusterStats(it.id);
        return {
          tech: TECH_BY_ID[it.id],
          title: it.title,
          ...st,
        };
      }),
  }));
}
