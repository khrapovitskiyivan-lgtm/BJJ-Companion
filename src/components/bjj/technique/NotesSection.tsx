import { useEffect, useRef, useState } from "react";
import { useNotes } from "@/lib/bjj/store";
import { track } from "@/lib/bjj/telemetry";
import { PencilLine, Plus } from "lucide-react";

// «Мои заметки» на карточке техники: личный блокнот (детали от тренера, свои
// ошибки). Автосохранение с дебаунсом; пустая строка удаляет заметку.
// Если заметки ещё нет, свёрнут в компактную кнопку, чтобы не отодвигать механику вниз.
export function NotesSection({ techniqueId }: { techniqueId: number }) {
  const { notes, setNote, hydrated } = useNotes();
  const saved = notes[techniqueId] ?? "";

  const [draft, setDraft] = useState("");
  const [dirty, setDirty] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Последний драфт для сохранения при размонтировании (уход со страницы до дебаунса)
  const pending = useRef<{ dirty: boolean; value: string }>({ dirty: false, value: "" });

  // Подтянуть сохранённое после гидратации/синхронизации, пока пользователь не печатает
  useEffect(() => {
    if (!dirty) setDraft(saved);
  }, [saved, dirty]);

  useEffect(() => {
    if (expanded) textareaRef.current?.focus();
  }, [expanded]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current.dirty) {
        setNote(techniqueId, pending.current.value);
        if (pending.current.value.trim()) track("note_saved", undefined, { dailyDedup: true });
      }
    },
    [techniqueId, setNote],
  );

  const onChange = (value: string) => {
    setDraft(value);
    setDirty(true);
    pending.current = { dirty: true, value };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setNote(techniqueId, value);
      if (value.trim()) track("note_saved", undefined, { dailyDedup: true });
      setDirty(false);
      pending.current = { dirty: false, value };
    }, 600);
  };

  if (!expanded && !draft.trim() && !saved.trim()) {
    return (
      <button
        type="button"
        disabled={!hydrated}
        onClick={() => setExpanded(true)}
        className="flex w-full items-center justify-between rounded-2xl border border-dashed border-border bg-card px-4 py-3 text-sm text-muted-foreground transition hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      >
        <span className="flex items-center gap-2">
          <PencilLine className="h-4 w-4 text-primary" />
          Добавить личную заметку
        </span>
        <Plus className="h-4 w-4" />
      </button>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <PencilLine className="h-4 w-4 text-primary" />
          Мои заметки
        </h2>
        {(dirty || saved) && (
          <span className="text-xs text-muted-foreground">{dirty ? "Сохраняем…" : "Сохранено"}</span>
        )}
      </div>
      <textarea
        ref={textareaRef}
        value={draft}
        onChange={(e) => onChange(e.target.value)}
        disabled={!hydrated}
        placeholder="Детали от тренера, свои ошибки, нюансы захвата…"
        rows={3}
        className="w-full resize-none rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
      />
    </section>
  );
}
