import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleDot,
  Compass,
  Crown,
  HelpCircle,
} from "lucide-react";
import {
  Button,
  Chip,
  EmptyState,
  IconButton,
  SearchInput,
  Sheet,
  buttonClass,
} from "@/components/bjj/ui";
import { TECHNIQUES, TECH_BY_ID } from "@/lib/bjj/data";
import { useFavorites, useProfile, useProgress } from "@/lib/bjj/store";
import { currentFocus, nextToLearn } from "@/lib/bjj/recommend";
import { BELT_LABEL, GROUP_LABEL } from "@/lib/bjj/constants";
import { getPairedSituation } from "@/lib/bjj/situations";
import { normQuery } from "@/lib/bjj/workout";
import { haptic } from "@/lib/telegram";
import { cn } from "@/lib/utils";
import type { ProgressStatus, Technique } from "@/lib/bjj/types";
import {
  GROUP_COLOR,
  ZONE_CAP,
  buildOverviewPhases,
  collectZones,
  type OverviewPhaseItem,
  type ZoneFilter,
  type ZoneKey,
} from "./flowLayout";

export type AtlasMode = "chain" | "overview";

const HISTORY_LIMIT = 15;

const STATUS_LABEL: Record<ProgressStatus, string> = {
  not_started: "Не начато",
  in_progress: "В процессе",
  done: "Изучено",
};

const STATUS_ICON = {
  not_started: Circle,
  in_progress: CircleDot,
  done: Check,
} as const;

// WCAG AA цвета статусов в обеих темах (not_started использует muted-foreground, не --status-idle)
const STATUS_COLOR: Record<ProgressStatus, string> = {
  not_started: "var(--color-muted-foreground)",
  in_progress: "var(--status-progress)",
  done: "var(--status-done-ink)",
};

// Сессионный кэш: возврат со страницы /technique/$id восстанавливает фокус, режим и историю
const atlasCache: {
  mode: AtlasMode;
  focusId: number | null;
  history: number[];
} = {
  mode: "chain",
  focusId: null,
  history: [],
};

// Короткий вертикальный SVG-коннектор (без перекрёстных линий между карточками)
function VerticalConnector({
  height = 24,
  color = "var(--color-muted-foreground)",
  dashed = false,
  end = "arrow",
}: {
  height?: number;
  color?: string;
  dashed?: boolean;
  end?: "arrow" | "dot" | "none";
}) {
  const lineEnd = end === "arrow" ? height - 6 : end === "dot" ? height - 4 : height;
  return (
    <div className="flex justify-center" aria-hidden="true">
      <svg width="16" height={height} viewBox={`0 0 16 ${height}`} className="overflow-visible">
        <line
          x1="8"
          y1="0"
          x2="8"
          y2={Math.max(2, lineEnd)}
          stroke={color}
          strokeWidth="1.5"
          strokeDasharray={dashed ? "4 3" : undefined}
          strokeLinecap="round"
        />
        {end === "arrow" && (
          <path
            d={`M4 ${height - 7} L8 ${height - 1.5} L12 ${height - 7}`}
            fill="none"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {end === "dot" && <circle cx="8" cy={height - 3} r="2.5" fill={color} />}
      </svg>
    </div>
  );
}

type PillTone = "default" | "primary" | "sub" | "info" | "muted";

function ZonePill({
  label,
  count,
  tone = "default",
}: {
  label: string;
  count: number;
  tone?: PillTone;
}) {
  const style: React.CSSProperties =
    tone === "primary"
      ? {
          background: "var(--color-card)",
          borderColor: "var(--color-primary)",
          color: "var(--color-primary)",
        }
      : tone === "sub"
        ? {
            background: "var(--color-card)",
            borderColor: "var(--group-submission)",
            color: "var(--group-submission)",
          }
        : tone === "info"
          ? {
              background: "var(--info-soft)",
              borderColor: "var(--info)",
              color: "var(--info-ink)",
            }
          : {
              background: "var(--color-card)",
              borderColor: "var(--color-border)",
              color: "var(--color-muted-foreground)",
            };

  return (
    <div className="flex justify-center">
      <span
        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider shadow-2xs"
        style={style}
      >
        <span>{label}</span>
        <span className="opacity-75">{count}</span>
      </span>
    </div>
  );
}

// Компактная карточка соседней техники: 1 тап переводит её в фокус
function AtlasNeighborCard({
  tech,
  status,
  isFav,
  isRecommended,
  variant = "default",
  onSelect,
}: {
  tech: Technique;
  status: ProgressStatus;
  isFav: boolean;
  isRecommended: boolean;
  variant?: "default" | "counter";
  onSelect: (id: number) => void;
}) {
  const StatusIcon = STATUS_ICON[status];
  const groupColor = GROUP_COLOR[tech.group];

  return (
    <button
      type="button"
      onClick={() => onSelect(tech.id)}
      className={cn(
        "group flex min-h-[82px] w-full flex-col justify-between rounded-xl border border-l-4 bg-card p-2.5 text-left shadow-2xs transition active:scale-[0.98] hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        variant === "counter" ? "border-[color:var(--info)]/40" : "border-border",
      )}
      style={{ borderLeftColor: `var(--belt-${tech.belt})` }}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span
          className="flex min-w-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wide"
          style={{ color: groupColor }}
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ background: groupColor }}
            aria-hidden="true"
          />
          <span className="truncate">{GROUP_LABEL[tech.group]}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {isFav && (
            <Crown
              className="h-3.5 w-3.5"
              style={{ color: "var(--brand-gold-ink)", fill: "var(--brand-gold)" }}
              aria-label="В избранном"
            />
          )}
          <StatusIcon
            className="h-3.5 w-3.5"
            style={{ color: STATUS_COLOR[status] }}
            aria-label={STATUS_LABEL[status]}
          />
        </span>
      </div>

      <div className="mt-1.5">
        <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-foreground">
          {tech.nameRu}
        </p>
        <div className="mt-0.5 flex items-center justify-between gap-1">
          <p className="truncate text-[11px] text-muted-foreground">{tech.nameEn}</p>
          {isRecommended && (
            <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-0.5 text-[9px] font-semibold text-primary">
              Дальше
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

// Зона с сеткой 2 колонки и кнопкой раскрытия (+ Ещё N / Свернуть)
function AtlasZoneGrid({
  items,
  expanded,
  onToggleExpand,
  progress,
  favorites,
  recIds,
  variant = "default",
  onSelect,
}: {
  items: Technique[];
  expanded: boolean;
  onToggleExpand: () => void;
  progress: Record<number, ProgressStatus>;
  favorites: Record<number, true>;
  recIds: Set<number>;
  variant?: "default" | "counter";
  onSelect: (id: number) => void;
}) {
  const visible = expanded ? items : items.slice(0, ZONE_CAP);
  const hiddenCount = items.length - visible.length;
  const single = visible.length === 1;

  return (
    <div className="space-y-2">
      <div className={single ? "mx-auto w-[calc(50%-5px)] min-w-[160px]" : "grid grid-cols-2 gap-2.5 auto-rows-fr"}>
        {visible.map((t) => (
          <AtlasNeighborCard
            key={t.id}
            tech={t}
            status={progress[t.id] ?? "not_started"}
            isFav={Boolean(favorites[t.id])}
            isRecommended={recIds.has(t.id)}
            variant={variant}
            onSelect={onSelect}
          />
        ))}
      </div>

      {items.length > ZONE_CAP && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onToggleExpand}
            className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                Свернуть
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                Ещё {hiddenCount}
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

// Центральная фокусная карточка текущей техники
function AtlasFocusCard({
  focus,
  status,
  isFav,
  isRecommended,
  counts,
  paired,
  onCycleStatus,
  onToggleFav,
  onSelectPaired,
  cardRef,
}: {
  focus: Technique;
  status: ProgressStatus;
  isFav: boolean;
  isRecommended: boolean;
  counts: { up: number; out: number; counters: number; alts: number };
  paired: Technique | null;
  onCycleStatus: () => void;
  onToggleFav: () => void;
  onSelectPaired: (id: number) => void;
  cardRef: React.RefObject<HTMLDivElement | null>;
}) {
  const StatusIcon = STATUS_ICON[status];
  const groupColor = GROUP_COLOR[focus.group];

  const statParts: string[] = [];
  if (counts.up > 0) statParts.push(`Входов ${counts.up}`);
  if (counts.out > 0) statParts.push(`Выходов ${counts.out}`);
  if (counts.counters > 0) statParts.push(`Контр ${counts.counters}`);
  if (counts.alts > 0) statParts.push(`Альт ${counts.alts}`);

  return (
    <div
      ref={cardRef}
      className="scroll-mt-24 rounded-2xl border-[1.5px] border-primary border-l-[5px] bg-card p-3.5 shadow-sm"
      style={{ borderLeftColor: `var(--belt-${focus.belt})` }}
    >
      {/* Строка 1: группа, пояс, сложность, избранное */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
          <span
            className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide"
            style={{ color: groupColor }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: groupColor }}
              aria-hidden="true"
            />
            {GROUP_LABEL[focus.group]}
          </span>
          <span className="text-muted-foreground">{BELT_LABEL[focus.belt]}</span>
          <span className="text-muted-foreground">Сложн. {focus.difficulty}/5</span>
          {isRecommended && (
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">
              Дальше
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleFav}
          aria-label={isFav ? "Убрать из избранного" : "Добавить в избранное"}
          aria-pressed={isFav}
          className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-xl transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Crown
            className="h-4 w-4"
            style={{
              color: isFav ? "var(--brand-gold-ink)" : "var(--color-muted-foreground)",
              fill: isFav ? "var(--brand-gold)" : "none",
            }}
          />
        </button>
      </div>

      {/* Строка 2: полное название техники без обрезки */}
      <h2 className="mt-1 text-[17px] font-bold leading-snug text-foreground">{focus.nameRu}</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{focus.nameEn}</p>

      {/* Строка 3: счётчики связей */}
      {statParts.length > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground">{statParts.join(" · ")}</p>
      )}

      {/* Строка 4: панель действий (всегда в одну строку на 360-390px) */}
      <div className="mt-3 flex flex-nowrap items-center gap-1.5 border-t border-border pt-3">
        <button
          type="button"
          onClick={onCycleStatus}
          className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-border bg-background px-2 py-1.5 text-[11px] font-medium text-foreground transition hover:bg-muted active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-[375px]:text-xs"
          title="Переключить статус изучения"
        >
          <StatusIcon className="h-3.5 w-3.5 shrink-0" style={{ color: STATUS_COLOR[status] }} />
          <span>{STATUS_LABEL[status]}</span>
        </button>

        {paired && (
          <button
            type="button"
            onClick={() => onSelectPaired(paired.id)}
            aria-label={`Другая сторона: ${paired.nameRu}`}
            className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-border bg-background px-2 py-1.5 text-[11px] font-medium text-foreground transition hover:bg-muted active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-[375px]:text-xs"
            title={`Перейти к парной ситуации: ${paired.nameRu}`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">Сторона</span>
          </button>
        )}

        <Link
          to="/technique/$id"
          params={{ id: String(focus.id) }}
          className={buttonClass(
            "primary",
            "sm",
            "ml-auto min-h-9 shrink-0 gap-1 whitespace-nowrap px-2.5 text-[11px] min-[375px]:text-xs",
          )}
        >
          <span>Разбор</span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
        </Link>
      </div>
    </div>
  );
}

// Карточка позиции в режиме «Обзор»
function OverviewPositionCard({
  item,
  onOpen,
}: {
  item: OverviewPhaseItem;
  onOpen: (id: number) => void;
}) {
  const pct = item.total > 0 ? Math.round((item.done / item.total) * 100) : 0;

  return (
    <button
      type="button"
      onClick={() => onOpen(item.tech.id)}
      className="flex min-h-[96px] w-full flex-col justify-between rounded-xl border border-border border-l-4 bg-card p-3 text-left shadow-2xs transition active:scale-[0.98] hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ borderLeftColor: `var(--belt-${item.tech.belt})` }}
    >
      <div className="flex items-center justify-between gap-1">
        <span
          className="text-[10px] font-semibold uppercase tracking-wide"
          style={{ color: GROUP_COLOR[item.tech.group] }}
        >
          Позиция
        </span>
        {item.hasFav && (
          <Crown
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: "var(--brand-gold-ink)", fill: "var(--brand-gold)" }}
            aria-label="Есть избранные техники"
          />
        )}
      </div>

      <p className="mt-1 text-[13px] font-bold leading-tight text-foreground">{item.title}</p>

      <div className="mt-2 space-y-1">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>
            {item.done} / {item.total}
          </span>
          <span className="font-medium text-foreground">{pct}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${pct}%`,
              background: "var(--status-done-ink)",
            }}
          />
        </div>
      </div>
    </button>
  );
}

interface SearchHit {
  tech: Technique;
  matchedAlias?: string;
}

export function TechniqueAtlas({
  initialFocusId,
  initialMode,
  onUrlSync,
}: {
  initialFocusId?: number;
  initialMode?: AtlasMode;
  onUrlSync?: (next: { t?: number; mode?: AtlasMode }) => void;
}) {
  const { profile, hydrated: profileHydrated } = useProfile();
  const { progress, cycleStatus, hydrated: progressHydrated } = useProgress();
  const { favorites, toggleFavorite, hydrated: favoritesHydrated } = useFavorites();

  const ready = profileHydrated && progressHydrated && favoritesHydrated;

  // Стартовая техника по профилю и прогрессу (вычисляется после гидрации)
  const startId = useMemo(() => {
    const rec = nextToLearn(TECHNIQUES, progress, profile.belt, 1, {
      goal: profile.goal,
      gi: profile.gi,
      noGi: profile.noGi,
    })[0];
    if (rec) return rec.id;
    const cur = currentFocus(TECHNIQUES, progress);
    if (cur) return cur.id;
    const byBelt = TECHNIQUES.find((t) => t.belt === profile.belt);
    return byBelt?.id ?? TECHNIQUES[0].id;
  }, [profile, progress]);

  const [mode, setMode] = useState<AtlasMode>(() => initialMode ?? atlasCache.mode);
  const [focusId, setFocusId] = useState<number | null>(() => {
    if (initialFocusId && TECH_BY_ID[initialFocusId]) return initialFocusId;
    return atlasCache.focusId;
  });
  const [history, setHistory] = useState<number[]>(() => atlasCache.history);
  const [onlyMyProgress, setOnlyMyProgress] = useState(false);
  const [zoneFilter, setZoneFilter] = useState<ZoneFilter>("all");
  const [expandedZones, setExpandedZones] = useState<Partial<Record<ZoneKey, boolean>>>({});
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);

  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const focusCardRef = useRef<HTMLDivElement | null>(null);
  const breadcrumbsRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollFocus = useRef(false);

  // Реакция на внешний URL-параметр (например переход со страницы техники /map?t=90)
  useEffect(() => {
    if (initialFocusId && TECH_BY_ID[initialFocusId] && initialFocusId !== focusId) {
      setFocusId(initialFocusId);
      setMode("chain");
      setZoneFilter("all");
      setExpandedZones({});
    }
  }, [initialFocusId]);

  useEffect(() => {
    if (initialMode && initialMode !== mode) {
      setMode(initialMode);
    }
  }, [initialMode]);

  const activeId = focusId ?? startId;
  const focus = TECH_BY_ID[activeId] ?? TECHNIQUES[0];

  // Синхронизация кэша и URL после гидрации
  useEffect(() => {
    if (!ready) return;
    atlasCache.mode = mode;
    atlasCache.focusId = activeId;
    atlasCache.history = history;
    onUrlSync?.({ t: activeId, mode });
  }, [ready, mode, activeId, history, onUrlSync]);

  // Автоскролл хлебных крошек к последнему шагу
  useEffect(() => {
    const el = breadcrumbsRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [history.length, activeId]);

  // Плавная прокрутка к фокусной карточке после перехода по соседу
  useEffect(() => {
    if (!shouldScrollFocus.current) return;
    shouldScrollFocus.current = false;
    const el = focusCardRef.current;
    if (!el) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    });
  }, [activeId, mode]);

  // Закрытие выпадашки поиска при клике снаружи или Esc
  useEffect(() => {
    if (!searchOpen) return;
    const onPointer = (e: MouseEvent | TouchEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSearchOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [searchOpen]);

  // Рекомендуемые техники («Дальше»)
  const recIds = useMemo(
    () =>
      new Set(
        nextToLearn(TECHNIQUES, progress, profile.belt, 3, {
          goal: profile.goal,
          gi: profile.gi,
          noGi: profile.noGi,
        }).map((t) => t.id),
      ),
    [profile, progress],
  );

  // Зоны вокруг фокусной техники
  const zones = useMemo(
    () =>
      collectZones(focus, {
        userBelt: profile.belt,
        progress,
        favorites,
        onlyMyProgress,
      }),
    [focus, profile.belt, progress, favorites, onlyMyProgress],
  );

  // Данные для режима «Обзор»
  const overviewPhases = useMemo(
    () => buildOverviewPhases(progress, favorites),
    [progress, favorites],
  );

  // Поиск по nameRu, nameEn, label и aliases (с нормализацией ё -> е)
  const searchResults = useMemo<SearchHit[]>(() => {
    const q = normQuery(query);
    if (!q) return [];
    const hits: SearchHit[] = [];
    for (const t of TECHNIQUES) {
      const direct =
        normQuery(t.nameRu).includes(q) ||
        normQuery(t.nameEn).includes(q) ||
        normQuery(t.label).includes(q);
      if (direct) {
        hits.push({ tech: t });
      } else if (t.aliases?.length) {
        const alias = t.aliases.find((a) => normQuery(a).includes(q));
        if (alias) hits.push({ tech: t, matchedAlias: alias });
      }
      if (hits.length >= 10) break;
    }
    return hits;
  }, [query]);

  // Навигация к другой технике (с записью в историю)
  const goTo = useCallback(
    (nextId: number, opts?: { resetHistory?: boolean; scroll?: boolean }) => {
      if (!TECH_BY_ID[nextId]) return;
      haptic("light");
      if (opts?.resetHistory) {
        setHistory([]);
      } else if (nextId !== activeId && mode === "chain") {
        setHistory((prev) => [...prev, activeId].slice(-HISTORY_LIMIT));
      }
      setMode("chain");
      setFocusId(nextId);
      setZoneFilter("all");
      setExpandedZones({});
      shouldScrollFocus.current = opts?.scroll ?? true;
    },
    [activeId, mode],
  );

  const goBack = useCallback(() => {
    if (history.length === 0) return;
    haptic("light");
    const prevId = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setFocusId(prevId);
    setZoneFilter("all");
    setExpandedZones({});
    shouldScrollFocus.current = true;
  }, [history]);

  const jumpToHistoryIndex = useCallback(
    (index: number) => {
      const targetId = history[index];
      if (!targetId) return;
      haptic("light");
      setHistory((prev) => prev.slice(0, index));
      setFocusId(targetId);
      setZoneFilter("all");
      setExpandedZones({});
      shouldScrollFocus.current = true;
    },
    [history],
  );

  const toggleExpand = useCallback((zone: ZoneKey) => {
    setExpandedZones((prev) => ({ ...prev, [zone]: !prev[zone] }));
  }, []);

  const paired = useMemo(() => {
    const slot = getPairedSituation(focus.id);
    return slot ? (TECH_BY_ID[slot.id] ?? null) : null;
  }, [focus.id]);

  // Скелетон до гидрации localStorage (исключает мигание чужого пояса)
  if (!ready) {
    return (
      <div className="space-y-3 py-1" aria-busy="true">
        <div className="h-10 w-full animate-pulse rounded-xl bg-muted" />
        <div className="h-9 w-2/3 animate-pulse rounded-xl bg-muted" />
        <div className="h-44 w-full animate-pulse rounded-2xl bg-card border border-border" />
        <div className="grid grid-cols-2 gap-2.5">
          <div className="h-24 animate-pulse rounded-xl bg-card border border-border" />
          <div className="h-24 animate-pulse rounded-xl bg-card border border-border" />
        </div>
      </div>
    );
  }

  const outCount = zones.down.length + zones.subs.length;
  const totalVisibleNeighbors =
    (zoneFilter === "all" || zoneFilter === "up" ? zones.up.length : 0) +
    (zoneFilter === "all" || zoneFilter === "down" ? outCount : 0) +
    (zoneFilter === "all" || zoneFilter === "counters" ? zones.counters.length : 0) +
    (zoneFilter === "all" || zoneFilter === "alts" ? zones.alts.length : 0);

  // Список видимых исходящих секций (под фокусной карточкой)
  const outgoingSections: {
    key: ZoneKey;
    label: string;
    items: Technique[];
    tone: PillTone;
    connectorColor: string;
    dashed?: boolean;
    end?: "arrow" | "dot";
    cardVariant?: "default" | "counter";
  }[] = [];

  if ((zoneFilter === "all" || zoneFilter === "down") && zones.down.length > 0) {
    outgoingSections.push({
      key: "down",
      label: "Что дальше",
      items: zones.down,
      tone: "primary",
      connectorColor: "var(--color-primary)",
    });
  }
  if ((zoneFilter === "all" || zoneFilter === "down") && zones.subs.length > 0) {
    outgoingSections.push({
      key: "subs",
      label: "Сабмишены",
      items: zones.subs,
      tone: "sub",
      connectorColor: "var(--group-submission)",
    });
  }
  if ((zoneFilter === "all" || zoneFilter === "counters") && zones.counters.length > 0) {
    outgoingSections.push({
      key: "counters",
      label: "Контры соперника",
      items: zones.counters,
      tone: "info",
      connectorColor: "var(--info-ink)",
      dashed: true,
      cardVariant: "counter",
    });
  }
  if ((zoneFilter === "all" || zoneFilter === "alts") && zones.alts.length > 0) {
    outgoingSections.push({
      key: "alts",
      label: "Альтернативы",
      items: zones.alts,
      tone: "muted",
      connectorColor: "var(--color-muted-foreground)",
      dashed: true,
      end: "dot",
    });
  }

  const showUp = (zoneFilter === "all" || zoneFilter === "up") && zones.up.length > 0;

  return (
    <div className="space-y-3 pb-4">
      {/* Строка 1: поиск по технике и синонимам + кнопка легенды */}
      <div className="flex items-center gap-2">
        <div ref={searchBoxRef} className="relative flex-1">
          <SearchInput
            value={query}
            onChange={(val) => {
              setQuery(val);
              setSearchOpen(val.trim().length > 0);
            }}
            placeholder="Найти технику или позицию..."
          />

          {searchOpen && query.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-[55dvh] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg">
              {searchResults.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                  Ничего не найдено по запросу «{query.trim()}»
                </p>
              ) : (
                searchResults.map(({ tech, matchedAlias }) => (
                  <button
                    key={tech.id}
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setSearchOpen(false);
                      goTo(tech.id, { scroll: false });
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{tech.nameRu}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {matchedAlias ? `Синоним: ${matchedAlias}` : tech.nameEn}
                      </p>
                    </div>
                    <span
                      className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold"
                      style={{ color: GROUP_COLOR[tech.group] }}
                    >
                      {GROUP_LABEL[tech.group]}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <IconButton
          label="Как читать карту"
          variant="outline"
          size="md"
          onClick={() => setLegendOpen(true)}
          className="h-10 w-10 bg-card"
        >
          <HelpCircle className="h-4 w-4" />
        </IconButton>
      </div>

      {/* Строка 2: режим (Цепочка / Обзор) + фильтр «Мой прогресс» */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
          role="tablist"
          aria-label="Режим карты"
        >
          {(
            [
              { value: "chain", label: "Цепочка" },
              { value: "overview", label: "Обзор" },
            ] as const
          ).map((opt) => {
            const active = mode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  haptic("light");
                  setMode(opt.value);
                }}
                className={cn(
                  "min-h-8 rounded-lg px-3.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-card font-semibold text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {mode === "chain" && (
          <Chip
            active={onlyMyProgress}
            onClick={() => {
              haptic("light");
              setOnlyMyProgress((v) => !v);
            }}
            className="min-h-8 px-3 py-1"
          >
            Мой прогресс
          </Chip>
        )}
      </div>

      {/* Режим «Цепочка»: фильтры зон + хлебные крошки + вертикальный атлас */}
      {mode === "chain" ? (
        <>
          {/* Строка 3: горизонтальная лента фильтров зон */}
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5">
            <Chip
              active={zoneFilter === "all"}
              onClick={() => setZoneFilter("all")}
              className="shrink-0 min-h-8 px-3 py-1"
            >
              Все
            </Chip>
            {zones.up.length > 0 && (
              <Chip
                active={zoneFilter === "up"}
                onClick={() => setZoneFilter("up")}
                className="shrink-0 min-h-8 px-3 py-1"
              >
                Откуда ({zones.up.length})
              </Chip>
            )}
            {outCount > 0 && (
              <Chip
                active={zoneFilter === "down"}
                onClick={() => setZoneFilter("down")}
                className="shrink-0 min-h-8 px-3 py-1"
              >
                Куда ({outCount})
              </Chip>
            )}
            {zones.counters.length > 0 && (
              <Chip
                active={zoneFilter === "counters"}
                onClick={() => setZoneFilter("counters")}
                className="shrink-0 min-h-8 px-3 py-1"
              >
                Контры ({zones.counters.length})
              </Chip>
            )}
            {zones.alts.length > 0 && (
              <Chip
                active={zoneFilter === "alts"}
                onClick={() => setZoneFilter("alts")}
                className="shrink-0 min-h-8 px-3 py-1"
              >
                Альт ({zones.alts.length})
              </Chip>
            )}
          </div>

          {/* Строка 4: хлебные крошки пути по цепочке */}
          {history.length > 0 && (
            <div className="flex items-center gap-2 rounded-2xl border border-primary/30 bg-card p-1.5 shadow-2xs">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary-soft px-3 text-[13px] font-semibold text-primary transition hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Назад</span>
              </button>

              <div
                ref={breadcrumbsRef}
                className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pr-1 text-xs"
              >
                {history.map((id, idx) => {
                  const item = TECH_BY_ID[id];
                  if (!item) return null;
                  return (
                    <span key={`${id}-${idx}`} className="inline-flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => jumpToHistoryIndex(idx)}
                        className="rounded-md px-1.5 py-0.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                      >
                        {item.label}
                      </button>
                      <ChevronRight className="h-3 w-3 text-muted-foreground/60" aria-hidden="true" />
                    </span>
                  );
                })}
                <span className="shrink-0 px-1.5 py-0.5 font-semibold text-foreground">
                  {focus.label}
                </span>
              </div>
            </div>
          )}

          {/* Вертикальный поток: Откуда -> Фокус -> Исходящие зоны */}
          <div className="pt-1">
            {showUp && (
              <div>
                <ZonePill label="Откуда попадаешь" count={zones.up.length} tone="default" />
                <div className="mt-2">
                  <AtlasZoneGrid
                    items={zones.up}
                    expanded={Boolean(expandedZones.up)}
                    onToggleExpand={() => toggleExpand("up")}
                    progress={progress}
                    favorites={favorites}
                    recIds={recIds}
                    onSelect={(id) => goTo(id)}
                  />
                </div>
                <VerticalConnector height={28} color="var(--color-muted-foreground)" end="arrow" />
              </div>
            )}

            <AtlasFocusCard
              focus={focus}
              status={progress[focus.id] ?? "not_started"}
              isFav={Boolean(favorites[focus.id])}
              isRecommended={recIds.has(focus.id)}
              counts={{
                up: zones.up.length,
                out: outCount,
                counters: zones.counters.length,
                alts: zones.alts.length,
              }}
              paired={paired}
              onCycleStatus={() => {
                haptic("light");
                cycleStatus(focus.id);
              }}
              onToggleFav={() => {
                haptic("light");
                toggleFavorite(focus.id);
              }}
              onSelectPaired={(id) => goTo(id)}
              cardRef={focusCardRef}
            />

            {outgoingSections.map((sec, idx) => (
              <div key={sec.key} className={idx === 0 ? "" : "mt-5"}>
                {/* Только первая зона под фокусом стыкуется стеблем с фокусной карточкой */}
                {idx === 0 && (
                  <VerticalConnector
                    height={14}
                    color={sec.connectorColor}
                    dashed={sec.dashed}
                    end="none"
                  />
                )}
                <ZonePill label={sec.label} count={sec.items.length} tone={sec.tone} />
                <VerticalConnector
                  height={16}
                  color={sec.connectorColor}
                  dashed={sec.dashed}
                  end={sec.end ?? "arrow"}
                />
                <AtlasZoneGrid
                  items={sec.items}
                  expanded={Boolean(expandedZones[sec.key])}
                  onToggleExpand={() => toggleExpand(sec.key)}
                  progress={progress}
                  favorites={favorites}
                  recIds={recIds}
                  variant={sec.cardVariant}
                  onSelect={(id) => goTo(id)}
                />
              </div>
            ))}

            {totalVisibleNeighbors === 0 && (
              <div className="mt-4">
                <EmptyState
                  icon={<Compass className="h-8 w-8" />}
                  title="Нет связей по текущему фильтру"
                  hint={
                    onlyMyProgress
                      ? "У этой техники пока нет соседних приёмов в твоём прогрессе или избранном."
                      : "Попробуй переключить фильтр зон на «Все»."
                  }
                  action={
                    <>
                      {onlyMyProgress && (
                        <Button size="sm" variant="secondary" onClick={() => setOnlyMyProgress(false)}>
                          Показать все техники
                        </Button>
                      )}
                      {zoneFilter !== "all" && (
                        <Button size="sm" variant="secondary" onClick={() => setZoneFilter("all")}>
                          Все зоны
                        </Button>
                      )}
                    </>
                  }
                />
              </div>
            )}
          </div>
        </>
      ) : (
        /* Режим «Обзор»: 4 фазы схватки вертикально */
        <div className="space-y-1 pt-1">
          {overviewPhases.map((phase, idx) => {
            const single = phase.items.length === 1;
            return (
              <div key={phase.label}>
                {idx > 0 && (
                  <VerticalConnector
                    height={24}
                    color="var(--color-muted-foreground)"
                    end="arrow"
                  />
                )}
                <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                  {phase.label}
                </p>
                <div
                  className={
                    single
                      ? "mx-auto w-[calc(50%-5px)] min-w-[168px]"
                      : "grid grid-cols-2 gap-2.5 auto-rows-fr"
                  }
                >
                  {phase.items.map((item) => (
                    <OverviewPositionCard
                      key={item.tech.id}
                      item={item}
                      onOpen={(id) => goTo(id, { resetHistory: true, scroll: false })}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Шторка легенды */}
      {legendOpen && (
        <Sheet
          kicker="Подсказка"
          title="Как пользоваться картой"
          onClose={() => setLegendOpen(false)}
        >
          <div className="space-y-4 text-sm text-foreground">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Навигация
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Нажми на любую соседнюю карточку, чтобы перенести её в центр и увидеть её входы,
                продолжения и контры. Путь сохраняется сверху в строке навигации, а кнопка
                «Разбор» ведёт к полному описанию и видео.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Типы связей
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="h-0.5 w-6 rounded-full bg-primary" />
                  <span>Сплошная линия: прямой переход или продолжение атаки</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-0.5 w-6 border-t-2 border-dashed"
                    style={{ borderColor: "var(--info-ink)" }}
                  />
                  <span>Синий пунктир: контрдействие или защита соперника</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="h-0.5 w-6 border-t-2 border-dashed border-muted-foreground" />
                  <span>Серый пунктир: альтернативная техника с тем же входом</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Статусы и метки
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Circle className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>Не начато</span>
                </div>
                <div className="flex items-center gap-2">
                  <CircleDot className="h-3.5 w-3.5" style={{ color: "var(--status-progress)" }} />
                  <span>В процессе</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5" style={{ color: "var(--status-done-ink)" }} />
                  <span>Изучено</span>
                </div>
                <div className="flex items-center gap-2">
                  <Crown className="h-3.5 w-3.5" style={{ color: "var(--brand-gold-ink)", fill: "var(--brand-gold)" }} />
                  <span>Избранное</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Полоса слева: уровень пояса
              </p>
              <div className="flex flex-wrap gap-2 text-xs">
                {(["white", "blue", "purple", "brown", "black"] as const).map((b) => (
                  <span
                    key={b}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-black/10"
                      style={{ background: `var(--belt-${b})` }}
                    />
                    {BELT_LABEL[b]}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
