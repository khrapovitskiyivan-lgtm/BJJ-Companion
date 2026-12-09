import { Link } from "@tanstack/react-router";
import {
  ListOrdered,
  KeyRound,
  AlertTriangle,
  Dumbbell,
  Lightbulb,
  Timer,
  Shield,
  ArrowRight,
} from "lucide-react";
import { GlossaryText } from "@/components/bjj/GlossaryText";
import type { Technique } from "@/lib/bjj/types";

// === Парсер HTML-списков ===
export function parseHtmlList(html: string): string[] {
  return html
    .split(/<br\s*\/?>/i)
    .map((s) => s.replace(/^\s*(\d+\)|•)\s*/, "").trim())
    .filter(Boolean);
}

// === МЕХАНИКА — главный акцентный блок ===
export function MechanismSection({ html, techId }: { html: string; techId?: number }) {
  if (!html || !html.trim()) return null;
  const items = parseHtmlList(html);

  return (
    <section className="rounded-2xl border-l-4 border-l-primary border-y border-r border-border bg-card p-4">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <ListOrdered className="h-4 w-4 text-primary" />
        Механика
      </h2>
      {items.length > 1 ? (
        <ol className="space-y-3">
          {items.map((it, i) => (
            <li key={i} className="flex gap-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {i + 1}
              </div>
              <p className="flex-1 pt-0.5 text-sm leading-relaxed">
                <GlossaryText text={it} excludeTechId={techId} />
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm leading-relaxed">
          <GlossaryText text={items[0]} excludeTechId={techId} />
        </p>
      )}
    </section>
  );
}

// === ИНСАЙТ — светлый акцент ===
export function InsightSection({ html, techId }: { html: string; techId?: number }) {
  if (!html || !html.trim()) return null;
  const items = parseHtmlList(html);

  return (
    <section className="rounded-2xl border-l-4 border-l-primary/50 border-y border-r border-border bg-primary/5 p-4">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <KeyRound className="h-4 w-4 text-primary" />
        Ключевые моменты
      </h2>
      {items.length > 1 ? (
        <ul className="space-y-1.5">
          {items.map((it, i) => (
            <li key={i} className="flex gap-2 text-sm leading-relaxed">
              <Lightbulb className="mt-1 h-3 w-3 shrink-0 text-primary" />
              <span>
                <GlossaryText text={it} excludeTechId={techId} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm leading-relaxed">
          <GlossaryText text={items[0]} excludeTechId={techId} />
        </p>
      )}
    </section>
  );
}

// === НЕЙТРАЛЬНАЯ СЕКЦИЯ ===
export function NeutralSection({
  icon,
  title,
  html,
  techId,
}: {
  icon: React.ReactNode;
  title: string;
  html: string;
  techId?: number;
}) {
  if (!html || !html.trim()) return null;
  const items = parseHtmlList(html);

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span className="text-foreground">{icon}</span>
        {title}
      </h2>
      {items.length > 1 ? (
        <ul className="space-y-1.5">
          {items.map((it, i) => (
            <li key={i} className="flex gap-2 text-sm leading-relaxed">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-foreground/40" />
              <span>
                <GlossaryText text={it} excludeTechId={techId} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm leading-relaxed">
          <GlossaryText text={items[0]} excludeTechId={techId} />
        </p>
      )}
    </section>
  );
}

// === ПРЕДУПРЕЖДЕНИЕ — красный акцент ===
export function WarningSection({ html, techId }: { html: string; techId?: number }) {
  if (!html || !html.trim()) return null;
  const items = parseHtmlList(html);

  return (
    <section className="rounded-2xl border-l-4 border-l-destructive border-y border-r border-destructive/20 bg-destructive/5 p-4">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle className="h-4 w-4 text-destructive" />
        Типичные ошибки
      </h2>
      {items.length > 1 ? (
        <ul className="space-y-1.5">
          {items.map((it, i) => (
            <li key={i} className="flex gap-2 text-sm leading-relaxed">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-destructive" />
              <span>
                <GlossaryText text={it} excludeTechId={techId} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm leading-relaxed">
          <GlossaryText text={items[0]} excludeTechId={techId} />
        </p>
      )}
    </section>
  );
}

// === ПРАКТИКА — зелёный акцент ===
export function PracticeSection({ html, techId }: { html: string; techId?: number }) {
  if (!html || !html.trim()) return null;
  const items = parseHtmlList(html);

  return (
    <section className="rounded-2xl border-l-4 border-l-success border-y border-r border-success/20 bg-success/5 p-4">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <Dumbbell className="h-4 w-4 text-success" />
        Дриллы
      </h2>
      {items.length > 1 ? (
        <ul className="space-y-1.5">
          {items.map((it, i) => (
            <li key={i} className="flex gap-2 text-sm leading-relaxed">
              <Timer className="mt-0.5 h-3 w-3 shrink-0 text-success" />
              <span>
                <GlossaryText text={it} excludeTechId={techId} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm leading-relaxed">
          <GlossaryText text={items[0]} excludeTechId={techId} />
        </p>
      )}
    </section>
  );
}

// === ЗАЩИТА И КОНТРЫ — голубой акцент (если эту технику делают против тебя) ===
export function CounterSection({
  html,
  counterTechs,
  techId,
  showSituationsLink,
}: {
  html?: string;
  counterTechs: Technique[];
  techId: number;
  showSituationsLink?: boolean;
}) {
  const items = html && html.trim() ? parseHtmlList(html) : [];
  if (!items.length && !counterTechs.length) return null;

  return (
    <section className="rounded-2xl border-l-4 border-l-sky-500 border-y border-r border-sky-500/20 bg-sky-500/5 p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Shield className="h-4 w-4 text-sky-600 dark:text-sky-400" />
        Защита и контры
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">Если эту технику делают против тебя</p>

      {items.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {items.map((it, i) => (
            <li key={i} className="flex gap-2 text-sm leading-relaxed">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-600 dark:bg-sky-400" />
              <span>
                <GlossaryText text={it} excludeTechId={techId} />
              </span>
            </li>
          ))}
        </ul>
      )}

      {counterTechs.length > 0 && (
        <div className="mt-3 border-t border-sky-500/15 pt-3">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Техники-ответы
          </p>
          <div className="flex flex-wrap gap-1.5">
            {counterTechs.map((t) => (
              <Link
                key={t.id}
                to="/technique/$id"
                params={{ id: String(t.id) }}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
              >
                {t.nameRu}
                <ArrowRight className="h-3 w-3 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </div>
      )}

      {showSituationsLink && (
        <Link
          to="/situations"
          search={{ mode: "vs", t: techId }}
          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
        >
          Открыть в «Что если»
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </section>
  );
}
