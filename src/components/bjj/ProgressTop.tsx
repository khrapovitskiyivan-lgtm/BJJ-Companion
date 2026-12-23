import { Link } from "@tanstack/react-router";
import { TrendingUp, BookOpen, CircleDot, Crown, Flame, CheckCircle2, NotebookPen, ChevronRight, ChevronDown } from "lucide-react";
import { buttonClass } from "@/components/bjj/ui";
import { initials } from "@/components/bjj/AppShell";
import { BELT_LABEL } from "@/lib/bjj/constants";
import type { StyleProfile } from "@/lib/bjj/types";
import type { TodayCardModel } from "@/lib/bjj/todayCard";

// Компактный верх «Моей игры»: профиль строкой-шапкой во всю ширину (перспективно
// вместит клуб), ниже две колонки — слева статы в рамках, справа «Сегодня».
// Чистый компонент — данные и колбэки приходят из progress.tsx
// (сама страница держит стейт шторок и раскрытого списка).

export type StatListKind = "done" | "in_progress" | "favorites";

interface Props {
  profile: StyleProfile;
  stats: { pct: number; done: number; inProgress: number; total: number };
  favCount: number;
  level?: { level: number; xpIntoLevel: number; xpForLevel: number; xpToNext: number } | null;
  today: TodayCardModel | null; // null до гидратации (new Date() только на клиенте)
  openList: StatListKind | null;
  beltFocus?: { label: string; done: number; total: number } | null;
  hideLogCta?: boolean;
  onToggleList: (k: StatListKind) => void;
  onOpenProgress: () => void;
  onOpenProfile: () => void;
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

function StatRow({
  icon,
  label,
  value,
  valueColor,
  active,
  kind,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  valueColor?: string;
  active?: boolean;
  kind: "sheet" | "toggle"; // sheet — открывает шторку (шеврон вправо), toggle — раскрывает список ниже
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-11 w-full flex-1 items-center gap-1.5 rounded-xl border px-2 py-2 text-left transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? "border-primary bg-muted" : "border-border bg-card"}`}
    >
      {icon}
      <span className="whitespace-nowrap text-xs text-muted-foreground">{label}</span>
      <span className="ml-auto flex shrink-0 items-center gap-0.5">
        <span className="text-xs font-semibold tabular-nums" style={valueColor ? { color: valueColor } : undefined}>
          {value}
        </span>
        {kind === "sheet" ? (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${active ? "rotate-180" : ""}`}
          />
        )}
      </span>
    </button>
  );
}

export function ProgressTop({
  profile,
  stats,
  favCount,
  level,
  today,
  openList,
  beltFocus,
  hideLogCta = false,
  onToggleList,
  onOpenProgress,
  onOpenProfile,
}: Props) {
  // Сегменты недели: изученная часть статусом, сверхплановые золотом
  const segments: string[] = [];
  if (today?.week) {
    const total = Math.max(today.week.quota, today.week.done);
    for (let i = 0; i < total; i++) {
      segments.push(
        i >= today.week.quota
          ? "var(--brand-gold)"
          : i < today.week.done
            ? "var(--status-progress)"
            : "var(--color-muted)",
      );
    }
  }

  return (
    <div className="space-y-3">
      {/* Профиль — строка во всю ширину (перспективно вместит клуб) */}
      <button
        type="button"
        onClick={onOpenProfile}
        className="flex w-full items-center gap-2.5 rounded-2xl border border-border bg-card p-3 text-left transition hover:bg-muted"
        aria-label="Мой профиль игрока"
      >
        <span className="relative block h-10 w-10 shrink-0">
          {profile.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt=""
              className="block h-10 w-10 rounded-full object-cover"
              style={{ boxShadow: `0 0 0 2px var(--belt-${profile.belt})` }}
            />
          ) : profile.name ? (
            <span
              className="grid h-10 w-10 place-items-center rounded-full text-sm font-bold ring-2 ring-border"
              style={{
                background: `var(--belt-${profile.belt})`,
                color: `var(--belt-${profile.belt}-ink)`,
              }}
            >
              {initials(profile.name)}
            </span>
          ) : (
            <span
              className="block h-10 w-10 rounded-full ring-2 ring-border"
              style={{ background: `var(--belt-${profile.belt})` }}
            />
          )}
          {level && (
            <span
              className="absolute -bottom-1.5 -right-1.5 grid place-items-center rounded-md px-1 py-0.5 text-[11px] font-bold leading-none tracking-tight text-primary-foreground tabular-nums"
              style={{ background: "var(--color-primary)", boxShadow: "0 0 0 2px var(--color-card)" }}
            >
              LVL {level.level}
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{profile.name || "Боец"}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {BELT_LABEL[profile.belt]} пояс
          </span>
          {level && (
            <span className="mt-1 flex items-center gap-1.5">
              <span
                className="block h-1 flex-1 overflow-hidden rounded-full"
                style={{ background: "var(--color-muted)" }}
              >
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${Math.round((level.xpIntoLevel / level.xpForLevel) * 100)}%`,
                    background: "var(--color-primary)",
                  }}
                />
              </span>
              <span className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
                ещё {level.xpToNext} XP
              </span>
            </span>
          )}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>

      {/* Две колонки: статы (чуть шире для «В процессе» и «Избранное» на 375px) | Сегодня */}
      <div className="grid grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] gap-2.5">
        {/* Левая: статы в рамках, растянуты по высоте */}
        <div className="flex flex-col gap-1.5">
          <StatRow
            icon={<TrendingUp className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--color-primary)" }} />}
            label={beltFocus ? beltFocus.label : "Прогресс"}
            value={beltFocus ? `${beltFocus.done}/${beltFocus.total}` : `${stats.pct}%`}
            valueColor="var(--color-primary)"
            kind="sheet"
            onClick={onOpenProgress}
          />
          <StatRow
            icon={<BookOpen className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--status-done-ink)" }} />}
            label="Изучено"
            value={`${stats.done}`}
            active={openList === "done"}
            kind="toggle"
            onClick={() => onToggleList("done")}
          />
          <StatRow
            icon={<CircleDot className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--status-progress)" }} />}
            label="В процессе"
            value={`${stats.inProgress}`}
            active={openList === "in_progress"}
            kind="toggle"
            onClick={() => onToggleList("in_progress")}
          />
          <StatRow
            icon={<Crown className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--brand-gold-ink)" }} />}
            label="Избранное"
            value={`${favCount}`}
            valueColor="var(--brand-gold-ink)"
            active={openList === "favorites"}
            kind="toggle"
            onClick={() => onToggleList("favorites")}
          />
        </div>

        {/* Правая колонка: Сегодня */}
      <section className="flex flex-col rounded-2xl border border-border bg-card p-3">
        <div className="flex items-baseline justify-between gap-1">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Сегодня</p>
          {today?.loggedToday && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: "var(--status-done-ink)" }}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              записано
            </span>
          )}
        </div>

        {!today ? (
          <p className="mt-2 text-sm text-muted-foreground">…</p>
        ) : today.paused ? (
          <>
            <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold">
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden className="text-primary">
                <rect x="6" y="4" width="4" height="16" rx="1.3" fill="currentColor" />
                <rect x="14" y="4" width="4" height="16" rx="1.3" fill="currentColor" />
              </svg>
              На паузе
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {today.paused.until
                ? `План и серия заморожены до ${today.paused.until}. Отдыхай.`
                : "План и серия заморожены. Отдыхай, вернёшься — встретим."}
            </p>
          </>
        ) : today.week ? (
          <>
            <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums leading-none">
              {today.week.done}
              <span className="text-base font-medium text-muted-foreground"> из {today.week.quota}</span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">на этой неделе</p>
            <div className="mt-2 flex gap-1" aria-hidden="true">
              {segments.map((bg, i) => (
                <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: bg }} />
              ))}
            </div>
            {today.week.done >= today.week.quota ? (
              <p className="mt-1.5 text-[11px] font-medium" style={{ color: today.week.over > 0 ? "var(--brand-gold-ink)" : "var(--status-done-ink)" }}>
                {today.week.over > 0 ? `План закрыт, +${today.week.over}` : "План недели закрыт"}
              </p>
            ) : today.week.daysLeft > 0 ? (
              <p className="mt-1.5 text-xs text-muted-foreground">
                До плана {today.week.quota - today.week.done}, {today.week.daysLeft === 1 ? "остался" : "осталось"} {today.week.daysLeft} {plural(today.week.daysLeft, "день", "дня", "дней")}
              </p>
            ) : null}
            {today.weeksStreak >= 2 && (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: "var(--brand-gold-ink)" }}>
                <Flame className="h-3.5 w-3.5" />
                {today.weeksStreak} {plural(today.weeksStreak, "неделя", "недели", "недель")}
              </p>
            )}
          </>
        ) : today.daysStreakNoPlan > 0 ? (
          <p className="mt-1.5 text-sm font-semibold">
            {today.daysStreakNoPlan} {plural(today.daysStreakNoPlan, "день", "дня", "дней")} подряд
          </p>
        ) : (
          <p className="mt-1.5 text-sm text-muted-foreground">Отмечай тренировки</p>
        )}

        {today && !today.loggedToday && !today.paused && !hideLogCta && (
          <Link to="/diary" search={{ add: true }} className={buttonClass("soft", "sm", "mt-auto w-full min-h-10")}>
            <NotebookPen className="h-3.5 w-3.5" />
            Записать
          </Link>
        )}
        </section>
      </div>
    </div>
  );
}
