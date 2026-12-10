// Позиции-ситуации для раздела «Что если...» и карточек позиций.
// Единый источник пар позиций (моя сторона / сторона соперника), названия выровнены по глоссарию.

export type SituationSlot = { id: number; verb: string };
export type SituationPos = { name: string; play?: SituationSlot; vs?: SituationSlot };

export const SITUATION_BLOCKS: SituationPos[][] = [
  // Гарды: моя игра (снизу) / проход (сверху)
  [
    { name: "Закрытый гард", play: { id: 1, verb: "Играю" }, vs: { id: 2, verb: "Прохожу" } },
    { name: "Халф гард", play: { id: 3, verb: "Играю" }, vs: { id: 4, verb: "Прохожу" } },
    { name: "Батерфляй", play: { id: 5, verb: "Играю" }, vs: { id: 6, verb: "Прохожу" } },
    { name: "Спайдер гард", play: { id: 7, verb: "Играю" }, vs: { id: 444, verb: "Прохожу" } },
    { name: "Лассо-гард", play: { id: 364, verb: "Играю" }, vs: { id: 705, verb: "Прохожу" } },
    { name: "Сидячий / открытый гард", play: { id: 707, verb: "Играю" }, vs: { id: 703, verb: "Прохожу" } },
    { name: "Халф-баттерфляй", play: { id: 708, verb: "Играю" } },
    { name: "Де ла Рива", play: { id: 8, verb: "Играю" }, vs: { id: 445, verb: "Прохожу" } },
    { name: "Обратный Де ла Рива", play: { id: 9, verb: "Играю" }, vs: { id: 666, verb: "Прохожу" } },
    { name: "X-гард", play: { id: 10, verb: "Играю" }, vs: { id: 667, verb: "Прохожу" } },
    { name: "Дип халф гард", play: { id: 12, verb: "Играю" }, vs: { id: 668, verb: "Прохожу" } },
    { name: "Ворм гард", play: { id: 302, verb: "Играю" }, vs: { id: 446, verb: "Прохожу" } },
    { name: "Ворот-рукав", play: { id: 301, verb: "Играю" }, vs: { id: 669, verb: "Прохожу" } },
    { name: "Раббер гард", play: { id: 380, verb: "Играю" }, vs: { id: 670, verb: "Прохожу" } },
    { name: "Шин-ту-шин", play: { id: 648, verb: "Играю" }, vs: { id: 671, verb: "Прохожу" } },
    { name: "Обратный халф гард", play: { id: 441, verb: "Играю" }, vs: { id: 672, verb: "Прохожу" } },
    { name: "K-гард", play: { id: 630, verb: "Играю" }, vs: { id: 673, verb: "Прохожу" } },
    { name: "50/50", play: { id: 11, verb: "Играю" } },
    { name: "Коленный щит", play: { id: 381, verb: "Играю" }, vs: { id: 331, verb: "Прохожу" } },
    { name: "Локдаун", play: { id: 647, verb: "Играю" }, vs: { id: 685, verb: "Прохожу" } },
  ],
  // Доминирующие: держу (сверху) / снизу (под контролем)
  [
    { name: "Сайд контроль", play: { id: 14, verb: "Держу" }, vs: { id: 13, verb: "Под" } },
    { name: "Маунт", play: { id: 16, verb: "Держу" }, vs: { id: 15, verb: "Под" } },
    { name: "Колено на животе", play: { id: 24, verb: "Держу" }, vs: { id: 25, verb: "Под" } },
    { name: "Север-юг", play: { id: 22, verb: "Держу" }, vs: { id: 23, verb: "Под" } },
    { name: "С-маунт", play: { id: 649, verb: "Держу" }, vs: { id: 674, verb: "Под" } },
    { name: "Обратный маунт", play: { id: 437, verb: "Держу" }, vs: { id: 675, verb: "Под" } },
    { name: "Кеса гатаме", play: { id: 366, verb: "Держу" }, vs: { id: 676, verb: "Под" } },
    { name: "Борцовское удержание", play: { id: 438, verb: "Держу" }, vs: { id: 677, verb: "Под" } },
    { name: "Распятие", play: { id: 346, verb: "Держу" }, vs: { id: 678, verb: "Под" } },
    { name: "Хэдквортерс (HQ)", play: { id: 704, verb: "Прохожу" } },
  ],
  // Спина и черепаха
  [
    { name: "Спина", play: { id: 17, verb: "Держу" }, vs: { id: 18, verb: "Защита" } },
    { name: "Черепаха", play: { id: 19, verb: "Атакую" }, vs: { id: 20, verb: "Защита" } },
    { name: "Треугольник на корпус", play: { id: 632, verb: "Держу" }, vs: { id: 679, verb: "Защита" } },
    { name: "Фронт-хедлок", play: { id: 610, verb: "Держу" }, vs: { id: 680, verb: "Защита" } },
    { name: "Позиция Трак", play: { id: 714, verb: "Атакую" } },
    { name: "Краб-райд", play: { id: 715, verb: "Атакую" } },
  ],
  // Ножные позиции
  [
    { name: "Одинарный X-гард", play: { id: 300, verb: "Атакую" }, vs: { id: 683, verb: "Защита" } },
    { name: "Аши-гарами", play: { id: 305, verb: "Атакую" }, vs: { id: 681, verb: "Защита" } },
    { name: "Задний аши-гарами", play: { id: 367, verb: "Атакую" }, vs: { id: 682, verb: "Защита" } },
    { name: "4/11", play: { id: 440, verb: "Атакую" }, vs: { id: 686, verb: "Защита" } },
    { name: "Бэксайд 50/50", play: { id: 635, verb: "Атакую" }, vs: { id: 684, verb: "Защита" } },
  ],
  // Стойка
  [{ name: "Стойка", play: { id: 21, verb: "Начать" } }],
];

function formatSlotLabel(posName: string, verb: string): string {
  // Для кнопки «Под» в шапке читаемее «снизу»
  const readable = verb === "Под" ? "снизу" : verb.toLowerCase();
  return `${posName}: ${readable}`;
}

// id -> подпись для шапки детали ситуации
export const SITUATION_SLOT_LABEL: Record<number, string> = {};
// id -> парная сторона той же позиции
const PAIRED_MAP: Record<number, { id: number; name: string; verb: string; label: string }> = {};

for (const block of SITUATION_BLOCKS) {
  for (const p of block) {
    if (p.play) SITUATION_SLOT_LABEL[p.play.id] = formatSlotLabel(p.name, p.play.verb);
    if (p.vs) SITUATION_SLOT_LABEL[p.vs.id] = formatSlotLabel(p.name, p.vs.verb);
    if (p.play && p.vs) {
      PAIRED_MAP[p.play.id] = {
        id: p.vs.id,
        name: p.name,
        verb: p.vs.verb,
        label: formatSlotLabel(p.name, p.vs.verb),
      };
      PAIRED_MAP[p.vs.id] = {
        id: p.play.id,
        name: p.name,
        verb: p.play.verb,
        label: formatSlotLabel(p.name, p.play.verb),
      };
    }
  }
}

export function getPairedSituation(positionId: number) {
  return PAIRED_MAP[positionId] ?? null;
}

export function isSituationPosition(positionId: number): boolean {
  return positionId in SITUATION_SLOT_LABEL;
}
