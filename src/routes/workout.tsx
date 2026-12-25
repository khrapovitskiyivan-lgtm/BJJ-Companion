import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/bjj/AppShell";
import { TechniqueCard } from "@/components/bjj/TechniqueCard";
import { Scenarios } from "@/components/bjj/Scenarios";
import { useDiary, useProfile, useProgress, useFavorites } from "@/lib/bjj/store";
import { generateWorkout, generateWorkoutFromDiary } from "@/lib/bjj/workout";
import { track } from "@/lib/bjj/telemetry";
import { GROUP_LABEL } from "@/lib/bjj/constants";
import { TECH_BY_ID } from "@/lib/bjj/data";
import type {
  Group,
  Intensity,
  SafetyMode,
  Workout,
  WorkoutConfig,
} from "@/lib/bjj/types";
import { BackButton, Button, buttonClass, Chip, FilterRow, PageHeader } from "@/components/bjj/ui";
import { unlockAudio } from "@/lib/bjj/sound";
import { haptic } from "@/lib/telegram";
import { WorkoutRunner } from "@/components/bjj/WorkoutRunner";
import {
  ArrowRight,
  ChevronDown,
  Flame,
  NotebookPen,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Swords,
  Timer,
  UserRound,
} from "lucide-react";

export const Route = createFileRoute("/workout")({
  component: WorkoutPage,
  // Вкладка, активный сценарий, режим раннера и источник подбора в search-параметрах:
  // переживают уход на карточку техники и возврат. ?src=diary — вход из «Моей игры»
  // («Хочу и тренирую») сразу на готовый план по дневнику.
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: "scenarios"; s?: string; run?: boolean; src?: "diary" } => {
    const out: { tab?: "scenarios"; s?: string; run?: boolean; src?: "diary" } = {};
    if (search.tab === "scenarios") out.tab = "scenarios";
    if (typeof search.s === "string" && search.s) out.s = search.s;
    if (search.run === true || search.run === "true") out.run = true;
    if (search.src === "diary") out.src = "diary";
    return out;
  },
});

const DURATIONS: WorkoutConfig["duration"][] = [15, 30, 45, 60];
const INTENSITIES: { value: Intensity; label: string }[] = [
  { value: "light", label: "Лёгкая" },
  { value: "medium", label: "Средняя" },
  { value: "hard", label: "Жёсткая" },
];
const SAFETY: { value: SafetyMode; label: string; desc: string }[] = [
  { value: "smart", label: "Умный", desc: "Ограничения по поясу" },
  { value: "safe", label: "Безопасный", desc: "Без сложных и опасных" },
  { value: "all", label: "Все", desc: "Без ограничений" },
];
const FOCUSES: (Group | "all")[] = [
  "all",
  "position",
  "guard_pass",
  "submission",
  "sweep",
  "takedown",
  "transition",
  "escape",
];

function WorkoutPage() {
  const { tab: tabParam, s, run, src } = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab = tabParam ?? "generator";
  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          kicker="Отработка"
          title={tab === "generator" ? "Умная отработка" : "Отработка сценариев"}
          className="px-1"
        />

        {tab === "generator" ? (
          <WorkoutGenerator
            running={!!run}
            initialSource={src}
            onRun={() => navigate({ search: (prev) => ({ ...prev, run: true }) })}
            onExitRun={() => navigate({ search: (prev) => (prev.src ? { src: prev.src } : {}) })}
            onOpenScenarios={() =>
              navigate({ search: (prev) => ({ ...(prev.src ? { src: prev.src } : {}), tab: "scenarios" }) })
            }
          />
        ) : (
          <div className="space-y-4">
            <BackButton
              label="К генератору"
              onClick={() => navigate({ search: (prev) => (prev.src ? { src: prev.src } : {}) })}
            />
            <Scenarios
              activeId={s}
              onSelect={(id) => navigate({ search: { tab: "scenarios", s: id } })}
              onExit={() => navigate({ search: { tab: "scenarios" } })}
            />
          </div>
        )}
      </div>
    </AppShell>
  );
}

// Кэш сгенерированной отработки на время сессии: переживает уход на карточку
// техники и возврат (иначе «назад» перегенерировало бы отработку). Как в library.
let workoutCache: { workout: Workout; config: WorkoutConfig; source: "profile" | "diary" } | null = null;

function WorkoutGenerator({
  running,
  initialSource,
  onRun,
  onExitRun,
  onOpenScenarios,
}: {
  running: boolean;
  initialSource?: "diary";
  onRun: () => void;
  onExitRun: () => void;
  onOpenScenarios: () => void;
}) {
  const { profile, hydrated: profileHydrated } = useProfile();
  const { progress, cycleStatus, hydrated: progressHydrated } = useProgress();
  const { entries, hydrated: diaryHydrated } = useDiary();
  const { favorites } = useFavorites();
  // Генерация зависит от всех трёх сторов: ждём полной гидратации
  const hydrated = profileHydrated && progressHydrated && diaryHydrated;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const autoStartRef = useRef(false);

  const [config, setConfig] = useState<WorkoutConfig>(
    () =>
      workoutCache?.config ?? {
        duration: 45,
        intensity: "medium",
        safety: "smart",
        focus: "all",
      },
  );
  // Источник подбора техник: профиль (пояс/цель) или дневник (что реально отрабатывал).
  // Явный ?src= из «Моей игры» важнее кэша.
  const [source, setSource] = useState<"profile" | "diary">(
    () => initialSource ?? workoutCache?.source ?? "profile",
  );
  // Кэш с другим источником не подходит: ?src=diary должен дать план по дневнику
  const [workout, setWorkout] = useState<Workout | null>(() =>
    initialSource && workoutCache && workoutCache.source !== initialSource
      ? null
      : workoutCache?.workout ?? null,
  );

  const generate = (cfg: WorkoutConfig, src: "profile" | "diary"): Workout =>
    src === "diary"
      ? generateWorkoutFromDiary(cfg, profile, progress, entries, favorites)
      : generateWorkout(cfg, profile, progress, favorites, entries);

  // Готовый план сразу при заходе: генерация только на клиенте после гидратации
  // (в генераторе Math.random — на SSR дал бы hydration mismatch)
  useEffect(() => {
    if (hydrated && !workout) setWorkout(generate(config, source));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, workout]);

  // Держим кэш в актуальном состоянии для восстановления после возврата
  useEffect(() => {
    if (workout) workoutCache = { workout, config, source };
  }, [workout, config, source]);

  // Телеметрия темы: раз в сутки на якорь (как workout_filter)
  useEffect(() => {
    if (workout?.theme) track("workout_theme", String(workout.theme.anchorId), { dailyDedup: true });
  }, [workout?.theme?.anchorId]);

  // ?run=true без тренировки (свежая загрузка страницы) — выходим из режима раннера
  useEffect(() => {
    if (running && hydrated && !workout) onExitRun();
  }, [running, hydrated, workout, onExitRun]);

  // Сбрасываем одноразовый флаг автозапуска в effect (а не во время render — StrictMode-безопасно)
  useEffect(() => {
    if (running && workout && autoStartRef.current) {
      autoStartRef.current = false;
    }
  }, [running, workout]);

  if (running && workout) {
    return <WorkoutRunner workout={workout} autoStart={autoStartRef.current} onExit={onExitRun} />;
  }

  // Смена источника или настроек сразу пересобирает план: экран никогда не пустой
  const pickSource = (src: "profile" | "diary") => {
    setSource(src);
    if (hydrated) setWorkout(generate(config, src));
  };
  const applyConfig = (patch: Partial<WorkoutConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    if (hydrated) setWorkout(generate(next, source));
    track("workout_filter", undefined, { dailyDedup: true });
  };
  const handleGenerate = () => setWorkout(generate(config, source));

  const intensityLabel = INTENSITIES.find((i) => i.value === config.intensity)?.label ?? "Средняя";
  const safetyLabel = SAFETY.find((s) => s.value === config.safety)?.label ?? "Умный";
  const summaryParts = [
    source === "diary" ? "По дневнику" : "По профилю",
    `${config.duration} мин`,
    intensityLabel,
    config.focus !== "all" ? GROUP_LABEL[config.focus] : safetyLabel,
  ];
  const drillIdsParam = workout?.drills.map((d) => d.technique.id).join(",") || undefined;

  return (
    <div className="space-y-4">
      {/* Компактная плашка настроек: не сдвигает тему и запуск таймера за пределы первого экрана */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <button
          type="button"
          onClick={() => {
            const next = !filtersOpen;
            setFiltersOpen(next);
            if (next) track("workout_action", "filter_open", { dailyDedup: true });
          }}
          aria-expanded={filtersOpen}
          className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="truncate">{summaryParts.join(" · ")}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
            Настроить
            <ChevronDown className={`h-4 w-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} />
          </span>
        </button>

        {filtersOpen && (
          <div className="space-y-4 border-t border-border p-4">
            {/* Источник: две кнопки отдельно на поле, тап сразу даёт готовый план */}
            <div className="grid grid-cols-2 gap-2">
              <SourceTile
                active={source === "profile"}
                onClick={() => pickSource("profile")}
                icon={<UserRound className="h-4 w-4" />}
                title="По профилю"
                desc="Пояс, формат и цель"
              />
              <SourceTile
                active={source === "diary"}
                onClick={() => pickSource("diary")}
                icon={<NotebookPen className="h-4 w-4" />}
                title="По дневнику"
                desc="Что реально тренируешь"
              />
            </div>

            {source === "diary" && (
              <p className="text-xs text-muted-foreground">
                {entries.length === 0
                  ? "Дневник пуст, план соберётся по профилю. Отмечай тренировки, и подбор станет точнее."
                  : `Учтём ${entries.length} ${entries.length === 1 ? "запись" : entries.length < 5 ? "записи" : "записей"}: в приоритете техники в процессе и те, что давно не отрабатывал.`}
              </p>
            )}

            <FilterRow label="Длительность" icon={<Timer className="h-4 w-4" />}>
              {DURATIONS.map((d) => (
                <Chip key={d} active={config.duration === d} onClick={() => applyConfig({ duration: d })}>
                  {d} мин
                </Chip>
              ))}
            </FilterRow>

            <FilterRow label="Интенсивность" icon={<Flame className="h-4 w-4" />}>
              {INTENSITIES.map((i) => (
                <Chip
                  key={i.value}
                  active={config.intensity === i.value}
                  onClick={() => applyConfig({ intensity: i.value })}
                >
                  {i.label}
                </Chip>
              ))}
            </FilterRow>

            <FilterRow label="Безопасность" icon={<Sparkles className="h-4 w-4" />}>
              {SAFETY.map((s) => (
                <Chip
                  key={s.value}
                  active={config.safety === s.value}
                  onClick={() => applyConfig({ safety: s.value })}
                  title={s.desc}
                >
                  {s.label}
                </Chip>
              ))}
            </FilterRow>

            <FilterRow label="Фокус">
              {FOCUSES.map((g) => (
                <Chip key={g} active={config.focus === g} onClick={() => applyConfig({ focus: g })}>
                  {g === "all" ? "Все" : GROUP_LABEL[g]}
                </Chip>
              ))}
            </FilterRow>

            <Button variant="secondary" size="md" fullWidth onClick={handleGenerate}>
              Обновить подборку
            </Button>
          </div>
        )}
      </div>

      {workout && (
        <section className="space-y-4">
          {workout.theme && (
            <div className="rounded-2xl border border-primary/35 bg-primary-soft p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-primary">Тема</p>
                  <p className="mt-0.5 text-base font-semibold">
                    {TECH_BY_ID[workout.theme.anchorId]?.nameRu ?? "Отработка"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{workout.theme.reason}</p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerate}
                  aria-label="Подобрать другую тему"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-primary/25 bg-card text-primary transition hover:opacity-90 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Главные действия и выбор длительности сразу на первом экране */}
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Длительность отработки">
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    haptic("light");
                    applyConfig({ duration: d });
                  }}
                  className={`min-h-9 rounded-xl border text-xs font-semibold tabular-nums transition active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    config.duration === d
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {d} мин
                </button>
              ))}
            </div>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => {
                unlockAudio();
                haptic("medium");
                autoStartRef.current = true;
                track("workout_run", source);
                onRun();
              }}
              className="shadow-sm"
            >
              <Play className="h-4 w-4" />
              Запустить таймер ({workout.totalMinutes} мин)
            </Button>
            <Link
              to="/diary"
              search={{ add: true, techs: drillIdsParam }}
              onClick={() => track("workout_action", "log_plan")}
              className={buttonClass("soft", "md", "w-full")}
            >
              <NotebookPen className="h-4 w-4" />
              Записать этот план в дневник
            </Link>
          </div>

          <div className="rounded-2xl border border-border bg-card p-3.5">
            <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
              <Stat label="Разминка" value={`${workout.warmupMinutes} мин`} />
              <Stat label="Основа" value={`${workout.mainMinutes} мин`} />
              <Stat label="Заминка" value={`${workout.cooldownMinutes} мин`} />
            </div>
          </div>

          {workout.message && (
            <div className="rounded-xl border border-dashed border-border bg-card p-4 text-sm text-muted-foreground">
              {workout.message}
            </div>
          )}

          {workout.drills.length > 0 && (
            <Section
              title="Основная часть"
              subtitle={`${workout.drills.length} ${workout.drills.length === 1 ? "техника" : workout.drills.length < 5 ? "техники" : "техник"} · ${workout.mainMinutes} мин`}
              icon={<Sparkles className="h-4 w-4" style={{ color: "var(--color-primary)" }} />}
            >
              <ul className="space-y-2">
                {workout.drills.map((d) => (
                  <li key={d.technique.id}>
                    <Link
                      to="/technique/$id"
                      params={{ id: String(d.technique.id) }}
                      onClick={() => track("workout_action", "tech_open", { dailyDedup: true })}
                      className="block"
                    >
                      <TechniqueCard
                        technique={d.technique}
                        status={progress[d.technique.id] ?? "not_started"}
                        onCycleStatus={cycleStatus}
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section
            title="Разминка"
            subtitle={`${workout.warmupMinutes} мин`}
            icon={<Flame className="h-4 w-4" style={{ color: "var(--brand-gold-ink)" }} />}
          >
            <ul className="space-y-2">
              {workout.warmup.map((w, i) => (
                <ItemRow key={i} title={w.name} desc={w.desc} time={`${w.duration} мин`} />
              ))}
            </ul>
          </Section>

          <Section
            title="Заминка"
            subtitle={`${workout.cooldownMinutes} мин`}
            icon={<Snowflake className="h-4 w-4" style={{ color: "var(--status-done-ink)" }} />}
          >
            <ul className="space-y-2">
              {workout.cooldown.map((w, i) => (
                <ItemRow key={i} title={w.name} desc={w.desc} time={`${w.duration} мин`} />
              ))}
            </ul>
          </Section>
        </section>
      )}

      {/* Тихая ссылка на позиционные сценарии вместо верхнего переключателя */}
      <button
        type="button"
        onClick={onOpenScenarios}
        className="flex w-full items-center justify-between gap-2 rounded-2xl border border-dashed border-border bg-card px-4 py-3 text-left text-xs font-medium text-muted-foreground transition hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex items-center gap-2">
          <Swords className="h-4 w-4" />
          Позиционные сценарии (для работы в паре)
        </span>
        <ArrowRight className="h-4 w-4 shrink-0" />
      </button>
    </div>
  );
}

// Кнопка источника подбора: та же семья, что плитки выбора (border-2 + подсветка)
function SourceTile({
  active,
  onClick,
  icon,
  title,
  desc,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-start gap-0.5 rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        active ? "border-primary bg-primary-soft" : "border-border bg-card"
      }`}
    >
      <span className={`flex items-center gap-1.5 text-sm font-semibold ${active ? "" : "text-muted-foreground"}`}>
        {icon}
        {title}
      </span>
      <span className="text-xs text-muted-foreground">{desc}</span>
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted px-2 py-2">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-sm font-semibold">{value}</div>
    </div>
  );
}

function Section({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <header className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
          {icon}
          {title}
        </h2>
        {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
      </header>
      {children}
    </section>
  );
}

function ItemRow({ title, desc, time }: { title: string; desc: string; time: string }) {
  return (
    <li className="rounded-xl border border-border bg-card p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">{desc}</p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
          {time}
        </span>
      </div>
    </li>
  );
}
