import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import { defaultTargets, findMatches } from "@/lib/bjj/glossaryMatch";
import type { GlossaryTerm } from "@/lib/bjj/glossary";
import {
  TECH_BY_ID,
  getCachedTechniqueConcept,
  loadTechniqueContent,
  shortSnippet,
} from "@/lib/bjj/data";
import type { Technique } from "@/lib/bjj/types";
import { track } from "@/lib/bjj/telemetry";

// Подсветка терминов и названий техник в тексте:
// тап ВСЕГДА открывает нижнюю шторку (на телефоне) или поповер (на десктопе)
// с кратким описанием. Если термин есть в словаре, приоритет у словаря
// («Открыть словарь →»); если это только техника - краткое описание техники
// и «Открыть технику →». Прямой переход сразу по тапу остаётся только в явных
// блоках связей («Откуда зайти», «Куда продолжить», «Сначала изучи»).

const POP_W = 280;
const TERM_CLASS =
  "cursor-pointer bg-transparent p-0 text-primary underline decoration-dotted decoration-primary/50 underline-offset-2 [text-decoration-thickness:1px]";

type PopTarget =
  | { kind: "glossary"; term: GlossaryTerm }
  | { kind: "technique"; tech: Technique };

interface Ctx {
  open: (target: PopTarget, el: HTMLElement) => void;
}
const GlossaryCtx = createContext<Ctx | null>(null);

export function GlossaryProvider({ children, className = "" }: { children: ReactNode; className?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [pop, setPop] = useState<{ target: PopTarget; left: number; top: number } | null>(null);
  const [techSnippet, setTechSnippet] = useState<string | null>(null);

  const open = useCallback((target: PopTarget, el: HTMLElement) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const wr = wrap.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const left = Math.max(0, Math.min(er.left - wr.left, wrap.clientWidth - POP_W));
    const top = er.bottom - wr.top + 6;
    if (target.kind === "technique") {
      const cached = getCachedTechniqueConcept(target.tech.id, "ru");
      setTechSnippet(cached ? shortSnippet(cached) : null);
      track("glossary_open", `tech:${target.tech.id}`);
    } else {
      setTechSnippet(null);
      track("glossary_open", target.term.term);
    }
    setPop({ target, left, top });
  }, []);

  // Если чанк описаний техник ещё не подгружен, дотягиваем его лениво
  useEffect(() => {
    if (!pop || pop.target.kind !== "technique") return;
    const techId = pop.target.tech.id;
    const cached = getCachedTechniqueConcept(techId, "ru");
    if (cached) {
      setTechSnippet(shortSnippet(cached));
      return;
    }
    let alive = true;
    void loadTechniqueContent().then((map) => {
      if (!alive) return;
      const concept = map[techId]?.ru?.concept;
      setTechSnippet(concept ? shortSnippet(concept) : "");
    });
    return () => {
      alive = false;
    };
  }, [pop]);

  useEffect(() => {
    if (!pop) return;
    const close = () => setPop(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPop(null);
    };
    // отложенная подписка: текущий клик по термину не должен сразу закрыть поповер
    const id = window.setTimeout(() => {
      document.addEventListener("click", close);
      document.addEventListener("keydown", onKey);
    }, 0);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [pop]);

  const title =
    pop?.target.kind === "glossary" ? pop.target.term.term : pop?.target.tech.nameRu ?? "";
  const subtitle =
    pop?.target.kind === "glossary" ? pop.target.term.en : pop?.target.tech.nameEn;
  const body =
    pop?.target.kind === "glossary"
      ? pop.target.term.definition
      : techSnippet === null
        ? "Загрузка описания…"
        : techSnippet || "Открой карточку, чтобы посмотреть подробный разбор техники.";

  const actionLink = pop ? (
    pop.target.kind === "glossary" ? (
      <Link
        to="/glossary"
        search={{ q: pop.target.term.term }}
        onClick={() => setPop(null)}
        className="mt-2.5 inline-block text-xs font-medium text-primary hover:underline"
      >
        Открыть словарь →
      </Link>
    ) : (
      <Link
        to="/technique/$id"
        params={{ id: String(pop.target.tech.id) }}
        onClick={() => setPop(null)}
        className="mt-2.5 inline-block text-xs font-medium text-primary hover:underline"
      >
        Открыть технику →
      </Link>
    )
  ) : null;

  return (
    <GlossaryCtx.Provider value={{ open }}>
      <div ref={wrapRef} className={`relative ${className}`}>
        {children}
        {pop && (
          <>
            {/* Мобильная мини-шторка поверх BottomNav (z-50): никогда не обрезается снизу */}
            <div
              className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-popover p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-popover-foreground shadow-2xl sm:hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto max-w-xl">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{title}</p>
                    {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
                  </div>
                  <button
                    type="button"
                    aria-label="Закрыть"
                    onClick={() => setPop(null)}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted active:scale-[0.95]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{body}</p>
                {actionLink}
              </div>
            </div>
            {/* Десктопный поповер рядом со словом */}
            <div
              className="absolute z-20 hidden rounded-xl border border-border bg-popover p-3 text-left text-popover-foreground shadow-lg sm:block"
              style={{ left: pop.left, top: pop.top, width: POP_W }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{title}</p>
                  {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
                </div>
                <button
                  type="button"
                  aria-label="Закрыть"
                  onClick={() => setPop(null)}
                  className="-mr-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{body}</p>
              {actionLink}
            </div>
          </>
        )}
      </div>
    </GlossaryCtx.Provider>
  );
}

// Оборачивает простой текст: термины словаря и названия техник -> кнопки с мини-шторкой.
// Дедуп на первое вхождение внутри одной строки (findMatches). Общий seen между
// строками НЕ используем: мутация во время рендера ломается на двойном рендере
// StrictMode. Повтор термина между пунктами списка приемлем.
export function GlossaryText({
  text,
  excludeTechId,
}: {
  text: string;
  excludeTechId?: number;
}) {
  const ctx = useContext(GlossaryCtx);
  if (!ctx) return <>{text}</>;
  const matches = findMatches(text, defaultTargets(), { excludeTechId });
  if (!matches.length) return <>{text}</>;

  const parts: ReactNode[] = [];
  let cur = 0;
  matches.forEach((m, i) => {
    if (m.start > cur) parts.push(text.slice(cur, m.start));
    if (m.kind === "technique" && m.techId != null && TECH_BY_ID[m.techId]) {
      const tech = TECH_BY_ID[m.techId];
      parts.push(
        <button
          key={i}
          type="button"
          className={TERM_CLASS}
          onClick={(e) => {
            e.stopPropagation();
            ctx.open({ kind: "technique", tech }, e.currentTarget);
          }}
        >
          {m.text}
        </button>,
      );
    } else if (m.term) {
      const term = m.term;
      parts.push(
        <button
          key={i}
          type="button"
          className={TERM_CLASS}
          onClick={(e) => {
            e.stopPropagation();
            ctx.open({ kind: "glossary", term }, e.currentTarget);
          }}
        >
          {m.text}
        </button>,
      );
    }
    cur = m.end;
  });
  if (cur < text.length) parts.push(text.slice(cur));
  return <>{parts}</>;
}
