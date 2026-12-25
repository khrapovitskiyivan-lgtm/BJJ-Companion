import { useState, useMemo, useEffect } from "react";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { AppShell } from "@/components/bjj/AppShell";
import { TECH_BY_ID, TECHNIQUES, useTechniqueContent } from "@/lib/bjj/data";
import { BELT_LABEL, GROUP_LABEL } from "@/lib/bjj/constants";
import { useProgress, useProfile, useReviewed, useFavorites, useDiary } from "@/lib/bjj/store";
import { buildTechniqueLink, consumeDeepLinkTech, shareText } from "@/lib/bjj/share";
import { track } from "@/lib/bjj/telemetry";
import { effectiveStyleSet } from "@/lib/bjj/workoutCluster";
import { knownCount, nextStep, cardReason } from "@/lib/bjj/coachCard";
import { haptic } from "@/lib/telegram";
import { legalStatus, legalLabel, type LegalValue } from "@/lib/bjj/legal";
import type { Belt, ProgressStatus, Technique } from "@/lib/bjj/types";
import {
  ArrowRight,
  Check,
  Circle,
  CircleDot,
  NotebookPen,
  Share2,
  ShieldAlert,
  Sparkles,
  Crown,
} from "lucide-react";

// Новые компоненты
import { Breadcrumbs } from "@/components/bjj/technique/Breadcrumbs";
import { VideoBlock } from "@/components/bjj/technique/VideoBlock";
import { VideoInterestPrompt } from "@/components/bjj/technique/VideoInterestPrompt";
import { ChannelVideos } from "@/components/bjj/technique/ChannelVideos";
import {
  MechanismSection,
  InsightSection,
  NeutralSection,
  WarningSection,
  PracticeSection,
  CounterSection,
} from "@/components/bjj/technique/TechniqueSections";
import { getPairedSituation, isSituationPosition } from "@/lib/bjj/situations";
import { RelatedList } from "@/components/bjj/technique/RelatedList";
import { NotesSection } from "@/components/bjj/technique/NotesSection";
import { GlossaryProvider, GlossaryText } from "@/components/bjj/GlossaryText";
import { StyleBadges } from "@/components/bjj/StyleBadges";

import { Clock3, AlertTriangle } from "lucide-react";
import { BackButton, Badge, buttonClass } from "@/components/bjj/ui";

export const Route = createFileRoute("/technique/$id")({
  component: TechniquePage,
  notFoundComponent: () => (
    <AppShell>
      <div className="py-10 text-center">
        <p className="text-sm text-muted-foreground">Техника не найдена</p>
        <Link to="/library" className="mt-3 inline-block text-sm text-primary underline">
          К библиотеке
        </Link>
      </div>
    </AppShell>
  ),
});

const STATUS_ICON = { not_started: Circle, in_progress: CircleDot, done: Check } as const;
const STATUS_COLOR: Record<ProgressStatus, string> = {
  not_started: "var(--status-idle)",
  in_progress: "var(--status-progress)",
  done: "var(--status-done-ink)",
};
const STATUS_LABEL: Record<ProgressStatus, string> = {
  not_started: "Не начато",
  in_progress: "В процессе",
  done: "Изучено",
};

// Бейдж легальности: нейтральный если легально для пояса, янтарный «с <пояса>» если
// ограничено по поясу, и скрыт если не применимо/запрещено (как раньше при ✗).
function LegalBadge({ value, base, belt }: { value: LegalValue; base: string; belt: Belt }) {
  const st = legalStatus(value, belt);
  if (st.kind === "never") return null;
  return <Badge tone={st.kind === "from" ? "warn" : "default"}>{legalLabel(base, st)}</Badge>;
}

function TechniquePage() {
  const { id } = Route.useParams();
  const tech = TECH_BY_ID[Number(id)];
  if (!tech) throw notFound();
  return (
    <AppShell>
      <TechniqueDetail key={tech.id} tech={tech} />
    </AppShell>
  );
}

function TechniqueDetail({ tech }: { tech: Technique }) {
  const { progress, cycleStatus, hydrated: progressHydrated } = useProgress();
  const { profile, hydrated: profileHydrated } = useProfile();
  const { entries, practiceCount, hydrated: diaryHydrated } = useDiary();
  const personalReady = progressHydrated && profileHydrated && diaryHydrated;
  const router = useRouter();
  const [shared, setShared] = useState(false);
  const status = progress[tech.id] ?? "not_started";
  const Icon = STATUS_ICON[status];
  // тексты разбора — из отдельного чанка (null, пока грузится); риск и «когда стучать» — сразу из базы
  const content = useTechniqueContent(tech.id, "ru");
  const safety = tech.content.ru;
  const injury = safety?.injuryRisk ?? "";
  // Уровень риска по вхождению (в данных бывает уточнение в скобках: «Средний (колено)»)
  const riskHigh = /КРИТИЧНО|Высок/i.test(injury);
  const riskCritical = /КРИТИЧНО/i.test(injury);
  const riskMed = !riskHigh && /Средн/i.test(injury);

  const videoId = tech.videoId;

  // Открыл карточку = разобрал показанное (уводит технику из блока «Разбери показанное»)
  const { markReviewed, hydrated: reviewedHydrated } = useReviewed();
  useEffect(() => {
    if (reviewedHydrated) markReviewed(tech.id);
  }, [reviewedHydrated, tech.id, markReviewed]);

  // Избранное: подписанная кнопка «В избранное / В избранном» в панели действий карточки
  const { favorites, toggleFavorite } = useFavorites();
  const isFav = !!favorites[tech.id];

  // Персональные сигналы карточки-тренера (за гейтом гидратации)
  const byId = useMemo(() => new Map(TECHNIQUES.map((t) => [t.id, t])), []);
  const styleSet = useMemo(
    () => effectiveStyleSet(profile, progress, practiceCount()),
    [profile, progress, practiceCount],
  );
  const reason = useMemo(
    () =>
      personalReady
        ? cardReason({
            tech,
            entries,
            styleSet,
            goal: profile.goal,
            gi: profile.gi,
            noGi: profile.noGi,
            byId,
          })
        : null,
    [personalReady, tech, entries, styleSet, profile, byId],
  );
  const step = useMemo(
    () =>
      personalReady
        ? nextStep({
            tech,
            byId,
            progress,
            styleSet,
            goal: profile.goal,
            gi: profile.gi,
            noGi: profile.noGi,
          })
        : null,
    [personalReady, tech, byId, progress, styleSet, profile],
  );
  const prereqKnown = knownCount(tech.prerequisites, progress);
  const setupKnown = knownCount(tech.setup_from, progress);

  // Телеметрия показа тренера (раз в сутки на вид причины) и просмотра карточки техники
  useEffect(() => {
    const fromDl = consumeDeepLinkTech(tech.id);
    track("technique_view", `${fromDl ? "dl" : "view"}:${tech.id}`, { dailyDedup: true });
  }, [tech.id]);

  useEffect(() => {
    if (personalReady && (reason || step))
      track("coach_shown", reason?.kind ?? "next", { dailyDedup: true });
  }, [personalReady, reason, step]);

  const resolve = (ids: number[]) =>
    ids.map((i) => TECH_BY_ID[i]).filter((x): x is Technique => Boolean(x));

  // Атакующие группы, для которых обратные escape/retention являются контрами соперника,
  // а не «продолжением» атаки.
  const isAttackGroup =
    tech.group === "submission" ||
    tech.group === "guard_pass" ||
    tech.group === "sweep" ||
    tech.group === "takedown";

  // Техники-ответы (контры): явные tech.counters + обратные escape/retention из графа
  const counterTechs = useMemo(() => {
    const out: Technique[] = [];
    const seenIds = new Set<number>();
    for (const id of tech.counters ?? []) {
      const t = TECH_BY_ID[id];
      if (t && t.id !== tech.id && !seenIds.has(t.id)) {
        seenIds.add(t.id);
        out.push(t);
      }
    }
    if (isAttackGroup) {
      for (const t of TECHNIQUES) {
        if (
          t.id !== tech.id &&
          !seenIds.has(t.id) &&
          (t.group === "escape" || t.group === "retention") &&
          (t.setup_from.includes(tech.id) || t.common_setups.includes(tech.id))
        ) {
          seenIds.add(t.id);
          out.push(t);
        }
      }
    }
    return out;
  }, [tech, isAttackGroup]);

  const counterIdSet = useMemo(() => new Set(counterTechs.map((t) => t.id)), [counterTechs]);

  // Обратные связи: исключаем техники чужой роли и контры соперника (они в блоке «Защита и контры»)
  const isBottom = /\bbottom\b/i.test(tech.nameEn);
  const isTop = /\btop\b/i.test(tech.nameEn);
  const otherRole = (t: Technique) =>
    (isBottom && t.group === "guard_pass") ||
    (isTop && (t.group === "escape" || t.group === "sweep" || t.group === "retention")) ||
    (isAttackGroup && (t.group === "escape" || t.group === "retention"));
  const alsoFrom = TECHNIQUES.filter(
    (t) =>
      t.id !== tech.id &&
      !tech.chain_to.includes(t.id) &&
      !counterIdSet.has(t.id) &&
      (t.setup_from.includes(tech.id) || t.common_setups.includes(tech.id)) &&
      !otherRole(t),
  );
  const unlocks = TECHNIQUES.filter((t) => t.id !== tech.id && t.prerequisites.includes(tech.id));
  const inSituations = isSituationPosition(tech.id);
  const pairedSituation = inSituations ? getPairedSituation(tech.id) : null;

  const share = async () => {
    const text = `${tech.nameRu} (${tech.nameEn}) - BJJ Companion`;
    const res = await shareText(text, buildTechniqueLink(tech.id));
    if (res === "copied") {
      setShared(true);
      setTimeout(() => setShared(false), 2000);
    }
  };

  const scrollToSection = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <GlossaryProvider className="space-y-5">
      <div className="hidden sm:block">
        <Breadcrumbs tech={tech} />
      </div>

      <div className="flex items-center justify-between">
        <BackButton
          onClick={() => {
            if (window.history.length > 1) router.history.back();
            else void router.navigate({ to: "/map" });
          }}
        />
        <button
          type="button"
          onClick={share}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Share2 className="h-3.5 w-3.5" />
          {shared ? "Ссылка скопирована!" : "Поделиться"}
        </button>
      </div>

      {/* Шапка */}
      <header
        className="rounded-2xl border border-border bg-card p-4 shadow-sm"
        style={{ borderLeft: `4px solid var(--belt-${tech.belt})` }}
      >
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">{tech.nameRu}</h1>
          <p className="text-xs text-muted-foreground">{tech.nameEn}</p>
        </div>
        {/* Спокойная мета-строка вместо «стены» из 10+ бейджей */}
        <p className="mt-2.5 text-xs text-muted-foreground">
          {GROUP_LABEL[tech.group]} · {BELT_LABEL[tech.belt]} пояс ·{" "}
          {tech.gi && tech.noGi ? "Ги / Но-ги" : tech.gi ? "Только ги" : "Только но-ги"} ·{" "}
          Сложность {tech.difficulty}/5
          {tech.successRate && tech.successRate !== "N/A" ? ` · ~${tech.successRate}` : ""}
        </p>
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
          <LegalBadge value={tech.legal_ibjjf_gi} base="IBJJF Gi" belt={profile.belt} />
          <LegalBadge value={tech.legal_ibjjf_nogi} base="IBJJF No-Gi" belt={profile.belt} />
          <LegalBadge value={tech.legal_adcc} base="ADCC" belt={profile.belt} />
        </div>
        {tech.styles?.length > 0 && (
          <div className="mt-3">
            <StyleBadges styles={tech.styles} />
          </div>
        )}
        {content && (
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            <GlossaryText text={content.concept} excludeTechId={tech.id} />
          </p>
        )}
        {personalReady && reason && (
          <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-primary-soft px-3 py-2 text-xs font-medium text-primary">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            {reason.text}
          </p>
        )}
        {/* Подписанные действия: статус, закладка и прямой выход в дневник */}
        <div className="mt-4 space-y-2 border-t border-border/70 pt-3.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                haptic("medium");
                const next =
                  status === "not_started"
                    ? "in_progress"
                    : status === "in_progress"
                      ? "done"
                      : "not_started";
                cycleStatus(tech.id);
                track("status_toggle", next);
              }}
              aria-label={`Статус: ${STATUS_LABEL[status]}`}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={
                status === "done"
                  ? {
                      borderColor: "var(--status-done)",
                      background: "var(--success-soft)",
                      color: "var(--status-done-ink)",
                    }
                  : status === "in_progress"
                    ? {
                        borderColor: "var(--color-primary)",
                        background: "var(--color-primary-soft)",
                        color: "var(--color-primary)",
                      }
                    : {
                        borderColor: "var(--color-border)",
                        background: "var(--color-background)",
                        color: "var(--color-muted-foreground)",
                      }
              }
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={2.3} />
              <span className="truncate">{STATUS_LABEL[status]}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                haptic();
                toggleFavorite(tech.id);
                track("favorite_toggle", String(tech.id));
              }}
              aria-label={isFav ? "Убрать из избранного" : "Добавить в избранное"}
              aria-pressed={isFav}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={
                isFav
                  ? {
                      borderColor: "var(--brand-gold-ink)",
                      background: "var(--color-accent)",
                      color: "var(--brand-gold-ink)",
                    }
                  : {
                      borderColor: "var(--color-border)",
                      background: "var(--color-background)",
                      color: "var(--color-muted-foreground)",
                    }
              }
            >
              <Crown className="h-4 w-4 shrink-0" fill={isFav ? "var(--brand-gold)" : "none"} />
              <span className="truncate">{isFav ? "В избранном" : "В избранное"}</span>
            </button>
          </div>
          <Link
            to="/diary"
            search={{ add: true, techs: String(tech.id) }}
            className={buttonClass("primary", "md", "w-full")}
          >
            <NotebookPen className="h-4 w-4 shrink-0" />
            Записать в дневник
          </Link>
        </div>
      </header>

      {personalReady && step && (
        <Link
          to="/technique/$id"
          params={{ id: String(step.id) }}
          onClick={() => track("reco_click", "next_step")}
          className="flex items-center justify-between gap-2 rounded-xl border border-primary/35 bg-primary-soft px-4 py-2.5 text-sm"
        >
          <span className="text-muted-foreground">
            Дальше: <span className="font-medium text-foreground">{step.nameRu}</span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-primary" />
        </Link>
      )}

      {/* Компактная не-sticky строка быстрых якорей по секциям карточки (без засорения history/#hash) */}
      <nav aria-label="Разделы карточки" className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => scrollToSection("sec-video")}
          className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted active:scale-[0.97]"
        >
          Видео
        </button>
        {content?.mechanics && (
          <button
            type="button"
            onClick={() => scrollToSection("sec-mechanics")}
            className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted active:scale-[0.97]"
          >
            Механика
          </button>
        )}
        {content?.mistakes && (
          <button
            type="button"
            onClick={() => scrollToSection("sec-mistakes")}
            className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted active:scale-[0.97]"
          >
            Ошибки
          </button>
        )}
        {content?.drills && (
          <button
            type="button"
            onClick={() => scrollToSection("sec-drills")}
            className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted active:scale-[0.97]"
          >
            Дриллы
          </button>
        )}
        {(content?.counters || counterTechs.length > 0) && (
          <button
            type="button"
            onClick={() => scrollToSection("sec-counters")}
            className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted active:scale-[0.97]"
          >
            Контры
          </button>
        )}
        <button
          type="button"
          onClick={() => scrollToSection("sec-links")}
          className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted active:scale-[0.97]"
        >
          Связи
        </button>
      </nav>

      {/* Под описанием: видео-разбор (если снято) или видео из канала тренера. */}
      <div
        id="sec-video"
        className="scroll-mt-[calc(5.5rem+env(safe-area-inset-top,0px)+var(--tg-content-safe-area-inset-top,0px))] space-y-4"
      >
        {videoId && <VideoBlock videoId={videoId} title={tech.nameRu} />}
        {/* Видео с тренировок из канала тренера; заглушка «снимаем разборы» — только если нет ничего */}
        <ChannelVideos
          techniqueId={tech.id}
          fallback={!videoId && <VideoInterestPrompt techniqueId={tech.id} />}
        />
      </div>

      {/* Личные заметки — сразу после описания/видео: свои детали ценнее справочных */}
      <NotesSection techniqueId={tech.id} />

      {/* «Когда применять» — сразу под описанием */}
      {content?.when && (
        <NeutralSection
          icon={<Clock3 className="h-4 w-4" />}
          title="Когда применять"
          html={content.when}
          techId={tech.id}
        />
      )}

      {safety && (safety.injuryRisk || (safety.tapWarning && safety.tapWarning !== "Нет")) && (
        <div
          className={`flex gap-3 rounded-2xl border p-4 ${
            riskHigh
              ? "border-destructive/40 bg-destructive-soft text-destructive"
              : riskMed
                ? "border-warning/40 bg-warning-soft text-warning-ink"
                : "border-border bg-muted text-muted-foreground"
          }`}
        >
          {riskHigh ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          )}
          <div className="text-xs leading-relaxed flex-1">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="font-semibold text-sm">
                {riskCritical
                  ? "Опасная техника"
                  : riskHigh
                    ? "Высокий риск травмы"
                    : riskMed
                      ? "Будьте осторожны"
                      : "Информация о технике"}
              </span>
            </div>
            {safety.injuryRisk && (
              <p className="mb-1">
                <b>Риск травмы:</b> <GlossaryText text={safety.injuryRisk} excludeTechId={tech.id} />
              </p>
            )}
            {safety.tapWarning && safety.tapWarning !== "Нет" && (
              <p>
                <b>Когда стучать:</b> <GlossaryText text={safety.tapWarning} excludeTechId={tech.id} />
              </p>
            )}
          </div>
        </div>
      )}


      {!content && <div className="h-48 animate-pulse rounded-2xl bg-muted" aria-hidden />}
      {content && (
        <>
          <div id="sec-mechanics" className="scroll-mt-[calc(5.5rem+env(safe-area-inset-top,0px)+var(--tg-content-safe-area-inset-top,0px))]">
            <MechanismSection html={content.mechanics} techId={tech.id} />
          </div>
          <InsightSection html={content.keyPoints} techId={tech.id} />
          <div id="sec-mistakes" className="scroll-mt-[calc(5.5rem+env(safe-area-inset-top,0px)+var(--tg-content-safe-area-inset-top,0px))]">
            <WarningSection html={content.mistakes} techId={tech.id} />
          </div>
          <div id="sec-drills" className="scroll-mt-[calc(5.5rem+env(safe-area-inset-top,0px)+var(--tg-content-safe-area-inset-top,0px))]">
            <PracticeSection html={content.drills} techId={tech.id} />
          </div>
        </>
      )}

      {/* Защита и контры: если эту технику делают против тебя */}
      <div id="sec-counters" className="scroll-mt-[calc(5.5rem+env(safe-area-inset-top,0px)+var(--tg-content-safe-area-inset-top,0px))]">
        <CounterSection
          html={content?.counters}
          counterTechs={counterTechs}
          techId={tech.id}
          showSituationsLink={isAttackGroup && (Boolean(content?.counters) || counterTechs.length > 0)}
        />
      </div>

      {/* Для позиций — быстрый переход в «Что если» */}
      {inSituations && (
        <div className="flex flex-wrap gap-2">
          <Link
            to="/situations"
            search={{ s: tech.id }}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium text-primary transition hover:bg-muted"
          >
            Что делать из этой позиции
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          {pairedSituation && (
            <Link
              to="/situations"
              search={{ s: pairedSituation.id }}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              Сторона соперника: {pairedSituation.verb === "Под" ? "снизу" : pairedSituation.verb.toLowerCase()}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      )}

      {/* 3 понятных списка связей вместо 6 пересекающихся */}
      <div id="sec-links" className="scroll-mt-[calc(5.5rem+env(safe-area-inset-top,0px)+var(--tg-content-safe-area-inset-top,0px))] space-y-4">
      <RelatedList
        title="Сначала изучи"
        items={resolve(tech.prerequisites)}
        empty="Нет требований - можно изучать сразу."
        defaultOpen
        badge={
          personalReady && prereqKnown.total > 0
            ? `${prereqKnown.done}/${prereqKnown.total}`
            : undefined
        }
      />
      <RelatedList
        title="Откуда зайти"
        items={resolve([...new Set([...tech.setup_from, ...tech.common_setups])])}
        badge={
          personalReady && setupKnown.total > 0
            ? `${setupKnown.done}/${setupKnown.total}`
            : undefined
        }
      />
      <RelatedList
        title="Куда продолжить"
        items={[
          ...resolve(tech.chain_to),
          ...alsoFrom.filter((t) => !tech.chain_to.includes(t.id)),
          ...unlocks.filter(
            (t) => !tech.chain_to.includes(t.id) && !alsoFrom.some((a) => a.id === t.id),
          ),
        ]}
        highlightId={step?.id}
      />
      </div>
    </GlossaryProvider>
  );
}
