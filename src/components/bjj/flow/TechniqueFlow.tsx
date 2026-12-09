import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  useNodesState,
  useReactFlow,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Chip, IconButton, SearchInput, Sheet } from "@/components/bjj/ui";
import { TECHNIQUES, TECH_BY_ID } from "@/lib/bjj/data";
import { useProgress, useProfile, useFavorites } from "@/lib/bjj/store";
import { nextToLearn, currentFocus } from "@/lib/bjj/recommend";
import { BELT_LABEL, GROUP_LABEL } from "@/lib/bjj/constants";
import { getPairedSituation } from "@/lib/bjj/situations";
import { haptic } from "@/lib/telegram";
import type { ProgressStatus } from "@/lib/bjj/types";
import {
  layoutFlow,
  layoutOverview,
  type ZoneFilter,
  type ZoneKey,
} from "./flowLayout";
import {
  MoreZoneNode,
  OverviewPositionNode,
  TechniqueNode,
  ZoneLabelNode,
} from "./TechniqueNode";
import { FlowEdges } from "./FlowEdges";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Circle,
  CircleDot,
  Crosshair,
  HelpCircle,
  Minus,
  Plus,
} from "lucide-react";

const nodeTypes = {
  tech: TechniqueNode,
  zone: ZoneLabelNode,
  more: MoreZoneNode,
  overview: OverviewPositionNode,
};

type MapMode = "chain" | "overview";

const STATUS_ICON = { not_started: Circle, in_progress: CircleDot, done: Check } as const;
const STATUS_COLOR: Record<ProgressStatus, string> = {
  not_started: "var(--status-idle)",
  in_progress: "var(--status-progress)",
  done: "var(--status-done-ink)",
};

// Авто-центрирование без размонтирования ReactFlow (плавный переход при смене фокуса/режима)
function AutoFit({ trigger }: { trigger: string }) {
  const rf = useReactFlow();
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      rf.fitView({ padding: 0.14, maxZoom: 1.05, duration: 220 });
    });
    return () => window.cancelAnimationFrame(id);
  }, [rf, trigger]);
  return null;
}

// Компактная пилюля масштаба [- | ◎ | +] над Focus Dock
function ZoomControls() {
  const rf = useReactFlow();
  return (
    <div className="absolute bottom-[68px] right-2.5 z-10 flex items-center overflow-hidden rounded-full border border-border bg-card/90 shadow-md backdrop-blur-md">
      <button
        type="button"
        onClick={() => rf.zoomOut({ duration: 180 })}
        aria-label="Уменьшить"
        className="grid h-10 w-10 place-items-center text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <Minus className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => rf.fitView({ padding: 0.14, maxZoom: 1.05, duration: 220 })}
        aria-label="Центрировать"
        className="grid h-10 w-10 place-items-center border-x border-border text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <Crosshair className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => rf.zoomIn({ duration: 180 })}
        aria-label="Увеличить"
        className="grid h-10 w-10 place-items-center text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

// Кэш состояния карты на время сессии (возврат с карточки техники восстанавливает фокус и режим)
let flowFocusCache: number | null = null;
let flowModeCache: MapMode = "chain";

export function TechniqueFlow() {
  const { profile } = useProfile();
  const { progress, cycleStatus } = useProgress();
  const { favorites } = useFavorites();

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Стартовая техника фокуса: рекомендация -> текущий фокус -> первая по поясу
  const startId = useMemo(() => {
    const rec =
      nextToLearn(TECHNIQUES, progress, profile.belt, 1, {
        goal: profile.goal,
        gi: profile.gi,
        noGi: profile.noGi,
      })[0] ?? currentFocus(TECHNIQUES, progress);
    if (rec) return rec.id;
    const belt = TECHNIQUES.find((t) => t.belt === profile.belt);
    return (belt ?? TECHNIQUES[0]).id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.belt, profile.goal, profile.gi, profile.noGi]);

  const recommendedId = useMemo(() => {
    const rec =
      nextToLearn(TECHNIQUES, progress, profile.belt, 1, {
        goal: profile.goal,
        gi: profile.gi,
        noGi: profile.noGi,
      })[0] ?? currentFocus(TECHNIQUES, progress);
    return rec?.id ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.belt, profile.goal, profile.gi, profile.noGi, progress]);

  const [mode, setModeState] = useState<MapMode>(flowModeCache);
  const [focusId, setFocusId] = useState<number | null>(flowFocusCache);
  const [inspectedId, setInspectedId] = useState<number | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [zoneFilter, setZoneFilter] = useState<ZoneFilter>("all");
  const [expandedZones, setExpandedZones] = useState<Set<ZoneKey>>(() => new Set());
  const [onlyMyProgress, setOnlyMyProgress] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);

  const activeId = focusId ?? startId;
  const focus = TECH_BY_ID[activeId];

  const setMode = (next: MapMode) => {
    flowModeCache = next;
    setModeState(next);
    setInspectedId(null);
  };

  // Раскладка для текущего режима
  const chainLayout = useMemo(
    () =>
      focus
        ? layoutFlow(focus, {
            zoneFilter,
            expandedZones,
            userBelt: profile.belt,
            progress,
            favorites,
            onlyMyProgress,
          })
        : { nodes: [], edges: [], zones: { up: [], down: [], subs: [], counters: [], alts: [] } },
    [focus, zoneFilter, expandedZones, profile.belt, progress, favorites, onlyMyProgress],
  );

  const overviewLayout = useMemo(
    () => (mode === "overview" ? layoutOverview(progress, favorites) : { nodes: [], edges: [] }),
    [mode, progress, favorites],
  );

  const activeLayout = mode === "overview" ? overviewLayout : chainLayout;
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>([]);

  // Поиск техники с учётом сленговых aliases
  const [query, setQuery] = useState("");
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return TECHNIQUES.filter((t) => {
      const hay = `${t.nameRu} ${t.nameEn} ${t.label} ${(t.aliases ?? []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    }).slice(0, 8);
  }, [query]);

  // Закрытие выпадающего поиска по клику вне
  useEffect(() => {
    if (!query) return;
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as globalThis.Node)) {
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [query]);

  // Адаптивная высота графа под экран телефона
  const BELOW_GRAPH = 92;
  const graphRef = useRef<HTMLDivElement>(null);
  const [graphH, setGraphH] = useState(0);
  useLayoutEffect(() => {
    const compute = () => {
      const el = graphRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      setGraphH(Math.max(340, window.innerHeight - top - BELOW_GRAPH));
    };
    compute();
    window.addEventListener("resize", compute);
    return () => window.removeEventListener("resize", compute);
  }, [mounted, mode]);

  // Множество узлов, связанных с инспектируемым узлом (для приглушения остальных)
  const relatedSet = useMemo(() => {
    if (inspectedId == null) return null;
    const set = new Set<string>([String(inspectedId)]);
    for (const e of activeLayout.edges) {
      if (e.source === String(inspectedId)) set.add(e.target);
      if (e.target === String(inspectedId)) set.add(e.source);
    }
    return set;
  }, [inspectedId, activeLayout.edges]);

  // Вливаем статусы, короны, инспекцию и dimming в узлы React Flow
  useEffect(() => {
    setRfNodes(
      activeLayout.nodes.map((n) => {
        if (n.type === "tech") {
          const nid = Number(n.id);
          return {
            ...n,
            selected: nid === (inspectedId ?? activeId),
            data: {
              ...n.data,
              status: progress[nid] ?? "not_started",
              crown: !!favorites[nid],
              recommended: nid === recommendedId,
              inspected: nid === inspectedId,
              dimmed: relatedSet != null && !relatedSet.has(n.id),
            },
          };
        }
        if (n.type === "overview") {
          const nid = Number(n.id);
          return {
            ...n,
            selected: nid === inspectedId,
            data: {
              ...n.data,
              inspected: nid === inspectedId,
            },
          };
        }
        return n;
      }),
    );
  }, [activeLayout.nodes, progress, favorites, recommendedId, activeId, inspectedId, relatedSet, setRfNodes]);

  const applyFocus = useCallback((id: number) => {
    flowFocusCache = id;
    setFocusId(id);
    setInspectedId(null);
    setZoneFilter("all");
    setExpandedZones(new Set());
  }, []);

  const goTo = useCallback(
    (id: number) => {
      if (!TECH_BY_ID[id]) return;
      haptic("light");
      if (mode === "overview") {
        setMode("chain");
        applyFocus(id);
        return;
      }
      if (id === activeId) {
        setInspectedId(null);
        return;
      }
      setHistory((h) => [...h, activeId]);
      applyFocus(id);
    },
    [activeId, applyFocus, mode],
  );

  const goBack = () => {
    haptic("light");
    setHistory((h) => {
      const prev = h[h.length - 1];
      if (prev == null) return h;
      applyFocus(prev);
      return h.slice(0, -1);
    });
  };

  const toggleExpandZone = (zone: ZoneKey) => {
    haptic("light");
    setExpandedZones((prev) => {
      const next = new Set(prev);
      if (next.has(zone)) next.delete(zone);
      else next.add(zone);
      return next;
    });
  };

  // Узел, который сейчас отображается в нижнем Focus Dock
  const dockTech = TECH_BY_ID[inspectedId ?? activeId] ?? focus;
  const dockStatus: ProgressStatus = dockTech ? (progress[dockTech.id] ?? "not_started") : "not_started";
  const DockStatusIcon = STATUS_ICON[dockStatus];
  const paired = mode === "chain" && focus ? getPairedSituation(focus.id) : null;

  const downTotal = chainLayout.zones.down.length + chainLayout.zones.subs.length;
  const fitTrigger = `${mode}:${activeId}:${zoneFilter}:${onlyMyProgress}:${[...expandedZones].sort().join(",")}`;

  return (
    <div className="flex flex-col">
      {/* Строка 1: условный Назад + поиск по всей ширине + кнопка легенды */}
      <div ref={searchWrapRef} className="relative mb-2 flex items-center gap-1.5">
        {history.length > 0 && mode === "chain" && (
          <IconButton
            label="Назад по карте"
            size="md"
            variant="outline"
            onClick={goBack}
            className="shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </IconButton>
        )}
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Найти технику (нислайс, длр, армбар)…"
          className="min-w-0 flex-1"
        />
        <IconButton
          label="Легенда карты"
          size="md"
          variant="outline"
          onClick={() => setLegendOpen(true)}
          className="shrink-0"
        >
          <HelpCircle className="h-4 w-4" />
        </IconButton>

        {searchResults.length > 0 && (
          <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
            {searchResults.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  goTo(t.id);
                  setQuery("");
                }}
                className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-muted"
                style={{ borderLeft: `3px solid var(--belt-${t.belt})` }}
              >
                <span className="min-w-0 flex-1 truncate font-medium">{t.nameRu}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {GROUP_LABEL[t.group]}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Строка 2: переключатель Цепочка/Обзор + фильтры зон (без системного ползунка) */}
      <div className="no-scrollbar -mx-1 mb-2 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5">
        <div className="flex shrink-0 rounded-xl bg-muted p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode("chain")}
            className={`min-h-8 rounded-lg px-2.5 py-1 font-medium transition ${
              mode === "chain" ? "bg-card font-semibold text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            Цепочка
          </button>
          <button
            type="button"
            onClick={() => setMode("overview")}
            className={`min-h-8 rounded-lg px-2.5 py-1 font-medium transition ${
              mode === "overview" ? "bg-card font-semibold text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            Обзор
          </button>
        </div>

        {mode === "chain" && (
          <>
            <Chip
              active={onlyMyProgress}
              onClick={() => setOnlyMyProgress((v) => !v)}
              className="shrink-0"
            >
              Мой прогресс
            </Chip>
            <Chip active={zoneFilter === "all"} onClick={() => setZoneFilter("all")} className="shrink-0">
              Все
            </Chip>
            {chainLayout.zones.up.length > 0 && (
              <Chip active={zoneFilter === "up"} onClick={() => setZoneFilter("up")} className="shrink-0">
                Откуда ({chainLayout.zones.up.length})
              </Chip>
            )}
            {downTotal > 0 && (
              <Chip active={zoneFilter === "down"} onClick={() => setZoneFilter("down")} className="shrink-0">
                Куда ({downTotal})
              </Chip>
            )}
            {chainLayout.zones.counters.length > 0 && (
              <Chip
                active={zoneFilter === "counters"}
                onClick={() => setZoneFilter("counters")}
                className="shrink-0"
              >
                Контры ({chainLayout.zones.counters.length})
              </Chip>
            )}
            {chainLayout.zones.alts.length > 0 && (
              <Chip active={zoneFilter === "alts"} onClick={() => setZoneFilter("alts")} className="shrink-0">
                Альт ({chainLayout.zones.alts.length})
              </Chip>
            )}
            {paired && (
              <button
                type="button"
                onClick={() => goTo(paired.id)}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-primary hover:bg-muted"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                {paired.verb === "Под" ? "Снизу" : paired.verb}
              </button>
            )}
          </>
        )}
      </div>

      {/* Холст интерактивной карты */}
      <div
        ref={graphRef}
        className="relative overflow-hidden rounded-2xl border border-border"
        style={{ height: graphH || 420, background: "var(--map-bg)" }}
      >
        {mounted && (
          <ReactFlow
            nodes={rfNodes}
            edges={[]}
            onNodesChange={onNodesChange}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.14, maxZoom: 1.05 }}
            minZoom={0.35}
            maxZoom={1.5}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable
            proOptions={{ hideAttribution: true }}
            onPaneClick={() => setInspectedId(null)}
            onNodeClick={(_, n) => {
              if (n.type === "more") {
                const z = (n.data as { zone?: ZoneKey })?.zone;
                if (z) toggleExpandZone(z);
                return;
              }
              if (n.type === "overview") {
                const id = Number(n.id);
                if (inspectedId === id) goTo(id);
                else {
                  haptic("light");
                  setInspectedId(id);
                }
                return;
              }
              if (n.type === "tech") {
                const id = Number(n.id);
                // 1-й тап подсвечивает связи и открывает в Focus Dock; повторный переносит в центр
                if (id === activeId) {
                  setInspectedId(null);
                } else if (inspectedId === id) {
                  goTo(id);
                } else {
                  haptic("light");
                  setInspectedId(id);
                }
              }
            }}
          >
            <AutoFit trigger={fitTrigger} />
            <FlowEdges
              edges={activeLayout.edges}
              inspectedId={inspectedId != null ? String(inspectedId) : null}
            />
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1.25}
              color="var(--map-dot)"
            />
            <ZoomControls />
          </ReactFlow>
        )}

        {/* Нижний Focus Dock: быстрая смена статуса + «В центр» + «Открыть» */}
        {dockTech && (
          <div className="absolute inset-x-2.5 bottom-2.5 z-10 flex items-center justify-between gap-2 rounded-xl border border-border bg-card/95 p-2 shadow-md backdrop-blur-md">
            <button
              type="button"
              onClick={() => {
                haptic("medium");
                cycleStatus(dockTech.id);
              }}
              aria-label="Сменить статус изучения"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 transition-transform active:scale-95"
              style={{ borderColor: STATUS_COLOR[dockStatus], color: STATUS_COLOR[dockStatus] }}
            >
              <DockStatusIcon className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <div
              className="min-w-0 flex-1 pl-2"
              style={{ borderLeft: `3px solid var(--belt-${dockTech.belt})` }}
            >
              <p className="truncate text-xs font-bold leading-tight">{dockTech.nameRu}</p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {BELT_LABEL[dockTech.belt]} · {GROUP_LABEL[dockTech.group]}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {(mode === "overview" || (inspectedId != null && inspectedId !== activeId)) && (
                <button
                  type="button"
                  onClick={() => goTo(dockTech.id)}
                  className="inline-flex h-9 items-center rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition hover:bg-muted"
                >
                  {mode === "overview" ? "Цепочка" : "В центр"}
                </button>
              )}
              <Link
                to="/technique/$id"
                params={{ id: String(dockTech.id) }}
                onClick={() => haptic("light")}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
              >
                Открыть
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Шторка легенды карты */}
      {legendOpen && (
        <Sheet kicker="Справка" title="Легенда карты" onClose={() => setLegendOpen(false)}>
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                Типы связей
              </p>
              <div className="space-y-1.5 rounded-2xl border border-border bg-card p-3">
                <p className="flex items-center gap-2">
                  <span className="h-0.5 w-6 bg-muted-foreground" />
                  <span>Откуда попадаешь (вход в технику)</span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="h-0.5 w-6 bg-primary" />
                  <span>Что дальше и сабмишны (продолжения)</span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="h-0.5 w-6 border-t-2 border-dashed border-warning-ink" />
                  <span>Контры соперника (защита против приёма)</span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="h-0.5 w-6 border-t-2 border-dotted border-muted-foreground" />
                  <span>Альтернативы из той же позиции</span>
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                Управление
              </p>
              <ul className="space-y-1.5 rounded-2xl border border-border bg-card p-3 text-muted-foreground">
                <li>1-й тап по узлу: подсветить его связи и показать в нижней панели.</li>
                <li>2-й тап (или кнопка «В центр»): перестроить карту вокруг этого узла.</li>
                <li>Кнопка «+ Ещё N»: раскрыть остальные техники зоны вниз без сжатия масштаба.</li>
              </ul>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
