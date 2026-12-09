// Мобильная 2-колоночная зональная раскладка карты /map (макс. ширина 316px под 375px экран).
// Два режима:
//   1) «Цепочка» (layoutFlow): сверху Откуда попадаешь -> центр (Фокус) -> Что дальше ->
//      Сабмишны: финиш -> Контры соперника -> Альтернативы. Каждая зона ограничена 4 узлами
//      (2 ряда x 2 колонки) с кнопкой «+ Ещё N», разворачивающейся строго вниз без сжатия зума.
//   2) «Обзор» (layoutOverview): 2-колоночная карта ключевых позиций по фазам схватки.
import type { Node, Edge } from "@xyflow/react";
import type { Belt, Group, Technique } from "../../../lib/bjj/types";
import type { FavoritesMap, ProgressMap } from "../../../lib/bjj/store";
import { TECHNIQUES, TECH_BY_ID } from "../../../lib/bjj/data";
import { BELT_ORDER } from "../../../lib/bjj/constants";

export const NODE_W = 152;
export const NODE_H = 74;
export const FOCUS_W = 224;
export const FOCUS_H = 78;

const GAP_X = 12;          // 152*2 + 12 = 316px (влазит в 341px холст при зуме ~0.95)
const ROW_GAP = 16;        // вертикальный зазор между рядами одной зоны
const ZONE_GAP_Y = 58;     // вертикальный отступ зоны от фокуса / соседней зоны
const LABEL_H = 22;        // высота пилюли-заголовка зоны
const MORE_H = 34;         // высота кнопки «+ Ещё N»
const MAX_PER_ROW = 2;     // строго 2 колонки для мобильной читаемости
export const ZONE_CAP = 4; // стартовый лимит узлов в зоне (2 ряда x 2)

export type ZoneKey = "up" | "down" | "subs" | "counters" | "alts";
export type ZoneFilter = "all" | "up" | "down" | "counters" | "alts";
export type EdgeKind = "setup" | "chain" | "counter" | "alt";

export interface TechNodeData extends Record<string, unknown> {
  tech: Technique;
  isFocus?: boolean;
  zone?: ZoneKey;
}

export interface MoreNodeData extends Record<string, unknown> {
  zone: ZoneKey;
  hiddenCount: number;
  expanded: boolean;
}

export interface OverviewNodeData extends Record<string, unknown> {
  tech: Technique;
  title: string;
  done: number;
  total: number;
  hasFav: boolean;
}

export interface FlowZones {
  up: Technique[];        // setup_from
  down: Technique[];      // chain_to без сабмишнов
  subs: Technique[];      // chain_to сабмишны
  counters: Technique[];  // защита и контры против этой техники
  alts: Technique[];      // альтернативы (та же группа, общий вход)
}

export interface FlowLayoutOptions {
  zoneFilter?: ZoneFilter;
  expandedZones?: Set<ZoneKey>;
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

// Собрать зоны соседства фокусной техники (включая новые counters)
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

  const take = (ids: number[]) =>
    ids
      .filter((id) => !seen.has(id) && TECH_BY_ID[id] && passProgress(TECH_BY_ID[id]))
      .map((id) => {
        seen.add(id);
        return TECH_BY_ID[id];
      });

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

function mkTechNode(
  t: Technique,
  x: number,
  y: number,
  extra?: { isFocus?: boolean; zone?: ZoneKey },
): Node<TechNodeData> {
  const w = extra?.isFocus ? FOCUS_W : NODE_W;
  const h = extra?.isFocus ? FOCUS_H : NODE_H;
  return {
    id: String(t.id),
    type: "tech",
    position: { x, y },
    width: w,
    height: h,
    measured: { width: w, height: h },
    data: { tech: t, isFocus: extra?.isFocus, zone: extra?.zone },
  };
}

function mkLabel(id: string, text: string, y: number, tone?: "default" | "primary" | "warn"): Node {
  const w = 220;
  return {
    id,
    type: "zone",
    position: { x: -w / 2, y },
    width: w,
    height: LABEL_H,
    measured: { width: w, height: LABEL_H },
    selectable: false,
    focusable: false,
    data: { text, tone: tone ?? "default" },
  };
}

function mkMoreNode(zone: ZoneKey, hiddenCount: number, expanded: boolean, y: number): Node<MoreNodeData> {
  const w = 148;
  return {
    id: `more-${zone}`,
    type: "more",
    position: { x: -w / 2, y },
    width: w,
    height: MORE_H,
    measured: { width: w, height: MORE_H },
    selectable: false,
    data: { zone, hiddenCount, expanded },
  };
}

function layoutRows(
  items: Technique[],
  startY: number,
  dir: 1 | -1,
  zone: ZoneKey,
): { nodes: Node<TechNodeData>[]; rowCount: number } {
  const out: Node<TechNodeData>[] = [];
  const rowCount = Math.ceil(items.length / MAX_PER_ROW);
  for (let i = 0; i < items.length; i += MAX_PER_ROW) {
    const row = items.slice(i, i + MAX_PER_ROW);
    const rowW = row.length * NODE_W + (row.length - 1) * GAP_X;
    const rowIdx = Math.floor(i / MAX_PER_ROW);
    const y = startY + dir * rowIdx * (NODE_H + ROW_GAP);
    row.forEach((t, j) => {
      out.push(mkTechNode(t, -rowW / 2 + j * (NODE_W + GAP_X), y, { zone }));
    });
  }
  return { nodes: out, rowCount };
}

export interface FlowLayoutResult {
  nodes: Node[];
  edges: Edge[];
  zones: FlowZones;
}

// Построить positioned nodes+edges для фокусной техники (2 колонки, ширина <= 316px).
export function layoutFlow(focus: Technique, opts?: FlowLayoutOptions): FlowLayoutResult {
  const zones = collectZones(focus, opts);
  const filter = opts?.zoneFilter ?? "all";
  const expanded = opts?.expandedZones ?? new Set<ZoneKey>();

  const nodes: Node[] = [mkTechNode(focus, -FOCUS_W / 2, -FOCUS_H / 2, { isFocus: true })];
  const edges: Edge[] = [];
  let ei = 0;
  const edge = (from: number, to: number, kind: EdgeKind) =>
    edges.push({ id: `e${ei++}`, source: String(from), target: String(to), data: { kind } });

  const sliceFor = (zone: ZoneKey, list: Technique[]) => {
    // При активном фильтре конкретной зоны показываем её целиком
    if (filter !== "all" || expanded.has(zone) || list.length <= ZONE_CAP) {
      return { visible: list, hiddenCount: 0, canToggle: filter === "all" && list.length > ZONE_CAP };
    }
    return {
      visible: list.slice(0, ZONE_CAP),
      hiddenCount: list.length - ZONE_CAP,
      canToggle: true,
    };
  };

  // 1. ВЕРХ: Откуда попадаешь (растёт вверх)
  if ((filter === "all" || filter === "up") && zones.up.length) {
    const { visible, hiddenCount, canToggle } = sliceFor("up", zones.up);
    const upStartY = -FOCUS_H / 2 - ZONE_GAP_Y - NODE_H;
    const { nodes: upNodes, rowCount } = layoutRows(visible, upStartY, -1, "up");
    nodes.push(...upNodes);
    const topY = upStartY - (rowCount - 1) * (NODE_H + ROW_GAP);
    if (canToggle) {
      nodes.push(mkMoreNode("up", hiddenCount, expanded.has("up"), topY - MORE_H - 12));
      nodes.push(mkLabel("zl-up", `Откуда попадаешь (${zones.up.length})`, topY - MORE_H - 12 - LABEL_H - 10));
    } else {
      nodes.push(mkLabel("zl-up", `Откуда попадаешь (${zones.up.length})`, topY - LABEL_H - 12));
    }
    for (const t of visible) edge(t.id, focus.id, "setup");
  }

  // Нижний курсор: зоны ниже фокуса складываются последовательно вниз в 2 колонки
  let cursorY = FOCUS_H / 2 + ZONE_GAP_Y;

  const appendDownZone = (
    zone: ZoneKey,
    title: string,
    list: Technique[],
    edgeKind: EdgeKind,
    tone: "default" | "primary" | "warn" = "default",
  ) => {
    if (!list.length) return;
    const { visible, hiddenCount, canToggle } = sliceFor(zone, list);
    nodes.push(mkLabel(`zl-${zone}`, `${title} (${list.length})`, cursorY - LABEL_H - 10, tone));
    const { nodes: zNodes, rowCount } = layoutRows(visible, cursorY, 1, zone);
    nodes.push(...zNodes);
    for (const t of visible) edge(focus.id, t.id, edgeKind);
    cursorY += rowCount * NODE_H + Math.max(0, rowCount - 1) * ROW_GAP;
    if (canToggle) {
      cursorY += 12;
      nodes.push(mkMoreNode(zone, hiddenCount, expanded.has(zone), cursorY));
      cursorY += MORE_H;
    }
    cursorY += ZONE_GAP_Y;
  };

  // 2. Что дальше
  if (filter === "all" || filter === "down") {
    appendDownZone("down", "Что дальше", zones.down, "chain", "primary");
    appendDownZone("subs", "Сабмишны: финиш", zones.subs, "chain", "primary");
  }

  // 3. Контры соперника
  if (filter === "all" || filter === "counters") {
    appendDownZone("counters", "Контры соперника", zones.counters, "counter", "warn");
  }

  // 4. Альтернативы (теперь внизу в 2 колонки, не раздувают ширину!)
  if (filter === "all" || filter === "alts") {
    appendDownZone("alts", "Альтернативы", zones.alts, "alt", "default");
  }

  return { nodes, edges, zones };
}

// === РЕЖИМ «ОБЗОР»: карта ключевых позиций по фазам схватки ===
interface OverviewRowSpec {
  label: string;
  items: { id: number; title: string }[];
}

const OVERVIEW_PHASES: OverviewRowSpec[] = [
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

const OVERVIEW_EDGES: [number, number][] = [
  [21, 1],
  [21, 3],
  [1, 14],
  [3, 14],
  [5, 300],
  [8, 300],
  [14, 16],
  [14, 24],
  [19, 17],
  [24, 16],
  [300, 440],
];

export function layoutOverview(
  progress: ProgressMap,
  favorites: FavoritesMap,
): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  let cursorY = 0;

  // Подсчёт техник в 1-хоп окрестности позиции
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

  for (let pi = 0; pi < OVERVIEW_PHASES.length; pi++) {
    const phase = OVERVIEW_PHASES[pi];
    nodes.push(mkLabel(`ov-lbl-${pi}`, phase.label, cursorY, "default"));
    cursorY += LABEL_H + 10;

    const valid = phase.items.filter((it) => Boolean(TECH_BY_ID[it.id]));
    for (let i = 0; i < valid.length; i += MAX_PER_ROW) {
      const row = valid.slice(i, i + MAX_PER_ROW);
      const rowW = row.length * NODE_W + (row.length - 1) * GAP_X;
      row.forEach((it, j) => {
        const tech = TECH_BY_ID[it.id];
        const st = clusterStats(it.id);
        nodes.push({
          id: String(it.id),
          type: "overview",
          position: { x: -rowW / 2 + j * (NODE_W + GAP_X), y: cursorY },
          width: NODE_W,
          height: NODE_H,
          measured: { width: NODE_W, height: NODE_H },
          data: {
            tech,
            title: it.title,
            done: st.done,
            total: st.total,
            hasFav: st.hasFav,
          } satisfies OverviewNodeData,
        });
      });
      cursorY += NODE_H + ROW_GAP;
    }
    cursorY += 28;
  }

  let ei = 0;
  for (const [s, t] of OVERVIEW_EDGES) {
    if (TECH_BY_ID[s] && TECH_BY_ID[t]) {
      edges.push({ id: `oe${ei++}`, source: String(s), target: String(t), data: { kind: "chain" } });
    }
  }

  return { nodes, edges };
}
