import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/bjj/AppShell";
import { TechniquesTabs } from "@/components/bjj/TechniquesTabs";
import { TechniqueRow } from "@/components/bjj/TechniqueCard";
import { GlossaryProvider, GlossaryText } from "@/components/bjj/GlossaryText";
import { parseHtmlList } from "@/components/bjj/technique/TechniqueSections";
import { Chip, EmptyState, PageHeader } from "@/components/bjj/ui";
import { TECHNIQUES, TECH_BY_ID, useTechniqueContent } from "@/lib/bjj/data";
import { GROUP_LABEL } from "@/lib/bjj/constants";
import {
  SITUATION_BLOCKS,
  SITUATION_SLOT_LABEL,
  getPairedSituation,
  type SituationSlot,
} from "@/lib/bjj/situations";
import type { Group, Technique } from "@/lib/bjj/types";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ChevronRight,
  Compass,
  Search,
  Shield,
  X,
} from "lucide-react";

type SituationsSearch = {
  s?: number;
  mode?: "vs";
  t?: number;
};

export const Route = createFileRoute("/situations")({
  component: SituationsPage,
  // Выбранная ситуация или контрдействие в search-параметрах: переживают уход на карточку техники
  validateSearch: (search: Record<string, unknown>): SituationsSearch => {
    const out: SituationsSearch = {};
    const s = Number(search.s);
    if (Number.isFinite(s) && s > 0) out.s = s;
    if (search.mode === "vs") out.mode = "vs";
    const t = Number(search.t);
    if (Number.isFinite(t) && t > 0) out.t = t;
    return out;
  },
});

const GRID = "grid grid-cols-[1fr_74px_74px] gap-x-2";
const ATTACK_GROUPS = new Set<Group>(["submission", "guard_pass", "sweep", "takedown"]);
const VS_FILTERS: { key: Group | "all"; label: string }[] = [
  { key: "all", label: "Все" },
  { key: "submission", label: "Сабмишны" },
  { key: "guard_pass", label: "Проходы" },
  { key: "sweep", label: "Свипы" },
  { key: "takedown", label: "Тейкдауны" },
];

// Собираем техники-ответы для атакующей техники (явные counters + обратные escape/retention)
function getCounterTechs(tech: Technique): Technique[] {
  const out: Technique[] = [];
  const seen = new Set<number>();
  for (const id of tech.counters ?? []) {
    const t = TECH_BY_ID[id];
    if (t && t.id !== tech.id && !seen.has(t.id)) {
      seen.add(t.id);
      out.push(t);
    }
  }
  if (ATTACK_GROUPS.has(tech.group)) {
    for (const t of TECHNIQUES) {
      if (
        t.id !== tech.id &&
        !seen.has(t.id) &&
        (t.group === "escape" || t.group === "retention") &&
        (t.setup_from.includes(tech.id) || t.common_setups.includes(tech.id))
      ) {
        seen.add(t.id);
        out.push(t);
      }
    }
  }
  return out;
}

function matchesAttackQuery(t: Technique, q: string): boolean {
  if (!q) return true;
  const hay = `${t.nameRu} ${t.nameEn} ${t.label} ${(t.aliases ?? []).join(" ")}`.toLowerCase();
  return hay.includes(q);
}

function SituationsPage() {
  return (
    <AppShell>
      <div className="space-y-3">
        <PageHeader kicker="Разбор ситуаций" title="Что если…" className="px-1" />
        <TechniquesTabs />
        <Decide />
      </div>
    </AppShell>
  );
}

function Decide() {
  const { s: situationParam, mode, t: counterTechParam } = Route.useSearch();
  const navigate = Route.useNavigate();
  const situationId = situationParam ?? null;
  const counterTechId = counterTechParam ?? null;
  const isVsMode = mode === "vs";

  const [query, setQuery] = useState("");
  const [vsFilter, setVsFilter] = useState<Group | "all">("all");

  const situation = situationId != null ? TECH_BY_ID[situationId] : null;
  const counterTech = counterTechId != null ? TECH_BY_ID[counterTechId] : null;
  const goPos = (id: number) => navigate({ search: { s: id } });
  const goVs = (id: number) => navigate({ search: { mode: "vs", t: id } });

  // Все атакующие техники, по которым есть контры (текст или связанные техники-ответы)
  const attackEntries = useMemo(() => {
    return TECHNIQUES.filter((t) => ATTACK_GROUPS.has(t.group))
      .map((t) => {
        const answers = getCounterTechs(t);
        return { tech: t, answers };
      })
      .filter((x) => x.tech.hasCounters || x.answers.length > 0)
      .sort((a, b) => a.tech.difficulty - b.tech.difficulty || a.tech.id - b.tech.id);
  }, []);

  const options = useMemo(() => {
    if (situationId == null) return null;
    const out: Record<string, Technique[]> = { attacks: [], sweeps: [], transitions: [], escapes: [] };
    const src = TECH_BY_ID[situationId];
    if (!src) return out;
    const targets = new Set<number>(src.chain_to);
    for (const t of TECHNIQUES) if (t.setup_from.includes(situationId)) targets.add(t.id);
    for (const id of targets) {
      const t = TECH_BY_ID[id];
      if (!t || t.id === situationId) continue;
      if (t.group === "submission" || t.group === "guard_pass" || t.group === "takedown") out.attacks.push(t);
      else if (t.group === "sweep") out.sweeps.push(t);
      else if (t.group === "escape" || t.group === "retention") out.escapes.push(t);
      else out.transitions.push(t);
    }
    return out;
  }, [situationId]);

  // Детальный экран: против конкретного приёма (?mode=vs&t=ID)
  if (counterTech) {
    return (
      <CounterDetail
        tech={counterTech}
        onBack={() => navigate({ search: { mode: "vs" } })}
      />
    );
  }

  // Детальный экран: позиция (?s=ID)
  if (situation && options) {
    const empty =
      !options.attacks.length && !options.sweeps.length && !options.transitions.length && !options.escapes.length;
    const paired = situationId != null ? getPairedSituation(situationId) : null;
    return (
      <div className="space-y-4">
        <button
          onClick={() => navigate({ search: {} })}
          className="-mx-2 inline-flex min-h-11 items-center gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          К ситуациям
        </button>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Твоя ситуация</p>
          <h2 className="mt-0.5 text-base font-semibold">
            {(situationId != null && SITUATION_SLOT_LABEL[situationId]) || situation.nameRu}
          </h2>
          {paired && (
            <button
              type="button"
              onClick={() => goPos(paired.id)}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium text-primary transition hover:bg-muted"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Сменить сторону: {paired.verb === "Под" ? "снизу" : paired.verb.toLowerCase()}
            </button>
          )}
        </div>
        {empty ? (
          <p className="px-1 text-xs text-muted-foreground">Для этой позиции пока нет размеченных вариантов.</p>
        ) : (
          <>
            <OptionSection title="Атаки" items={options.attacks} />
            <OptionSection title="Свипы" items={options.sweeps} />
            <OptionSection title="Переходы" items={options.transitions} />
            <OptionSection title="Выходы и защита" items={options.escapes} />
          </>
        )}
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const matchedPosCount = SITUATION_BLOCKS.reduce(
    (sum, block) => sum + block.filter((p) => !q || p.name.toLowerCase().includes(q)).length,
    0,
  );
  const matchedVsAll = attackEntries.filter((x) => matchesAttackQuery(x.tech, q));
  const matchedVs = matchedVsAll.filter((x) => vsFilter === "all" || x.tech.group === vsFilter);

  return (
    <div className="space-y-3">
      {/* Переключатель режимов: Позиции / Против приёма */}
      <div className="grid grid-cols-2 gap-2">
        <ModeTab
          active={!isVsMode}
          onClick={() => navigate({ search: {} })}
          icon={<Compass className="h-4 w-4" />}
        >
          Позиции
        </ModeTab>
        <ModeTab
          active={isVsMode}
          onClick={() => navigate({ search: { mode: "vs" } })}
          icon={<Shield className="h-4 w-4" />}
        >
          Против приёма
        </ModeTab>
      </div>

      <p className="px-1 text-xs text-muted-foreground">
        {isVsMode
          ? "Выбери приём, который соперник делает против тебя: покажем защиту и контры."
          : "Выбери позицию и сторону, покажем, что из неё делать: атаки, свипы, переходы и выходы."}
      </p>

      {/* Поиск с кнопкой очистки */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isVsMode ? "Найти приём (нислайс, треугольник, армбар)…" : "Найти позицию…"}
          className="w-full rounded-xl border border-input bg-card py-2.5 pl-9 pr-9 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted"
            aria-label="Очистить"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {!isVsMode ? (
        <>
          <div className={`${GRID} px-1 text-[10px] uppercase tracking-widest text-muted-foreground`}>
            <span>Позиция</span>
            <span />
            <span />
          </div>
          {matchedPosCount === 0 ? (
            <EmptyState
              icon={<Search className="h-7 w-7" />}
              title="Позиция не найдена"
              hint="Попробуй другой запрос или посмотри контры против приёма."
              action={
                q && matchedVsAll.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => navigate({ search: { mode: "vs" } })}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
                  >
                    Найти «{query.trim()}» в «Против приёма» ({matchedVsAll.length})
                  </button>
                ) : undefined
              }
            />
          ) : (
            SITUATION_BLOCKS.map((block, bi) => {
              const rows = block.filter((p) => !q || p.name.toLowerCase().includes(q));
              if (!rows.length) return null;
              return (
                <div key={bi} className="space-y-1.5 border-t border-border pt-2.5 first:border-t-0 first:pt-0">
                  {rows.map((p) => (
                    <div key={p.name} className={`${GRID} items-center px-1`}>
                      <span className="pr-1 text-[13px] leading-tight">{p.name}</span>
                      {p.play ? <RoleBtn slot={p.play} onGo={goPos} /> : <span />}
                      {p.vs ? <RoleBtn slot={p.vs} onGo={goPos} /> : <span />}
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </>
      ) : (
        <>
          {/* Горизонтальный фильтр по группам атак */}
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {VS_FILTERS.map((f) => (
              <Chip
                key={f.key}
                active={vsFilter === f.key}
                onClick={() => setVsFilter(f.key)}
                className="shrink-0"
              >
                {f.label}
              </Chip>
            ))}
          </div>

          {matchedVs.length === 0 ? (
            <EmptyState
              icon={<Shield className="h-7 w-7" />}
              title="Ничего не найдено"
              hint="Попробуй другой запрос или сними фильтр."
              action={
                q && matchedPosCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => navigate({ search: {} })}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
                  >
                    Найти «{query.trim()}» в «Позициях» ({matchedPosCount})
                  </button>
                ) : undefined
              }
            />
          ) : (
            <ul className="space-y-1.5">
              {matchedVs.map(({ tech, answers }) => (
                <li key={tech.id}>
                  <button
                    type="button"
                    onClick={() => goVs(tech.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left transition hover:bg-muted"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium leading-tight">{tech.nameRu}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{GROUP_LABEL[tech.group]}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {answers.length > 0 && (
                        <span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-400">
                          {answers.length}
                        </span>
                      )}
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function CounterDetail({ tech, onBack }: { tech: Technique; onBack: () => void }) {
  const content = useTechniqueContent(tech.id, "ru");
  const answers = useMemo(() => getCounterTechs(tech), [tech]);
  const counterItems = content?.counters ? parseHtmlList(content.counters) : [];
  const tapWarning = tech.content.ru?.tapWarning;

  return (
    <GlossaryProvider className="space-y-4">
      <button
        onClick={onBack}
        className="-mx-2 inline-flex min-h-11 items-center gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        К ситуациям
      </button>

      <div className="rounded-2xl border border-border bg-card p-4">
        <p className="text-[11px] uppercase tracking-widest text-sky-700 dark:text-sky-400">Соперник делает</p>
        <h2 className="mt-0.5 text-base font-semibold">{tech.nameRu}</h2>
        <p className="text-xs text-muted-foreground">{tech.nameEn}</p>
        <Link
          to="/technique/$id"
          params={{ id: String(tech.id) }}
          className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          Карточка техники
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {tapWarning && tapWarning !== "Нет" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <b>Когда стучать:</b> <GlossaryText text={tapWarning} excludeTechId={tech.id} />
          </p>
        </div>
      )}

      {!content && <div className="h-28 animate-pulse rounded-2xl bg-muted" aria-hidden />}

      {content && counterItems.length > 0 && (
        <section className="rounded-2xl border-l-4 border-l-sky-500 border-y border-r border-sky-500/20 bg-sky-500/5 p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Shield className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            Что делать в ответ
          </h3>
          <ul className="mt-2.5 space-y-2">
            {counterItems.map((it, i) => (
              <li key={i} className="flex gap-2 text-sm leading-relaxed">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-600 dark:text-sky-400" />
                <span>
                  <GlossaryText text={it} excludeTechId={tech.id} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {content && counterItems.length === 0 && answers.length === 0 && (
        <p className="px-1 text-xs text-muted-foreground">Для этого приёма контры пока не размечены.</p>
      )}

      <OptionSection title="Техники-ответы" items={answers} />
    </GlossaryProvider>
  );
}

function ModeTab({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center justify-center gap-2 rounded-xl border-2 py-2.5 text-sm font-medium transition-all ${
        active ? "border-ring bg-primary/10 text-foreground" : "border-border bg-card text-muted-foreground"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function RoleBtn({ slot, onGo }: { slot: SituationSlot; onGo: (id: number) => void }) {
  return (
    <button
      onClick={() => onGo(slot.id)}
      className="rounded-lg border border-border bg-card px-1 py-2 text-center text-xs font-medium text-primary transition hover:bg-muted"
    >
      {slot.verb}
    </button>
  );
}

function OptionSection({ title, items }: { title: string; items: Technique[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">
        {title} <span className="text-muted-foreground">({items.length})</span>
      </h3>
      <ul className="space-y-1.5">
        {items.map((t) => (
          <li key={t.id}>
            <TechniqueRow technique={t} />
          </li>
        ))}
      </ul>
    </section>
  );
}
