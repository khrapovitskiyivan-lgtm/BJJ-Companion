import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { TechniqueRow } from "@/components/bjj/TechniqueCard";
import { BackButton, Button } from "@/components/bjj/ui";
import { buildSections, currentDrillIndex, type RunPhase } from "@/lib/bjj/runner";
import { useRunner } from "@/lib/bjj/useRunner";
import { unlockAudio } from "@/lib/bjj/sound";
import { track } from "@/lib/bjj/telemetry";
import { haptic, hapticSelection } from "@/lib/telegram";
import type { Workout } from "@/lib/bjj/types";
import { Play, Pause, RotateCcw, Flame, Sparkles, Snowflake, CheckCircle2, NotebookPen } from "lucide-react";

// Раннер сгенерированной отработки: таймер идёт по разделам
// (разминка -> основа -> заминка), за 5 сек до конца раздела короткие гудки,
// громкий сигнал в конце раздела и тройной в конце отработки.

const SECTION_ICON: Record<string, React.ReactNode> = {
  warmup: <Flame className="h-3.5 w-3.5" style={{ color: "var(--brand-gold-ink)" }} />,
  main: <Sparkles className="h-3.5 w-3.5" style={{ color: "var(--color-primary)" }} />,
  cooldown: <Snowflake className="h-3.5 w-3.5" style={{ color: "var(--status-done-ink)" }} />,
};

// Фаза на время сессии: заглянул в карточку техники и вернулся — раннер на месте (на паузе)
let runCache: { w: Workout; phase: RunPhase } | null = null;

export function WorkoutRunner({
  workout,
  autoStart = false,
  onExit,
}: {
  workout: Workout;
  autoStart?: boolean;
  onExit: () => void;
}) {
  const navigate = useNavigate();
  const sections = useMemo(() => buildSections(workout), [workout]);
  const cached = runCache?.w === workout ? runCache.phase : undefined;
  const { phase, jumpToSection, paused, setPaused, reset } = useRunner(
    sections,
    cached,
    Boolean(autoStart && !cached),
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    runCache = { w: workout, phase };
  }, [workout, phase]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current != null) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const section = sections[phase.sectionIdx];
  if (!section) return null;

  const mm = String(Math.floor(phase.left / 60)).padStart(2, "0");
  const ss = String(phase.left % 60).padStart(2, "0");
  const drillIdx =
    section.key === "main"
      ? currentDrillIndex(workout.drills.map((d) => d.minutes), section.seconds, phase.left)
      : -1;

  const logToDiary = (kind: "finish_log" | "early_log") => {
    track("workout_action", kind);
    const ids = workout.drills.map((d) => d.technique.id).join(",");
    void navigate({ to: "/diary", search: { add: true, techs: ids || undefined } });
  };

  const handleReset = () => {
    if (!paused && !phase.finished && !confirmReset) {
      setConfirmReset(true);
      haptic("light");
      if (resetTimerRef.current != null) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => setConfirmReset(false), 3000);
      return;
    }
    setConfirmReset(false);
    if (resetTimerRef.current != null) window.clearTimeout(resetTimerRef.current);
    haptic("light");
    reset();
  };

  return (
    <div className="space-y-4">
      <BackButton label="К плану отработки" onClick={onExit} />

      <div className="rounded-2xl border border-border bg-card p-5 text-center">
        <p className="text-[11px] uppercase tracking-widest tabular-nums text-muted-foreground">
          {phase.finished ? "Готово" : `Раздел ${phase.sectionIdx + 1}/${sections.length} · ${section.title}`}
        </p>
        {phase.finished ? (
          <div className="mt-3 flex flex-col items-center gap-3">
            <CheckCircle2 className="h-10 w-10" style={{ color: "var(--status-done-ink)" }} />
            <p className="text-lg font-bold">Отработка завершена</p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => logToDiary("finish_log")}
              className="mt-1"
            >
              <NotebookPen className="h-4 w-4" />
              Записать тренировку в дневник
            </Button>
          </div>
        ) : (
          <p className="mt-2 font-mono text-5xl font-bold tabular-nums">
            {mm}:{ss}
          </p>
        )}

        {/* Прогресс по разделам — кликабельно (можно пропустить разминку к основе) */}
        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          {sections.map((s, i) => {
            const done = phase.finished || i < phase.sectionIdx;
            const current = !phase.finished && i === phase.sectionIdx;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => {
                  unlockAudio();
                  hapticSelection();
                  jumpToSection(i);
                }}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  current
                    ? "border-ring bg-primary-soft font-semibold text-foreground"
                    : done
                      ? "border-border text-muted-foreground line-through hover:bg-muted"
                      : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {SECTION_ICON[s.key]}
                {s.title}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex justify-center gap-2">
          {!phase.finished && (
            <Button
              variant="primary"
              size="lg"
              onClick={() => {
                unlockAudio();
                haptic("medium");
                setPaused((p) => !p);
              }}
            >
              {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              {paused ? (phase.sectionIdx === 0 && phase.left === section.seconds ? "Старт" : "Продолжить") : "Пауза"}
            </Button>
          )}
          <Button variant={confirmReset ? "danger" : "secondary"} onClick={handleReset} className={confirmReset ? "" : "text-muted-foreground"}>
            <RotateCcw className="h-4 w-4" />
            {confirmReset ? "Сбросить?" : "Сброс"}
          </Button>
        </div>
        {!phase.finished && (
          <Button
            variant="soft"
            size="sm"
            onClick={() => logToDiary("early_log")}
            className="mt-3"
          >
            <NotebookPen className="h-4 w-4" />
            Завершить и записать в дневник
          </Button>
        )}
      </div>

      {/* Содержимое текущего раздела */}
      {!phase.finished && section.key === "main" && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Техники раздела</h3>
          <ul className="space-y-2">
            {workout.drills.map((d, i) => (
              <li key={d.technique.id} className={i === drillIdx ? "rounded-xl ring-2 ring-ring" : ""}>
                <TechniqueRow technique={d.technique} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!phase.finished && section.key !== "main" && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">{section.title}</h3>
          <ul className="space-y-2">
            {(section.key === "warmup" ? workout.warmup : workout.cooldown).map((w, i) => (
              <li key={i} className="rounded-xl border border-border bg-card p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{w.name}</p>
                    <p className="text-xs text-muted-foreground">{w.desc}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                    {w.duration} мин
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Отметить отработанное после финала */}
      {phase.finished && workout.drills.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Что отрабатывали</h3>
          <ul className="space-y-2">
            {workout.drills.map((d) => (
              <li key={d.technique.id}>
                <TechniqueRow technique={d.technique} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
