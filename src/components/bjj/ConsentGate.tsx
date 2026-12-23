import { useState } from "react";
import { Check, ShieldCheck } from "lucide-react";
import { Button, Sheet } from "@/components/bjj/ui";
import { TECHNIQUES } from "@/lib/bjj/data";
import { PolicyContent, TermsContent } from "./legal";

// === ГЕЙТ СОГЛАСИЯ =========================================================
// Первый запуск, до онбординга: 1 компактный экран с ценностью и явным opt-in
// (242-ФЗ). Локальный режим - компактная шторка, не отдельный полноэкранный шаг.
// Пока согласие не пройдено, отправщики (telemetry/globalStats/tgReport/sync) молчат.
export function ConsentGate({ onAccept, onLocal }: { onAccept: () => void; onLocal: () => void }) {
  const [checked, setChecked] = useState(false);
  const [localOpen, setLocalOpen] = useState(false);
  const [doc, setDoc] = useState<null | "privacy" | "terms">(null);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div
        className="mx-auto flex min-h-dvh max-w-xl flex-col justify-between px-5"
        style={{
          paddingTop: "calc(1.75rem + env(safe-area-inset-top, 0px) + var(--tg-content-safe-area-inset-top, 0px))",
          paddingBottom: "calc(1.75rem + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <div className="flex flex-1 flex-col justify-center space-y-4 py-4">
          <div className="text-center">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-primary">
              BJJ Companion
            </p>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight">
              Ежедневник и {TECHNIQUES.length} техник БЖЖ
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Отмечай тренировки, смотри стиль, контры и видео из @myownbjj. Для облачного синка и
              напоминаний нужно согласие на обработку данных.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-3.5">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Что передаётся с согласия
            </p>
            <ul className="mt-2 space-y-1 text-xs leading-relaxed text-muted-foreground">
              <li>идентификатор устройства и выбранный пояс;</li>
              <li>обезличенные события использования (без содержания записей);</li>
              <li>в Telegram - id аккаунта, счётчики плана для напоминаний и облачная синхронизация профиля, прогресса, дневника, заметок и избранного;</li>
              <li>при входе по e-mail в вебе - прогресс и заметки для синхронизации.</li>
            </ul>
            <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
              Имя и фото из Telegram остаются на устройстве (кроме «Партнёров по залу»). Данные
              хранятся у поставщика за пределами РФ (трансграничная передача). Подробности - в{" "}
              <button
                type="button"
                className="font-medium text-primary underline"
                onClick={() => setDoc("privacy")}
              >
                Политике конфиденциальности
              </button>
              .
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-3">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition-colors"
              style={{
                borderColor: checked ? "var(--color-primary)" : "var(--color-border)",
                background: checked ? "var(--color-primary)" : "transparent",
              }}
            >
              {checked && <Check className="h-3.5 w-3.5 text-primary-foreground" />}
            </span>
            <span className="text-xs leading-relaxed text-foreground">
              Я прочитал(а) и принимаю{" "}
              <button
                type="button"
                className="font-medium text-primary underline"
                onClick={(e) => {
                  e.preventDefault();
                  setDoc("privacy");
                }}
              >
                Политику конфиденциальности
              </button>{" "}
              и{" "}
              <button
                type="button"
                className="font-medium text-primary underline"
                onClick={(e) => {
                  e.preventDefault();
                  setDoc("terms");
                }}
              >
                Условия использования
              </button>
              .
            </span>
          </label>
        </div>

        <div className="mt-4 space-y-2">
          <Button variant="primary" size="lg" fullWidth disabled={!checked} onClick={onAccept}>
            Продолжить
          </Button>
          <Button variant="ghost" size="md" fullWidth onClick={() => setLocalOpen(true)}>
            Использовать локально, без отправки данных
          </Button>
        </div>
      </div>

      {localOpen && (
        <Sheet title="Локальный режим" onClose={() => setLocalOpen(false)}>
          <p className="text-sm text-muted-foreground">
            Данные останутся только на этом устройстве и на сервер не передаются. Недоступны
            синхронизация между устройствами, глобальная статистика игроков, напоминания бота и
            партнёры по залу — можно включить позже в настройках.
          </p>
          <Button variant="primary" size="lg" fullWidth onClick={onLocal}>
            Продолжить локально
          </Button>
        </Sheet>
      )}

      {doc === "privacy" && (
        <Sheet title="Политика конфиденциальности" onClose={() => setDoc(null)}>
          <PolicyContent />
        </Sheet>
      )}
      {doc === "terms" && (
        <Sheet title="Условия использования" onClose={() => setDoc(null)}>
          <TermsContent />
        </Sheet>
      )}
    </div>
  );
}
