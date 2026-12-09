// === CONSTANTS === (перенесено 1-в-1 из bjj-map/index.html)
import type { Belt, Group, Style, WarmupItem } from "./types";

// === ИГРОВЫЕ СТИЛИ (архетипы) ===
// icon — имя lucide-иконки (компонент подбирается в STYLE_ICONS, src/lib/bjj/styleIcons.ts)
export const STYLE_ORDER: Style[] = [
  "pressure_passer", "speed_passer", "closed_guard", "open_guard", "sweeper",
  "leg_game", "back_hunter", "wrestler", "top_control", "defense_escape",
];

export const STYLE_META: Record<Style, { ru: string; en: string; desc: string; icon: string }> = {
  pressure_passer: { ru: "Прессинг-пассер", en: "Pressure passer", desc: "Тяжёлый верх, продавливание", icon: "Anvil" },
  speed_passer: { ru: "Скоростной пассер", en: "Speed passer", desc: "Обход, движение, тореадо", icon: "Wind" },
  closed_guard: { ru: "Закрытый гард", en: "Closed guard", desc: "Атаки и свипы из закрытого гарда", icon: "Lock" },
  open_guard: { ru: "Открытый гард", en: "Open guard", desc: "Рамки ногами, дистанция", icon: "Frame" },
  sweeper: { ru: "Свипер", en: "Sweeper", desc: "Перевороты снизу наверх", icon: "RotateCw" },
  leg_game: { ru: "Игра ног", en: "Leg game", desc: "Леглоки, атаки на ноги", icon: "Footprints" },
  back_hunter: { ru: "Бэк-хантер", en: "Back hunter", desc: "Выход на спину и удушения", icon: "Crosshair" },
  wrestler: { ru: "Борец / тейкдауны", en: "Wrestler", desc: "Стойка, тейкдауны, скрэмбл", icon: "Grab" },
  top_control: { ru: "Контроль сверху", en: "Top control", desc: "Доминирование и сабмишны", icon: "Crown" },
  defense_escape: { ru: "Защита и выход", en: "Defense & escape", desc: "Выживание, выходы", icon: "Shield" },
};

export const BELT_ORDER: Belt[] = ["white", "blue", "purple", "brown", "black"];

// Дни недели (0=Пн..6=Вс) для настройки тренировочных дней
export const WEEKDAY_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
export const DEFAULT_TRAINING_DAYS = [0, 1, 2, 3, 4, 5]; // Пн-Сб, воскресенье выходной

export const BELT_LABEL: Record<Belt, string> = {
  white: "Белый",
  blue: "Синий",
  purple: "Пурпурный",
  brown: "Коричневый",
  black: "Чёрный",
};

// Родительный падеж для формулировок «легально с ... пояса»
export const BELT_GENITIVE: Record<Belt, string> = {
  white: "белого",
  blue: "синего",
  purple: "пурпурного",
  brown: "коричневого",
  black: "чёрного",
};

export const BELT_LABEL_EN: Record<Belt, string> = {
  white: "White",
  blue: "Blue",
  purple: "Purple",
  brown: "Brown",
  black: "Black",
};

export const GROUP_LABEL: Record<Group, string> = {
  fundamentals: "База",
  position: "Позиция",
  submission: "Сабмишн",
  sweep: "Свип",
  guard_pass: "Проход гарда",
  takedown: "Тейкдаун",
  transition: "Переход",
  system: "Система",
  escape: "Выход",
  retention: "Удержание гарда",
};

export const GROUP_LABEL_EN: Record<Group, string> = {
  fundamentals: "Fundamentals",
  position: "Position",
  submission: "Submission",
  sweep: "Sweep",
  guard_pass: "Guard Pass",
  takedown: "Takedown",
  transition: "Transition",
  system: "System",
  escape: "Escapes",
  retention: "Guard Retention",
};

// Максимальная сложность по поясу — из оригинала
export const MAX_DIFFICULTY_BY_BELT: Record<Belt, number> = {
  white: 2,
  blue: 3,
  purple: 4,
  brown: 5,
  black: 5,
};

// === РАЗМИНКА ПО ПОЯСУ ===
export const WARMUP_BY_BELT: Record<Belt, WarmupItem[]> = {
  white: [
    { name: "Суставная гимнастика", desc: "Вращения шеи, плеч, локтей, кистей, таза, коленей и голеностопов", duration: 3 },
    { name: "Креветка", desc: "20 повторений в каждую сторону, не отрывай локти от корпуса", duration: 2 },
    { name: "Мост", desc: "20 повторений, тяни руку по диагонали за противоположное плечо", duration: 2 },
    { name: "Технический подъём", desc: "10 повторений в каждую сторону с защитой головы", duration: 2 },
  ],
  blue: [
    { name: "Суставная гимнастика", desc: "Вращения всех суставов и мягкая разминка шеи и плеч", duration: 3 },
    { name: "Креветка + вставка колена", desc: "20 повторений с возвратом в закрытый гард", duration: 2 },
    { name: "Мост с переворотом", desc: "15 повторений на каждую сторону через плечо", duration: 2 },
    { name: "Технический подъём + спрол", desc: "10 технических подъёмов и 5 спролов подряд", duration: 2 },
    { name: "Шаги тореадо и нислайс (соло)", desc: "По 5 повторений на сторону с контролем бэйса", duration: 2 },
  ],
  purple: [
    { name: "Суставная гимнастика + мобильность", desc: "Вращения суставов и раскрытие тазобедренных", duration: 3 },
    { name: "Креветка + инверт", desc: "15 креветок и 5 контролируемых инвертов через плечо", duration: 2 },
    { name: "Гранби ролл", desc: "10 повторений по лопаткам в каждую сторону", duration: 2 },
    { name: "Беримболо (соло)", desc: "Выход в инверт под беримболо, по 10 на сторону", duration: 2 },
    { name: "Технический подъём + спрол + стойка", desc: "5 кругов: подъём, спрол, смена уровня в стойке", duration: 2 },
  ],
  brown: [
    { name: "Динамическая разминка", desc: "Суставы, мобильность таза и лёгкая работа в паре", duration: 3 },
    { name: "Креветка, инверт и гранби ролл", desc: "Непрерывная связка в движении по мату", duration: 3 },
    { name: "Беримболо с выходом на спину", desc: "10 плавных повторений с контролем бёдер", duration: 2 },
    { name: "Арм драг с выходом на спину", desc: "С партнёром или теневой дрилл, по 10 на сторону", duration: 2 },
    { name: "Стойка и перемещения", desc: "Смена уровней, спролы, работа ног без скрещивания", duration: 2 },
  ],
  black: [
    { name: "Динамическая разминка", desc: "Суставы, мобильность и свободные перемещения на мате", duration: 3 },
    { name: "Креветка, инверт и удержание гарда", desc: "Плавный соло-поток на подвижность таза и плеч", duration: 3 },
    { name: "Тейкдауны + связка проходов", desc: "5 кругов: смена уровня, вход, проход гарда", duration: 2 },
    { name: "Входы в аши-гарами и леглоки", desc: "10 контролируемых входов с фиксацией колена", duration: 2 },
    { name: "Стойка и борцовские перемещения", desc: "Темповая работа по кругу со спролами", duration: 2 },
  ],
};

export const COOLDOWN_BY_BELT: Record<Belt, WarmupItem[]> = {
  white: [
    { name: "Растяжка шеи и плеч", desc: "Медленные наклоны, по 30 сек на сторону", duration: 2 },
    { name: "Растяжка бёдер и паха", desc: "Бабочка и голубь, по 30 сек без рывков", duration: 2 },
    { name: "Растяжка спины", desc: "Поза ребёнка и кошка-корова, 1 мин", duration: 1 },
    { name: "Спокойное дыхание", desc: "Ритм 4-7-8, 5 спокойных циклов", duration: 2 },
  ],
  blue: [
    { name: "Растяжка шеи, плеч и спины", desc: "Плавные наклоны головы, скручивание лёжа", duration: 2 },
    { name: "Растяжка бёдер", desc: "Выпад, голубь и бабочка по 40 сек", duration: 3 },
    { name: "Растяжка задней поверхности бедра", desc: "Спокойные наклоны сидя к прямым ногам", duration: 2 },
    { name: "Мобильность голеностопов", desc: "Круговые вращения и мягкий выпад коленом вперёд", duration: 1 },
    { name: "Дыхание и восстановление", desc: "Ритм 4-7-8 с длинным выдохом, снижение пульса", duration: 2 },
  ],
  purple: [
    { name: "Растяжка плечевого пояса", desc: "Раскрытие груди у стены и вытяжение плеч на мате", duration: 3 },
    { name: "Растяжка бёдер и паха", desc: "Голубь, 90/90 на тазобедренные, бабочка", duration: 3 },
    { name: "Растяжка спины", desc: "Скручивания лёжа на спине и поза ребёнка", duration: 2 },
    { name: "Мобильность голеностопов и коленей", desc: "Мягкая посадка на пятки и вращения стоп", duration: 2 },
    { name: "Спокойное дыхание", desc: "Дыхание носом с длинным выдохом, снижение пульса", duration: 2 },
  ],
  brown: [
    { name: "Общая растяжка после спаррингов", desc: "Шея, грудной отдел, поясница и задняя цепь", duration: 5 },
    { name: "ПНФ-растяжка бёдер", desc: "Чередование мягкого напряжения (5 сек) и расслабления", duration: 3 },
    { name: "Работа с массажным роликом", desc: "Прокатка спины, ягодиц и бёдер без боли", duration: 3 },
    { name: "Восстановление дыхания", desc: "Спокойное дыхание животом лёжа на спине", duration: 3 },
  ],
  black: [
    { name: "Декомпрессия спины и таза", desc: "Скручивания лёжа, поза ребёнка, расслабление поясницы", duration: 5 },
    { name: "ПНФ-растяжка бёдер и плеч", desc: "С партнёром или самостоятельно, без форсирования", duration: 4 },
    { name: "Массажный ролик и мобильность", desc: "Прокатка широчайших, ягодиц и икр", duration: 3 },
    { name: "Дыхание и разбор раундов", desc: "Спокойное дыхание носом, отметь 1-2 момента с тренировки", duration: 3 },
  ],
};
