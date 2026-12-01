// === Рекомендательный движок: «что учить дальше» ===
// Работает на графе пререквизитов + прогрессе пользователя.
import type { Belt, Goal, Style, Technique } from "./types";
import type { ProgressMap } from "./store";
import { BELT_ORDER } from "./constants";
import { TECH_BY_ID } from "./data";

const beltIdx = (b: Belt) => BELT_ORDER.indexOf(b);

function isLegalForBelt(legal: boolean | Belt, userBelt: Belt): boolean {
  if (typeof legal === "boolean") return legal;
  return beltIdx(userBelt) >= beltIdx(legal);
}

// Готовность техники: сколько её пререквизитов освоено
export function readiness(t: Technique, progress: ProgressMap): { done: number; total: number; frac: number } {
  const total = t.prerequisites.length;
  if (total === 0) return { done: 0, total: 0, frac: 1 };
  const done = t.prerequisites.filter((p) => progress[p] === "done").length;
  return { done, total, frac: done / total };
}

// Техника «разблокирована»: все пререквизиты освоены
export function isUnlocked(t: Technique, progress: ProgressMap): boolean {
  return t.prerequisites.every((p) => progress[p] === "done");
}

// Текущий фокус: техника в процессе (первая по порядку пояса/сложности)
export function currentFocus(techniques: Technique[], progress: ProgressMap): Technique | null {
  const inProgress = techniques.filter((t) => progress[t.id] === "in_progress");
  if (!inProgress.length) return null;
  inProgress.sort((a, b) => beltIdx(a.belt) - beltIdx(b.belt) || a.difficulty - b.difficulty);
  return inProgress[0];
}

// Бонус техники под цель тренировок (мягкий приоритет сортировки, не фильтр)
export function goalScore(
  t: Technique,
  opts?: { goal?: Goal; gi?: boolean; noGi?: boolean },
  userBelt: Belt = "white",
): number {
  if (!opts?.goal) return 0;
  if (opts.goal === "self-defense") {
    let s = 0;
    if (t.group === "escape" || t.group === "takedown") s += 2;
    if (t.tags.includes("fundamental")) s += 1;
    return s;
  }
  if (opts.goal === "competition") {
    let s = 0;
    const legal = opts.gi !== false ? isLegalForBelt(t.legal_ibjjf_gi, userBelt) : isLegalForBelt(t.legal_ibjjf_nogi, userBelt);
    if (t.points_ibjjf > 0 && legal) s += 2;
    if (t.legal_adcc) s += 1;
    return s;
  }
  if (opts.goal === "health") {
    // Здоровье/долголетие: выживание + фундамент вверх, высокий риск для суставов/шеи вниз
    let s = 0;
    if (t.group === "escape" || t.group === "retention") s += 2;
    if (t.tags.includes("fundamental")) s += 1;
    const critical = (t.content?.ru?.injuryRisk ?? "").startsWith("КРИТИЧНО");
    if (critical || t.tags.includes("leg_locks") || t.tags.includes("spinal_lock")) s -= 2;
    return s;
  }
  return 0; // hobby: разнообразие уже даёт round-robin по группам
}

// Следующая цель: не начатая, разблокированная, в пределах пояса пользователя.
// Сортировка: пояс ↑, сложность ↑; разнообразие групп - round-robin.
export function nextToLearn(
  techniques: Technique[],
  progress: ProgressMap,
  userBelt: Belt,
  count = 5,
  opts?: { goal?: Goal; gi?: boolean; noGi?: boolean },
): Technique[] {
  const myIdx = beltIdx(userBelt);
  const doneCount = Object.values(progress).filter((s) => s === "done").length;
  const wantGi = opts?.gi;
  const wantNoGi = opts?.noGi;
  const matchesFormat = (t: Technique) => {
    if (wantGi === undefined && wantNoGi === undefined) return true;
    const giOk = wantGi !== false && t.gi;
    const noGiOk = wantNoGi !== false && t.noGi;
    return giOk || noGiOk;
  };
  const candidates = techniques.filter(
    (t) =>
      (progress[t.id] ?? "not_started") === "not_started" &&
      beltIdx(t.belt) <= myIdx &&
      matchesFormat(t) &&
      isUnlocked(t, progress),
  );
  // Новичку с белым поясом (< 5 освоенных техник) не ставим болевые на ноги в топ-рекомендации 1-го дня
  const beginnerPenalty = (t: Technique) =>
    userBelt === "white" && doneCount < 5 && t.tags.includes("leg_locks") ? -3 : 0;

  candidates.sort(
    (a, b) =>
      goalScore(b, opts, userBelt) + beginnerPenalty(b) - (goalScore(a, opts, userBelt) + beginnerPenalty(a)) ||
      beltIdx(a.belt) - beltIdx(b.belt) ||
      a.difficulty - b.difficulty,
  );
  // round-robin по группам, чтобы не рекомендовать 5 сабмишенов подряд
  const byGroup = new Map<string, Technique[]>();
  for (const t of candidates) {
    if (!byGroup.has(t.group)) byGroup.set(t.group, []);
    byGroup.get(t.group)!.push(t);
  }
  const out: Technique[] = [];
  const queues = [...byGroup.values()];
  let qi = 0;
  while (out.length < count && queues.some((q) => q.length)) {
    const q = queues[qi % queues.length];
    qi++;
    const t = q.shift();
    if (t) out.push(t);
  }
  return out;
}

// Ближайшие к изучению техники конкретного стиля (для фичи «Разрыв»)
export function nextForStyle(
  techniques: Technique[],
  progress: ProgressMap,
  userBelt: Belt,
  style: Style,
  count = 3,
): Technique[] {
  const myIdx = beltIdx(userBelt);
  return techniques
    .filter(
      (t) =>
        t.styles.includes(style) &&
        (progress[t.id] ?? "not_started") === "not_started" &&
        beltIdx(t.belt) <= myIdx &&
        isUnlocked(t, progress),
    )
    .sort((a, b) => beltIdx(a.belt) - beltIdx(b.belt) || a.difficulty - b.difficulty)
    .slice(0, count);
}

// Путь обучения к цели: ЛИНЕЙНАЯ цепочка «от фундамента к цели».
// На каждом шаге поднимаемся к ОДНОМУ непройденному пререквизиту — самому
// фундаментальному (ниже пояс, затем ниже сложность). Не собираем всё дерево:
// граф пререквизитов плотный/цикличный, полный обход давал путь на 10-30 техник.
// Циклы отсекаются visited. Длина ограничена MAX_PATH_LEN на всякий случай.
const MAX_PATH_LEN = 6;
export function learningPath(target: Technique, progress: ProgressMap): Technique[] {
  const chain: Technique[] = [];
  const visited = new Set<number>();
  let current: Technique | undefined = target;

  while (current && !visited.has(current.id) && chain.length < MAX_PATH_LEN) {
    visited.add(current.id);
    chain.push(current);
    // непройденные пререквизиты, ещё не попавшие в цепочку
    const prereqs: Technique[] = current.prerequisites
      .map((id) => TECH_BY_ID[id])
      .filter((p): p is Technique => !!p && progress[p.id] !== "done" && !visited.has(p.id));
    if (!prereqs.length) break;
    // самый фундаментальный — ниже пояс, затем ниже сложность
    prereqs.sort((a, b) => beltIdx(a.belt) - beltIdx(b.belt) || a.difficulty - b.difficulty);
    current = prereqs[0];
  }

  return chain.reverse(); // от фундамента к цели: target — последним
}
