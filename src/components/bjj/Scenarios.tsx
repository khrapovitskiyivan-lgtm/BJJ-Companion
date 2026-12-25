import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { TechniqueCard } from "@/components/bjj/TechniqueCard";
import { useProgress } from "@/lib/bjj/store";
import { BackButton, Button, Chip } from "@/components/bjj/ui";
import { unlockAudio } from "@/lib/bjj/sound";
import { haptic } from "@/lib/telegram";
import { track } from "@/lib/bjj/telemetry";
import { useRunner } from "@/lib/bjj/useRunner";
import type { RunSection } from "@/lib/bjj/runner";
import { TECH_BY_ID } from "@/lib/bjj/data";
import type { Technique } from "@/lib/bjj/types";
import { Play, Pause, ArrowRight, RotateCcw, NotebookPen } from "lucide-react";

// Сценарии позиционных спаррингов с таймером.
type ScenarioCategory = "guard" | "passing" | "control" | "defense" | "standup_legs";
type ScenarioRole = "Сверху" | "Снизу" | "Стойка";

interface Scenario {
  id: string;
  title: string;
  description: string;
  category: ScenarioCategory;
  role: ScenarioRole;
  startPositions: number[];
  goalPositions: number[];
  duration: number;
}

const CATEGORY_ORDER: { key: ScenarioCategory | "all"; label: string }[] = [
  { key: "all", label: "Все" },
  { key: "guard", label: "Гард" },
  { key: "passing", label: "Проходы" },
  { key: "control", label: "Контроль" },
  { key: "defense", label: "Защита" },
  { key: "standup_legs", label: "Стойка и ноги" },
];

const SCENARIOS: Scenario[] = [
  {
    id: "guard_pass",
    title: "Проход закрытого гарда",
    description: "Начни сверху в закрытом гарде. Цель: открыть и пройти гард.",
    category: "passing",
    role: "Сверху",
    startPositions: [2],
    goalPositions: [14, 16],
    duration: 180,
  },
  {
    id: "open_guard_pass",
    title: "Проход открытого гарда",
    description: "Начни сверху против батерфляя или открытого гарда. Цель: пройти ноги и закрепить контроль.",
    category: "passing",
    role: "Сверху",
    startPositions: [6],
    goalPositions: [14, 16],
    duration: 180,
  },
  {
    id: "sweep_from_guard",
    title: "Свипы из закрытого гарда",
    description: "Начни снизу в закрытом гарде. Цель: сломать осанку и сделать свип.",
    category: "guard",
    role: "Снизу",
    startPositions: [1],
    goalPositions: [14, 16],
    duration: 180,
  },
  {
    id: "half_guard_play",
    title: "Игра из халф гарда",
    description: "Начни снизу в халф гарде. Цель: забрать андерхук, выйти в свип или вернуть закрытый гард.",
    category: "guard",
    role: "Снизу",
    startPositions: [3],
    goalPositions: [1, 14],
    duration: 180,
  },
  {
    id: "back_control",
    title: "Выход на спину",
    description: "Начни сверху в сайд контроле. Цель: забрать спину с хуками.",
    category: "control",
    role: "Сверху",
    startPositions: [14],
    goalPositions: [17],
    duration: 180,
  },
  {
    id: "submission_hunt",
    title: "Охота за сабмишном",
    description: "Начни сверху в маунте. Цель: удержать позицию и довести сабмишн до тапа.",
    category: "control",
    role: "Сверху",
    startPositions: [16],
    goalPositions: [],
    duration: 180,
  },
  {
    id: "turtle_attack",
    title: "Атака черепахи",
    description: "Соперник в черепахе, ты сверху. Цель: открыть защиту и забрать спину.",
    category: "control",
    role: "Сверху",
    startPositions: [19],
    goalPositions: [17],
    duration: 180,
  },
  {
    id: "escape_side",
    title: "Выход из сайд контроля",
    description: "Начни снизу под сайд контролем. Цель: поставить рамки и вернуть гард.",
    category: "defense",
    role: "Снизу",
    startPositions: [13],
    goalPositions: [1, 3],
    duration: 180,
  },
  {
    id: "escape_mount",
    title: "Выход из маунта",
    description: "Начни снизу под маунтом. Цель: уйти в гард или перевернуть соперника.",
    category: "defense",
    role: "Снизу",
    startPositions: [15],
    goalPositions: [1, 3],
    duration: 180,
  },
  {
    id: "escape_back",
    title: "Защита спины",
    description: "Соперник у тебя за спиной с ситбелтом. Цель: защитить шею, снять хуки и уйти спиной на мат.",
    category: "defense",
    role: "Снизу",
    startPositions: [18],
    goalPositions: [1, 3, 14],
    duration: 180,
  },
  {
    id: "turtle_defense",
    title: "Защита в черепахе",
    description: "Ты в черепахе, соперник атакует сбоку или сзади. Цель: не отдать хуки и вернуть гард.",
    category: "defense",
    role: "Снизу",
    startPositions: [20],
    goalPositions: [1, 3],
    duration: 180,
  },
  {
    id: "takedown",
    title: "Тейкдауны из стойки",
    description: "Начни в стойке. Цель: выиграть захваты и перевести соперника в партер.",
    category: "standup_legs",
    role: "Стойка",
    startPositions: [21],
    goalPositions: [14, 16, 17],
    duration: 180,
  },
  {
    id: "leg_locks",
    title: "Леглоки из одинарного X-гарда",
    description: "Начни снизу в одинарном X-гарде. Цель: зафиксировать ногу или сделать свип.",
    category: "standup_legs",
    role: "Снизу",
    startPositions: [300],
    goalPositions: [],
    duration: 180,
  },
];

// Активный сценарий приходит search-параметром из /workout: переживает уход
// на карточку техники, «назад» возвращает в текущий сценарий, а не к выбору.
export function Scenarios({
  activeId,
  onSelect,
  onExit,
}: {
  activeId?: string;
  onSelect: (id: string) => void;
  onExit: () => void;
}) {
  const [category, setCategory] = useState<ScenarioCategory | "all">("all");
  const active = activeId ? SCENARIOS.find((x) => x.id === activeId) ?? null : null;
  if (active) return <ScenarioRunner key={active.id} scenario={active} onExit={onExit} />;

  const list = category === "all" ? SCENARIOS : SCENARIOS.filter((s) => s.category === category);

  return (
    <div className="space-y-3">
      <p className="px-1 text-xs text-muted-foreground">
        Позиционный спарринг: выбери сценарий, договорись с партнёром и запусти таймер.
      </p>

      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
        {CATEGORY_ORDER.map((c) => (
          <Chip key={c.key} active={category === c.key} onClick={() => setCategory(c.key)} className="shrink-0">
            {c.label}
          </Chip>
        ))}
      </div>

      {list.map((s) => (
        <button
          key={s.id}
          onClick={() => onSelect(s.id)}
          className="w-full rounded-2xl border border-border bg-card p-4 text-left transition hover:bg-muted"
        >
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold">{s.title}</h3>
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {s.role} · {Math.round(s.duration / 60)} мин
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{s.description}</p>
        </button>
      ))}
    </div>
  );
}

// Остаток таймера на время сессии: заглянул в технику и вернулся — таймер не сбросился (на паузе)
let runnerCache: { id: string; left: number; duration: number } | null = null;

// Выбор времени раунда сценария
const SCENARIO_MINUTES = [3, 5];

function ScenarioRunner({ scenario, onExit }: { scenario: Scenario; onExit: () => void }) {
  const navigate = useNavigate();
  const cached = runnerCache?.id === scenario.id ? runnerCache : null;
  const [duration, setDuration] = useState(cached?.duration ?? scenario.duration);
  // Один «раздел» на весь раунд: сигналы и настенные часы даёт общий useRunner
  const sections = useMemo<RunSection[]>(
    () => [{ key: "scenario", title: scenario.title, seconds: duration }],
    [scenario.title, duration],
  );
  const { phase, setPhase, paused, setPaused } = useRunner(
    sections,
    cached ? { sectionIdx: 0, left: cached.left, finished: cached.left === 0 } : undefined,
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const resetTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (resetTimerRef.current != null) window.clearTimeout(resetTimerRef.current);
    };
  }, []);
  const left = phase.left;

  useEffect(() => {
    runnerCache = { id: scenario.id, left, duration };
  }, [scenario.id, left, duration]);

  // Смена времени раунда: сброс таймера на новую длительность
  const chooseMinutes = (mins: number) => {
    setDuration(mins * 60);
    setPhase({ sectionIdx: 0, left: mins * 60, finished: false });
    setPaused(true);
  };

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const starts = scenario.startPositions.map((i) => TECH_BY_ID[i]).filter(Boolean) as Technique[];
  const goals = scenario.goalPositions.map((i) => TECH_BY_ID[i]).filter(Boolean) as Technique[];
  const firstStartId = scenario.startPositions[0];

  return (
    <div className="space-y-4">
      <BackButton label="К сценариям" onClick={onExit} />
      <div className="rounded-2xl border border-border bg-card p-5 text-center">
        <p className="text-[11px] uppercase tracking-widest text-muted-foreground">{scenario.title}</p>
        <p className={`mt-2 font-mono text-5xl font-bold tabular-nums ${left === 0 ? "text-destructive" : ""}`}>
          {mm}:{ss}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">{scenario.description}</p>
        <div className="mt-3 flex justify-center gap-2">
          {SCENARIO_MINUTES.map((m) => (
            <Chip key={m} active={duration === m * 60} onClick={() => chooseMinutes(m)}>
              {m} мин
            </Chip>
          ))}
        </div>
        <div className="mt-4 flex justify-center gap-2">
          <Button
            variant="primary"
            size="lg"
            onClick={() => {
              unlockAudio();
              haptic("medium");
              // телеметрия только на старт раунда с нуля (не пауза/продолжить)
              if (paused && left === duration) track("scenario_run");
              setPaused((p) => !p);
            }}
            disabled={left === 0}
          >
            {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            {paused ? (left === duration ? "Старт" : "Продолжить") : "Пауза"}
          </Button>
          <Button
            variant={confirmReset ? "danger" : "secondary"}
            onClick={() => {
              if (!paused && left > 0 && !confirmReset) {
                setConfirmReset(true);
                haptic("light");
                if (resetTimerRef.current != null) window.clearTimeout(resetTimerRef.current);
                resetTimerRef.current = window.setTimeout(() => setConfirmReset(false), 3000);
                return;
              }
              setConfirmReset(false);
              if (resetTimerRef.current != null) window.clearTimeout(resetTimerRef.current);
              haptic("light");
              setPhase({ sectionIdx: 0, left: duration, finished: false });
              setPaused(true);
            }}
            className={confirmReset ? "" : "text-muted-foreground"}
          >
            <RotateCcw className="h-4 w-4" />
            {confirmReset ? "Сбросить?" : "Сброс"}
          </Button>
        </div>
        {left === 0 && (
          <div className="mt-3 flex justify-center">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                const ids = [...scenario.startPositions, ...scenario.goalPositions].join(",");
                void navigate({ to: "/diary", search: { add: true, techs: ids || undefined } });
              }}
            >
              <NotebookPen className="h-4 w-4" />
              Записать тренировку в дневник
            </Button>
          </div>
        )}
      </div>

      {starts.length > 0 && (
        <div className="space-y-2">
          <PositionRow title="Стартовая позиция" items={starts} />
          {firstStartId != null && (
            <Link
              to="/situations"
              search={{ s: firstStartId }}
              className="inline-flex items-center gap-1 px-1 text-xs font-medium text-primary hover:underline"
            >
              Варианты из этой позиции
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      )}
      {goals.length > 0 && <PositionRow title="Цель" items={goals} />}
    </div>
  );
}

function PositionRow({ title, items }: { title: string; items: Technique[] }) {
  const { progress, cycleStatus } = useProgress();
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <ul className="space-y-2">
        {items.map((t) => (
          <li key={t.id}>
            <Link to="/technique/$id" params={{ id: String(t.id) }} className="block">
              <TechniqueCard
                technique={t}
                status={progress[t.id] ?? "not_started"}
                onCycleStatus={cycleStatus}
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
