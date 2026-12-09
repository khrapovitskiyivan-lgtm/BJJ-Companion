// === TYPES ===
// Источник данных: data/techniques.csv → scripts/build-data.mjs → generated/techniques.json
export type Belt = "white" | "blue" | "purple" | "brown" | "black";

export type Group =
  | "fundamentals"
  | "position"
  | "submission"
  | "sweep"
  | "guard_pass"
  | "takedown"
  | "transition"
  | "system"
  | "escape"
  | "retention";

export type Locale = "ru" | "en";

// Игровой стиль / архетип. Техника размечается 1–3 стилями (см. scripts/derive-styles.mjs).
export type Style =
  | "pressure_passer"
  | "speed_passer"
  | "closed_guard"
  | "open_guard"
  | "sweeper"
  | "leg_game"
  | "back_hunter"
  | "wrestler"
  | "top_control"
  | "defense_escape";

export type SafetyMode = "smart" | "safe" | "all";
export type Intensity = "light" | "medium" | "hard";
// Диагностика дневника «Что не получилось?» (single-select, необязательно)
export type StruggleTag = "grip" | "base" | "timing" | "reaction" | "unsure";
export type ProgressStatus = "not_started" | "in_progress" | "done";
export type EnergyCost = "Low" | "Med" | "High";

// Локализуемый контент техники (ru есть всегда; en добавляется этапом перевода)
export interface TechniqueContent {
  concept: string;      // зачем и почему работает
  mechanics: string;    // шаги "1) ...<br>2) ..."
  keyPoints: string;    // буллеты "• ...<br>• ..."
  when: string;         // когда применять
  mistakes: string;     // буллеты ошибок
  drills: string;       // дриллы для отработки
  injuryRisk: string;   // "Низкий" | "Средний (колено)" | "КРИТИЧНО (...)"
  tapWarning: string;   // когда стучать
  counters?: string;    // буллеты контрдействий «• ...<br>• ...»
}

export interface Technique {
  id: number;
  label: string;          // короткое разговорное имя (RU)
  title: string;          // полное имя "RU (EN)"
  nameRu: string;
  nameEn: string;
  group: Group;
  belt: Belt;
  styles: Style[];
  gi: boolean;
  noGi: boolean;
  // Легальность: true = всем поясам, false = никогда, Belt = легально С этого пояса (IBJJF-ограничения)
  legal_ibjjf_gi: boolean | Belt;
  legal_ibjjf_nogi: boolean | Belt;
  legal_adcc: boolean | Belt;
  points_ibjjf: number;
  points_adcc: number;
  tags: string[];
  aliases?: string[];     // поисковые синонимы (сленг сообщества), не показываются в UI; в сгенерированных данных всегда массив
  prerequisites: number[];
  setup_from: number[];
  common_setups: number[];
  chain_to: number[];
  counters?: number[];    // техники-ответы из базы (если это делают против тебя)
  hasCounters?: boolean;  // есть текст контр или связанные контры (для быстрого фильтра в «Что если»)
  difficulty: number;
  successRate: string;    // "70%" | "N/A"
  energyCost: EnergyCost;
  // В загруженной базе только injuryRisk/tapWarning; полные тексты разборов —
  // loadTechniqueContent / useTechniqueContent (отдельный чанк, грузится по требованию).
  content: Partial<Record<Locale, Partial<TechniqueContent>>>;
  // Монетизация (появится с платной версией)
  videoUrl?: string;
  isPremium?: boolean;
  // Bunny Stream: guid видео и уровень доступа. Заполняются build-data.
  // videoAccess: "demo" (бесплатно, выводится из стартового набора) | "pro".
  videoId?: string;
  videoAccess?: "demo" | "pro";
  // Сколько видео из Telegram-канала тренера привязано к технике (сами ссылки —
  // ленивый generated/channel-videos.json, грузит ChannelVideos на странице техники).
  channelVideoCount?: number;
}

// Цель тренировок и частота — из онбординга, влияют на рекомендации.
export type Goal = "self-defense" | "competition" | "hobby" | "health";
export type Frequency = 1 | 2 | 3 | 4;

// Период паузы тренировок (травма/отпуск/перерыв). from/until/to — yyyy-mm-dd.
// Активная пауза — та, у которой нет `to`. until — планируемая дата возврата
// (опционально, для авто-снятия). to — фактическая дата снятия.
export interface PausePeriod {
  from: string;
  until?: string;
  to?: string;
}

export interface StyleProfile {
  belt: Belt;
  gi: boolean;
  noGi: boolean;
  theme: "light" | "dark";
  locale: Locale;
  onboardingDone: boolean;
  // Согласие на обработку данных (гейт при первом запуске, до онбординга).
  // consentChoice: 'accepted' — разрешил отправку на сервер; 'local' — локальный
  // режим (на сервер не уходит ничего). consentVersion — версия согласия (bump
  // повторно показывает гейт всем). undefined = гейт ещё не пройден.
  consentChoice?: "accepted" | "local";
  consentVersion?: number;
  consentAt?: string; // ISO даты выбора
  goal?: Goal;
  frequency?: Frequency;
  // Тренировочные дни недели (0=Пн..6=Вс). undefined = дефолт Пн-Сб (обратная совместимость).
  // Из них считается план недели и «до плана осталось Y дней».
  trainingDays?: number[];
  preferredStyles?: Style[]; // выбранные игроком стили игры (заменяют «качества»)
  pauses?: PausePeriod[];    // история пауз тренировок; активная = без `to`
  // Профиль пользователя (в т.ч. из Telegram)
  name?: string;
  avatarUrl?: string;
  startedAt?: string;   // дата начала занятий BJJ (ISO)
  onboardedAt?: string; // дата прохождения онбординга (ISO)
}

export interface WorkoutConfig {
  duration: 15 | 30 | 45 | 60;
  safety: SafetyMode;
  intensity: Intensity;
  focus: Group | "all";
}

// Запись дневника тренировок — сердце «ежедневного» цикла.
export interface DiaryEntry {
  id: string;
  date: string;              // ISO (yyyy-mm-dd)
  techniqueIds: number[];    // отработанные техники (выбор из поиска)
  note?: string;             // заметка / как прошло
  intensity?: Intensity;     // интенсивность (light | medium | hard)
  wellbeing?: number;        // самочувствие 1..5
  rounds?: number;           // раундов спарринга
  injury?: string;           // заметка о травме / дискомфорте
  caughtBy?: number[];       // «Чем поймали»: сабмишены соперника (id техник)
  struggle?: StruggleTag;    // «Что не получилось?»: single-select диагностика (необязательно)
}

export interface WarmupItem {
  name: string;
  desc: string;
  duration: number;
}

export interface WorkoutDrill {
  technique: Technique;
  minutes: number;
}

export interface Workout {
  belt: Belt;
  warmup: WarmupItem[];
  warmupMinutes: number;
  drills: WorkoutDrill[];
  mainMinutes: number;
  cooldown: WarmupItem[];
  cooldownMinutes: number;
  totalMinutes: number;
  message?: string;
  // Тема сессии: якорь кластера + причина (для заголовка на маршруте отработки)
  theme?: { anchorId: number; reason: string };
}
