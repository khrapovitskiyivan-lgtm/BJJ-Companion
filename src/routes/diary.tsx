import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/bjj/AppShell";
import { ActivityHeatmap } from "@/components/bjj/ActivityHeatmap";
import { CharacterSheet } from "@/components/bjj/CharacterSheet";
import { EntryRewardSheet } from "@/components/bjj/EntryReward";
import { TechniqueChip } from "@/components/bjj/TechniqueCard";
import { Button, Chip, EmptyState, PageHeader } from "@/components/bjj/ui";
import { computeEntryReward, type EntryReward } from "@/lib/bjj/reward";
import { computeEntryXpReward, type EntryXpReward } from "@/lib/bjj/xp";
import { dayKey } from "@/lib/bjj/plan";
import { topCatchers, defensesFor } from "@/lib/bjj/caught";
import { track } from "@/lib/bjj/telemetry";
import { useDiary, useProfile, useProgress, useReviewed } from "@/lib/bjj/store";
import { matchesTechniqueQuery } from "@/lib/bjj/workout";
import { hapticSelection, hapticSuccess } from "@/lib/telegram";
import { TECHNIQUES, TECH_BY_ID } from "@/lib/bjj/data";
import { BELT_ORDER, GROUP_LABEL } from "@/lib/bjj/constants";
import type { Group, Intensity, StruggleTag, Technique } from "@/lib/bjj/types";
import { STRUGGLE_TAGS, STRUGGLE_LABEL, showStruggle } from "@/lib/bjj/struggle";
import {
  Check,
  Plus,
  Search,
  CalendarDays,
  ChevronDown,
  Trash2,
  NotebookPen,
  HeartPulse,
  Pencil,
  Minus,
  ShieldAlert,
} from "lucide-react";

const MAX_ROUNDS = 20;
const DRAFT_KEY = "bjj.diaryDraft.v1";

interface DiaryDraft {
  date?: string;
  picked: number[];
  note: string;
  caught: number[];
  intensity: Intensity | null;
  wellbeing: number | null;
  rounds: number;
  injury: string;
  struggle: StruggleTag | null;
}

function readDraft(): DiaryDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as DiaryDraft) : null;
  } catch {
    return null;
  }
}

function clearDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

const INTENSITY: { key: Intensity; label: string }[] = [
  { key: "light", label: "Лёгкая" },
  { key: "medium", label: "Средняя" },
  { key: "hard", label: "Жёсткая" },
];
// Смайлы через fromCodePoint: сырой эмодзи в исходнике ломает iOS JavaScriptCore (webview Telegram)
const WELLBEING = [0x1f623, 0x1f615, 0x1f610, 0x1f642, 0x1f604].map((c) => String.fromCodePoint(c));

// Топ-6 частых сабмишенов для быстрого выбора в поле «Чем поймали»
const QUICK_CAUGHT_IDS = [42, 30, 31, 34, 32, 39];

export const Route = createFileRoute("/diary")({
  // ?add=true — форма новой записи; ?techs=1,2 — из WorkoutRunner; ?edit=id — дозаполнить 1-тап запись
  validateSearch: (search: Record<string, unknown>): { add?: boolean; techs?: string; edit?: string } => ({
    add: search.add ? true : undefined,
    techs: typeof search.techs === "string" && search.techs ? search.techs : undefined,
    edit: typeof search.edit === "string" && search.edit ? search.edit : undefined,
  }),
  component: DiaryPage,
});

function DiaryPage() {
  return (
    <AppShell>
      <Diary />
    </AppShell>
  );
}

function Diary() {
  const { entries, addEntry, updateEntry, deleteEntry, hydrated } = useDiary();
  const { setStatus, progress } = useProgress();
  const { profile } = useProfile();
  const { reviewed } = useReviewed();

  const [adding, setAdding] = useState(false);
  const [reward, setReward] = useState<{
    reward: EntryReward;
    techniqueIds: number[];
    xp: EntryXpReward;
    entryId?: string;
  } | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [caught, setCaught] = useState<number[]>([]);
  const [caughtQuery, setCaughtQuery] = useState("");
  const [intensity, setIntensity] = useState<Intensity | null>(null);
  const [wellbeing, setWellbeing] = useState<number | null>(null);
  const [rounds, setRounds] = useState(0);
  const [injury, setInjury] = useState("");
  const [struggle, setStruggle] = useState<StruggleTag | null>(null);
  // Выбор техник из групп: раскрытая группа под рядом чипов
  const [openGroup, setOpenGroup] = useState<Group | null>(null);
  // Вторичные поля (интенсивность/раунды/самочувствие/травма) под «Подробнее»
  const [detailsOpen, setDetailsOpen] = useState(false);
  // Блок «Чем поймали» свёрнут для новичков без прошлых записей
  const [caughtOpen, setCaughtOpen] = useState(false);

  const resetForm = () => {
    clearDraft();
    setPicked([]);
    setNote("");
    setQuery("");
    setCaught([]);
    setCaughtQuery("");
    setIntensity(null);
    setWellbeing(null);
    setRounds(0);
    setInjury("");
    setStruggle(null);
    setOpenGroup(null);
    setDetailsOpen(false);
    setCaughtOpen(false);
    setAdding(false);
    setEditingId(null);
  };

  // Открыть форму для новой записи (подхватывает черновик, если он непустой)
  const startAdd = (source: "btn" | "empty" | "link" = "btn", restoreDraft = true) => {
    track("diary_form_open", source);
    const draft = restoreDraft ? readDraft() : null;
    setEditingId(null);
    setPicked(draft?.picked ?? []);
    setNote(draft?.note ?? "");
    setQuery("");
    setCaught(draft?.caught ?? []);
    setCaughtQuery("");
    setIntensity(draft?.intensity ?? null);
    setWellbeing(draft?.wellbeing ?? null);
    setRounds(draft?.rounds ?? 0);
    setInjury(draft?.injury ?? "");
    setStruggle(draft?.struggle ?? null);
    setOpenGroup(null);
    setDetailsOpen(Boolean(draft?.intensity || draft?.wellbeing || draft?.rounds || draft?.injury));
    setCaughtOpen(entries.length > 0 || Boolean(draft?.caught?.length));
    setDate(draft?.date || dayKey(new Date()));
    setConfirmDelete(null);
    setAdding(true);
  };

  const { add, techs, edit } = Route.useSearch();
  const navigate = Route.useNavigate();
  // Вход с ?add (и опционально ?techs=1,2 из WorkoutRunner) или ?edit=<id>
  useEffect(() => {
    if (add && hydrated) {
      startAdd("link", !techs);
      if (techs) {
        const ids = techs
          .split(",")
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n) && Boolean(TECH_BY_ID[n]))
          .map((n) => TECH_BY_ID[n].id);
        if (ids.length) setPicked([...new Set(ids)]);
      }
      navigate({ search: {}, replace: true });
    }
  }, [add, techs, hydrated]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (edit && hydrated) {
      const target = entries.find((e) => e.id === edit);
      if (target) startEdit(target);
      navigate({ search: {}, replace: true });
    }
  }, [edit, hydrated, entries]); // eslint-disable-line react-hooks/exhaustive-deps

  // Автосохранение черновика новой записи в localStorage (не мешает редактированию)
  useEffect(() => {
    if (!adding || editingId) return;
    const hasContent =
      picked.length > 0 ||
      note.trim().length > 0 ||
      caught.length > 0 ||
      intensity !== null ||
      wellbeing !== null ||
      rounds > 0 ||
      injury.trim().length > 0 ||
      struggle !== null;
    try {
      if (hasContent) {
        window.localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ date, picked, note, caught, intensity, wellbeing, rounds, injury, struggle }),
        );
      } else {
        window.localStorage.removeItem(DRAFT_KEY);
      }
    } catch {
      /* ignore */
    }
  }, [adding, editingId, date, picked, note, caught, intensity, wellbeing, rounds, injury, struggle]);

  // Открыть форму на редактирование существующей записи
  const startEdit = (e: (typeof entries)[number]) => {
    setEditingId(e.id);
    setAdding(true);
    setDate(e.date);
    setPicked(e.techniqueIds);
    setNote(e.note ?? "");
    setQuery("");
    setCaught(e.caughtBy ?? []);
    setCaughtQuery("");
    setIntensity(e.intensity ?? null);
    setWellbeing(e.wellbeing ?? null);
    setRounds(e.rounds ?? 0);
    setInjury(e.injury ?? "");
    setStruggle(e.struggle ?? null);
    setOpenGroup(null);
    // При редактировании с заполненными вторичными полями раскрываем сразу, иначе они «пропали»
    setDetailsOpen(Boolean(e.intensity || e.wellbeing || e.rounds || e.injury));
    setCaughtOpen(entries.length > 0 || (e.caughtBy?.length ?? 0) > 0);
    setConfirmDelete(null);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // дата по умолчанию - сегодня в локальном времени (в effect, чтобы не ловить hydration mismatch)
  useEffect(() => {
    if (!date) setDate(dayKey(new Date()));
  }, [date]);

  const searchResults = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return [];
    return TECHNIQUES.filter(
      (t) => !picked.includes(t.id) && matchesTechniqueQuery(t, q),
    ).slice(0, 6);
  }, [query, picked]);

  // Техники раскрытой группы: не выбранные, в процессе и изученные сверху, дальше по поясам
  const groupList = useMemo(() => {
    if (!openGroup) return [];
    const rank = (t: Technique) => {
      const s = progress[t.id] ?? "not_started";
      return s === "in_progress" ? 0 : s === "done" ? 1 : 2;
    };
    return TECHNIQUES.filter((t) => t.group === openGroup && !picked.includes(t.id)).sort(
      (a, b) =>
        rank(a) - rank(b) ||
        BELT_ORDER.indexOf(a.belt) - BELT_ORDER.indexOf(b.belt) ||
        a.difficulty - b.difficulty,
    );
  }, [openGroup, picked, progress]);

  // «Чем поймали»: ищем только среди сабмишенов
  const caughtResults = useMemo(() => {
    const q = caughtQuery.trim();
    if (q.length < 2) return [];
    return TECHNIQUES.filter(
      (t) =>
        t.group === "submission" &&
        !caught.includes(t.id) &&
        matchesTechniqueQuery(t, q),
    ).slice(0, 6);
  }, [caughtQuery, caught]);

  // Быстрые чипы: недавние из дневника + «в процессе» + «изучено» (в конец, до 6)
  const quickTechs = useMemo(() => {
    const ids: number[] = [];
    const push = (id: number) => {
      if (TECH_BY_ID[id] && !picked.includes(id) && !ids.includes(id)) ids.push(id);
    };
    for (const e of entries.slice(0, 6)) {
      for (const id of e.techniqueIds) push(id);
    }
    for (const [k, st] of Object.entries(progress)) {
      if (st === "in_progress") push(Number(k));
    }
    for (const [k, st] of Object.entries(progress)) {
      if (st === "done") push(Number(k));
    }
    return ids.slice(0, 6).map((id) => TECH_BY_ID[id]);
  }, [entries, progress, picked]);

  // Быстрые чипы частых сабмишенов для «Чем поймали»
  const quickCaught = useMemo(
    () => QUICK_CAUGHT_IDS.filter((id) => TECH_BY_ID[id] && !caught.includes(id)).map((id) => TECH_BY_ID[id]),
    [caught],
  );

  const save = () => {
    if (!date) return;
    // гейт защищает от «осиротевшего» struggle, если сигнал сопротивления убрали
    const struggleOut = showStruggle({ caught, intensity, rounds })
      ? (struggle ?? undefined)
      : undefined;
    const payload = {
      date,
      techniqueIds: picked,
      note: note.trim() || undefined,
      intensity: intensity ?? undefined,
      wellbeing: wellbeing ?? undefined,
      rounds: rounds > 0 ? rounds : undefined,
      injury: injury.trim() || undefined,
      caughtBy: caught.length > 0 ? caught : undefined,
      struggle: struggleOut,
    };
    if (editingId) {
      updateEntry(editingId, payload);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } else {
      // показанное для разбора: без изученных (done не нуждается в разборе)
      const shownIds = picked.filter((id) => (progress[id] ?? "not_started") !== "done");
      const entryId = addEntry(payload);
      // награда считается на данных «до»: entries и progress ещё не обновлены
      setReward({
        reward: computeEntryReward({
          entriesBefore: entries,
          entry: payload,
          progressBefore: progress,
          techniques: TECHNIQUES,
          frequency: profile.frequency,
          pauses: profile.pauses,
          today: new Date(),
        }),
        techniqueIds: shownIds,
        xp: computeEntryXpReward({
          entriesBefore: entries,
          entry: payload,
          progressBefore: progress,
          techniques: TECHNIQUES,
          belt: profile.belt,
          reviewed,
        }),
        entryId,
      });
      track("entry_saved");
      if (caught.length > 0) track("caught_logged");
      if (struggleOut) track("struggle_logged", struggleOut);
    }
    // ежедневный цикл: отмеченные техники минимум «в процессе»
    for (const id of picked) {
      if ((progress[id] ?? "not_started") === "not_started") setStatus(id, "in_progress");
    }
    hapticSuccess();
    resetForm();
  };

  // Быстрая отметка тренировки за сегодня в 1 тап (без техник и деталей)
  const quickSaveToday = () => {
    const today = new Date();
    const payload = { date: dayKey(today), techniqueIds: [] as number[] };
    const rewardData = computeEntryReward({
      entriesBefore: entries,
      entry: payload,
      progressBefore: progress,
      techniques: TECHNIQUES,
      frequency: profile.frequency,
      pauses: profile.pauses,
      today,
    });
    const xpData = computeEntryXpReward({
      entriesBefore: entries,
      entry: payload,
      progressBefore: progress,
      techniques: TECHNIQUES,
      belt: profile.belt,
      reviewed,
    });
    const entryId = addEntry(payload);
    setReward({
      reward: rewardData,
      techniqueIds: [],
      xp: xpData,
      entryId,
    });
    track("entry_saved");
    hapticSuccess();
    resetForm();
  };

  const loggedToday = useMemo(() => {
    const todayIso = dayKey(new Date());
    return entries.some((e) => e.date === todayIso);
  }, [entries]);

  // Топ сабмишенов, на которые ловили за последние 30 дней, с прямым выходом на защиты
  const topCaught = useMemo(() => {
    const sinceMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return topCatchers(entries, 3, { sinceMs }).map((c) => ({
      tech: TECH_BY_ID[c.id],
      count: c.count,
      defense: defensesFor(c.id, TECHNIQUES, 1)[0] ?? null,
    })).filter((x) => Boolean(x.tech));
  }, [entries]);

  return (
    <div className="space-y-4">
      <PageHeader
        kicker="Тренировки"
        title="Дневник"
        className="px-1"
        action={
          !adding && (
            <div className="flex items-center gap-1.5">
              {hydrated && entries.length > 0 && !loggedToday && (
                <Button variant="soft" size="sm" onClick={quickSaveToday}>
                  Был сегодня
                </Button>
              )}
              <Button variant="primary" size="md" onClick={() => startAdd("btn")}>
                <Plus className="h-4 w-4" />
                Записать
              </Button>
            </div>
          )
        }
      />

      {savedToast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl bg-success-soft px-3.5 py-2 text-xs font-medium text-status-done-ink"
        >
          Изменения сохранены
        </div>
      )}

      {/* Календарь месяца: записи дневника + план от частоты из профиля */}
      {hydrated && entries.length > 0 && (
        <ActivityHeatmap
          entries={entries}
          frequency={profile.frequency}
          pauses={profile.pauses}
          onSetFrequency={() => setSheetOpen(true)}
        />
      )}

      {/* На чём тебя ловят (30 дней) -> быстрый переход к защите */}
      {hydrated && topCaught.length > 0 && !adding && (
        <section className="rounded-2xl border border-border bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <ShieldAlert className="h-4 w-4 text-destructive/80" />
            <span>Чаще всего ловили за 30 дней</span>
          </div>
          <ul className="mt-2 space-y-1.5">
            {topCaught.map(({ tech, count, defense }) => (
              <li key={tech.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate">
                  {tech.nameRu} <span className="text-muted-foreground">({count})</span>
                </span>
                {tech.hasCounters ? (
                  <Link
                    to="/situations"
                    search={{ mode: "vs", t: tech.id }}
                    className="shrink-0 font-medium text-info-ink hover:underline"
                  >
                    Защита и контры →
                  </Link>
                ) : defense ? (
                  <Link
                    to="/technique/$id"
                    params={{ id: String(defense.id) }}
                    className="shrink-0 font-medium text-primary hover:underline"
                  >
                    Защита →
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}
      {sheetOpen && <CharacterSheet onClose={() => setSheetOpen(false)} />}
      {reward && (
        <EntryRewardSheet
          reward={reward.reward}
          techniqueIds={reward.techniqueIds}
          xp={reward.xp}
          onAddDetails={
            reward.entryId && reward.techniqueIds.length === 0
              ? () => {
                  const id = reward.entryId!;
                  setReward(null);
                  const target = entries.find((e) => e.id === id);
                  if (target) startEdit(target);
                }
              : undefined
          }
          onClose={() => setReward(null)}
        />
      )}

      {/* Форма новой тренировки */}
      {adding && (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              {editingId ? "Редактировать тренировку" : "Новая тренировка"}
            </p>
            {!editingId && entries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const last = entries[0];
                  setPicked(last.techniqueIds);
                  if (last.rounds) setRounds(last.rounds);
                  if (last.intensity) setIntensity(last.intensity);
                }}
                className="text-xs font-medium text-primary hover:underline"
              >
                Повторить прошлую
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-muted-foreground" />
            <input
              type="date"
              value={date}
              max={dayKey(new Date())}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-xl border border-input bg-background px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          {/* Выбранные техники */}
          {picked.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {picked.map((id) => (
                <TechniqueChip
                  key={id}
                  technique={TECH_BY_ID[id]}
                  onRemove={() => setPicked((p) => p.filter((x) => x !== id))}
                />
              ))}
            </div>
          )}

          {/* Быстрые чипы: недавние / в процессе */}
          {quickTechs.length > 0 && (
            <div className="space-y-1">
              <span className="text-[11px] text-muted-foreground">Недавние и в процессе</span>
              <div className="flex flex-wrap gap-1.5">
                {quickTechs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPicked((p) => [...p, t.id])}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs transition hover:bg-muted"
                  >
                    <Plus className="h-3 w-3 text-muted-foreground" />
                    <span className="max-w-[160px] truncate">{t.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Поиск техник */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Добавить отработанную технику…"
              className="w-full rounded-xl border border-input bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
            {searchResults.length > 0 && (
              <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
                {searchResults.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setPicked((p) => [...p, t.id]);
                      setQuery("");
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-muted"
                    style={{ borderLeft: `3px solid var(--belt-${t.belt})` }}
                  >
                    <span className="min-w-0 flex-1 truncate">{t.nameRu}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {GROUP_LABEL[t.group]}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Выбор из групп: ряд чипов, тап раскрывает список техник группы */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 [-webkit-overflow-scrolling:touch]">
            {(Object.keys(GROUP_LABEL) as Group[]).map((g) => (
              <span key={g} className="shrink-0">
                <Chip
                  active={openGroup === g}
                  onClick={() => setOpenGroup((v) => (v === g ? null : g))}
                >
                  {GROUP_LABEL[g]}
                </Chip>
              </span>
            ))}
          </div>
          {openGroup && (
            <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
              {groupList.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setPicked((p) => [...p, t.id])}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition hover:bg-muted"
                  style={{ borderLeft: `3px solid var(--belt-${t.belt})` }}
                >
                  <span className="min-w-0 flex-1 truncate">{t.nameRu}</span>
                  <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </button>
              ))}
              {groupList.length === 0 && (
                <p className="px-3 py-2 text-xs text-muted-foreground">
                  Все техники группы уже в записи
                </p>
              )}
            </div>
          )}

          {/* Чем поймали: сабмишены соперника - кормят «Что тебя ловит» и генератор.
              У новичков без записей блок свёрнут, чтобы не перегружать первый шаг. */}
          {!caughtOpen && caught.length === 0 ? (
            <button
              type="button"
              onClick={() => setCaughtOpen(true)}
              aria-expanded={false}
              className="flex w-full items-center gap-1.5 rounded-xl px-1 py-1 text-xs font-medium text-muted-foreground transition hover:text-foreground"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              <ShieldAlert className="h-3.5 w-3.5" />
              Чем тебя поймали? (необязательно)
            </button>
          ) : (
            <>
              {caught.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {caught.map((id) => (
                    <TechniqueChip
                      key={id}
                      technique={TECH_BY_ID[id]}
                      onRemove={() => setCaught((p) => p.filter((x) => x !== id))}
                    />
                  ))}
                </div>
              )}
              <div className="relative">
                <ShieldAlert className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  value={caughtQuery}
                  onChange={(e) => setCaughtQuery(e.target.value)}
                  placeholder="Чем тебя поймали? Добавить сабмишен…"
                  className="w-full rounded-xl border border-input bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
                {caughtResults.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
                    {caughtResults.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setCaught((p) => [...p, t.id]);
                          setCaughtQuery("");
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-muted"
                        style={{ borderLeft: `3px solid var(--belt-${t.belt})` }}
                      >
                        <span className="min-w-0 flex-1 truncate">{t.nameRu}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {GROUP_LABEL[t.group]}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {quickCaught.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {quickCaught.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setCaught((p) => [...p, t.id])}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Диагностика: показывается только при сигнале сопротивления (был спарринг) */}
          {showStruggle({ caught, intensity, rounds }) && (
            <div className="space-y-1.5">
              <span className="text-xs text-muted-foreground">Что не получилось?</span>
              <div className="flex flex-wrap gap-1.5">
                {STRUGGLE_TAGS.map((tag) => (
                  <button
                    key={tag}
                    onClick={() => setStruggle((v) => (v === tag ? null : tag))}
                    className="rounded-full border-2 px-3 py-1 text-xs font-medium transition-all"
                    style={{
                      borderColor:
                        struggle === tag ? "var(--color-primary)" : "var(--color-border)",
                      background:
                        struggle === tag
                          ? "color-mix(in oklch, var(--color-primary) 10%, transparent)"
                          : "transparent",
                    }}
                  >
                    {STRUGGLE_LABEL[tag]}
                  </button>
                ))}
              </div>
            </div>
          )}

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Заметка: что получилось, над чем работать…"
            rows={2}
            className="w-full resize-none rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
          />

          {/* Вторичные поля свёрнуты: запись в два тапа, детали по желанию */}
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            aria-expanded={detailsOpen}
            className="flex w-full items-center gap-1.5 rounded-xl px-1 py-1 text-xs font-medium text-muted-foreground transition hover:text-foreground"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${detailsOpen ? "rotate-180" : ""}`}
            />
            Подробнее: интенсивность, раунды, самочувствие
          </button>

          {detailsOpen && (
            <>
              {/* Интенсивность + раунды */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">Интенсивность</span>
                {INTENSITY.map((it) => (
                  <button
                    key={it.key}
                    onClick={() => setIntensity((v) => (v === it.key ? null : it.key))}
                    className="min-h-9 rounded-full border-2 px-3 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    style={{
                      borderColor:
                        intensity === it.key ? "var(--color-primary)" : "var(--color-border)",
                      background:
                        intensity === it.key
                          ? "color-mix(in oklch, var(--color-primary) 10%, transparent)"
                          : "transparent",
                    }}
                  >
                    {it.label}
                  </button>
                ))}
                <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                  Раунды
                  <span className="inline-flex items-center rounded-lg border border-border bg-background">
                    <button
                      type="button"
                      onClick={() => {
                        hapticSelection();
                        setRounds((r) => Math.max(0, r - 1));
                      }}
                      disabled={rounds <= 0}
                      className="grid h-9 w-9 place-items-center rounded-l-lg text-muted-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-40"
                      aria-label="Меньше раундов"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm font-medium tabular-nums text-foreground">
                      {rounds}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        hapticSelection();
                        setRounds((r) => Math.min(MAX_ROUNDS, r + 1));
                      }}
                      disabled={rounds >= MAX_ROUNDS}
                      className="grid h-9 w-9 place-items-center rounded-r-lg text-muted-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-40"
                      aria-label="Больше раундов"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </span>
              </div>

              {/* Самочувствие */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Самочувствие</span>
                <div className="flex gap-1">
                  {WELLBEING.map((face, i) => (
                    <button
                      key={i}
                      onClick={() => setWellbeing((v) => (v === i + 1 ? null : i + 1))}
                      className="grid h-10 w-10 place-items-center rounded-full border-2 text-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      style={{
                        borderColor:
                          wellbeing === i + 1 ? "var(--color-primary)" : "var(--color-border)",
                        background:
                          wellbeing === i + 1
                            ? "color-mix(in oklch, var(--color-primary) 12%, transparent)"
                            : "transparent",
                        filter:
                          wellbeing && wellbeing !== i + 1 ? "grayscale(1) opacity(0.5)" : "none",
                      }}
                      aria-label={`Самочувствие ${i + 1}`}
                    >
                      {face}
                    </button>
                  ))}
                </div>
              </div>

              {/* Травма / дискомфорт */}
              <div className="relative">
                <HeartPulse className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={injury}
                  onChange={(e) => setInjury(e.target.value)}
                  placeholder="Травма / дискомфорт: зона (необязательно)"
                  className="w-full rounded-xl border border-input bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </>
          )}

          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={resetForm}
              className="flex-1 text-muted-foreground"
            >
              Отмена
            </Button>
            <Button
              variant="primary"
              onClick={save}
              disabled={!date}
              className="flex-1"
            >
              {editingId
                ? "Сохранить изменения"
                : picked.length === 0
                  ? "Отметить тренировку"
                  : "Сохранить"}
            </Button>
          </div>
        </section>
      )}

      {/* Список записей */}
      {hydrated && entries.length === 0 && !adding && (
        <EmptyState
          icon={<NotebookPen className="h-8 w-8" />}
          title="Пока нет записей"
          hint="Отмечай каждую тренировку: приложение подскажет, что повторить и куда двигаться."
          action={
            <>
              <Button variant="primary" size="md" onClick={() => startAdd("empty")}>
                <Plus className="h-4 w-4" />
                Записать тренировку
              </Button>
              <Button variant="soft" size="md" onClick={quickSaveToday}>
                <Check className="h-4 w-4" />
                Был сегодня (в 1 тап)
              </Button>
            </>
          }
        />
      )}

      <ul className="space-y-2">
        {entries.map((e) => (
          <li key={e.id} className="rounded-2xl border border-border bg-card p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-sm font-semibold">{formatDate(e.date)}</span>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums text-muted-foreground">
                  {e.intensity && <span>{INTENSITY.find((i) => i.key === e.intensity)?.label}</span>}
                  {e.rounds ? <span>· {e.rounds} р.</span> : null}
                  {e.wellbeing ? (
                    <span className="text-sm leading-none">{WELLBEING[e.wellbeing - 1]}</span>
                  ) : null}
                  <span>· {e.techniqueIds.length > 0 ? `${e.techniqueIds.length} техн.` : e.rounds ? "Спарринг" : "Тренировка"}</span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                {confirmDelete === e.id ? (
                  <span className="flex items-center gap-1.5">
                    <span className="text-destructive">Удалить?</span>
                    <button
                      onClick={() => {
                        deleteEntry(e.id);
                        setConfirmDelete(null);
                      }}
                      className="min-h-10 rounded-xl border border-destructive/35 px-3 py-1 font-medium text-destructive hover:bg-destructive-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Да
                    </button>
                    <button
                      onClick={() => setConfirmDelete(null)}
                      className="min-h-10 rounded-xl border border-border px-3 py-1 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Нет
                    </button>
                  </span>
                ) : (
                  <>
                    <button
                      onClick={() => startEdit(e)}
                      aria-label="Редактировать"
                      className="grid h-10 w-10 place-items-center rounded-xl transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setConfirmDelete(e.id)}
                      aria-label="Удалить"
                      className="grid h-10 w-10 place-items-center rounded-xl transition hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {e.techniqueIds.map((id) => {
                const t = TECH_BY_ID[id];
                if (!t) return null;
                return <TechniqueChip key={id} technique={t} />;
              })}
            </div>
            {e.struggle && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                Не получилось: <span className="font-medium text-foreground">{STRUGGLE_LABEL[e.struggle]}</span>
              </p>
            )}
            {e.caughtBy && e.caughtBy.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <ShieldAlert className="h-3.5 w-3.5 text-destructive/70" />
                  Поймали тебя:
                </span>
                {e.caughtBy.map((id) => {
                  const t = TECH_BY_ID[id];
                  if (!t) return null;
                  return t.hasCounters ? (
                    <Link
                      key={id}
                      to="/situations"
                      search={{ mode: "vs", t: t.id }}
                      className="inline-flex min-h-8 items-center gap-1 rounded-full border border-info/35 bg-info-soft px-2.5 py-1 text-xs font-medium text-foreground transition hover:opacity-90"
                    >
                      {t.nameRu}
                    </Link>
                  ) : (
                    <TechniqueChip key={id} technique={t} />
                  );
                })}
              </div>
            )}
            {e.note && <p className="mt-2 text-xs text-muted-foreground">{e.note}</p>}
            {e.injury && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-warning-ink">
                <HeartPulse className="h-3.5 w-3.5" />
                {e.injury}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  const months = [
    "янв",
    "фев",
    "мар",
    "апр",
    "мая",
    "июн",
    "июл",
    "авг",
    "сен",
    "окт",
    "ноя",
    "дек",
  ];
  return `${parseInt(d, 10)} ${months[parseInt(m, 10) - 1] ?? m} ${y}`;
}
