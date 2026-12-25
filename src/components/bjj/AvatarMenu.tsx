import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/lib/supabase";
import { getTelegramUser, isTelegram } from "@/lib/telegram";
import { AuthModal } from "@/components/AuthModal";
import {
  CONSENT_VERSION,
  syncTelegramCloudNow,
  useDiary,
  useFavorites,
  useNotes,
  useProfile,
  useProgress,
  useSyncStatus,
  type ProgressMap,
} from "@/lib/bjj/store";
import { Button, Section, Sheet } from "@/components/bjj/ui";
import { BookA, Cloud, CloudOff, LogIn, LogOut, Info, ChevronRight, Download, Upload, Trash2, AlertTriangle, ShieldCheck, FileText, Heart, RefreshCw } from "lucide-react";
import { SupportSheet } from "@/components/bjj/Support";

// Настройки и информация: шторка по тапу на значок в шапке.
// Аккаунт (вход и синхронизация), данные, о приложении. Игровые настройки
// (пояс, формат, стиль игры) живут в листе игрока («Моя игра» -> кружок профиля).
export function AvatarMenu({ onClose }: { onClose: () => void }) {
  const { profile, update } = useProfile();
  const { progress, setProgress, clearProgress } = useProgress();
  const syncStatus = useSyncStatus();
  const { entries, persist: persistDiary } = useDiary();
  const { notes, setNote } = useNotes();
  const { favorites, toggleFavorite } = useFavorites();
  const [user, setUser] = useState<{ email?: string } | null>(null);
  const [showAuth, setShowAuth] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [tgSyncStatus, setTgSyncStatus] = useState<"idle" | "syncing" | "ok" | "err">("idle");
  const inTg = isTelegram();
  const tgUser = inTg ? getTelegramUser() : null;
  const tgSyncActive = inTg && profile.consentChoice === "accepted";

  const handleTgSyncNow = useCallback(async () => {
    setTgSyncStatus("syncing");
    const ok = await syncTelegramCloudNow();
    setTgSyncStatus(ok ? "ok" : "err");
    setTimeout(() => setTgSyncStatus("idle"), 2500);
  }, []);

  // Управление данными (полный бэкап: прогресс, дневник, заметки, избранное, профиль)
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [importStatus, setImportStatus] = useState<"idle" | "success" | "error">("idle");

  const exportProgress = useCallback(() => {
    const data = {
      version: 2,
      exportedAt: new Date().toISOString(),
      progress,
      diary: entries,
      notes,
      favorites,
      profile: {
        belt: profile.belt,
        gi: profile.gi,
        noGi: profile.noGi,
        goal: profile.goal,
        frequency: profile.frequency,
        preferredStyles: profile.preferredStyles,
      },
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bjj-backup-${new Date().toISOString().split("T")[0]}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, [progress, entries, notes, favorites, profile]);

  const importProgress = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid format");
        let importedAny = false;
        if (data.progress && typeof data.progress === "object" && !Array.isArray(data.progress)) {
          const clean: ProgressMap = {};
          for (const [k, v] of Object.entries(data.progress)) {
            const id = Number(k);
            if (Number.isInteger(id) && (v === "not_started" || v === "in_progress" || v === "done")) {
              clean[id] = v;
            }
          }
          setProgress(clean);
          importedAny = true;
        }
        if (Array.isArray(data.diary)) {
          const validDiary = data.diary.filter(
            (x: unknown) =>
              x &&
              typeof x === "object" &&
              typeof (x as { id?: unknown }).id === "string" &&
              typeof (x as { date?: unknown }).date === "string" &&
              Array.isArray((x as { techniqueIds?: unknown }).techniqueIds),
          );
          persistDiary(validDiary);
          importedAny = true;
        }
        if (data.notes && typeof data.notes === "object" && !Array.isArray(data.notes)) {
          for (const [k, v] of Object.entries(data.notes)) {
            const id = Number(k);
            if (Number.isInteger(id) && typeof v === "string") setNote(id, v);
          }
          importedAny = true;
        }
        if (data.favorites && typeof data.favorites === "object" && !Array.isArray(data.favorites)) {
          for (const [k, v] of Object.entries(data.favorites)) {
            const id = Number(k);
            if (Number.isInteger(id) && v && !favorites[id]) toggleFavorite(id);
          }
          importedAny = true;
        }
        if (!importedAny) throw new Error("Empty backup");
        setImportStatus("success");
        setTimeout(() => setImportStatus("idle"), 2000);
      } catch {
        setImportStatus("error");
        setTimeout(() => setImportStatus("idle"), 2000);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }, [setProgress, persistDiary, setNote, favorites, toggleFavorite]);

  const handleReset = useCallback(() => {
    if (showResetConfirm) {
      clearProgress();
      setShowResetConfirm(false);
    } else {
      setShowResetConfirm(true);
      setTimeout(() => setShowResetConfirm(false), 3000);
    }
  }, [showResetConfirm, clearProgress]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setUser({ email: data.user.email });
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ? { email: session.user.email } : null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const logout = async () => {
    await supabase.auth.signOut();
    setUser(null);
  };

  return (
    <>
      <Sheet
        title="Настройки"
        subtitle={
          !syncStatus.online ? (
            <span className="inline-flex items-center gap-1 text-warning-ink">
              <CloudOff className="h-3 w-3" /> нет сети - сохранено на устройстве
            </span>
          ) : tgSyncActive && syncStatus.pending ? (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Cloud className="h-3 w-3" /> ожидает отправки в облако
            </span>
          ) : tgSyncActive ? (
            <span className="inline-flex items-center gap-1 text-status-done-ink">
              <Cloud className="h-3 w-3" /> синхронизируется через Telegram
            </span>
          ) : user ? (
            <span className="inline-flex items-center gap-1 text-status-done-ink">
              <Cloud className="h-3 w-3" /> синхронизируется
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <CloudOff className="h-3 w-3" /> только на устройстве
            </span>
          )
        }
        onClose={onClose}
      >
        <Section title={inTg ? "Синхронизация" : "Аккаунт"}>
          {inTg ? (
            <div className="rounded-2xl border border-border bg-card p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {tgUser?.username
                      ? `@${tgUser.username}`
                      : [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(" ") || "Telegram-аккаунт"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {tgSyncActive
                      ? "Прогресс, дневник, заметки и профиль сохраняются в облако по твоему Telegram ID."
                      : "Включена локальная работа: включи отправку данных ниже, чтобы синхронизировать прогресс."}
                  </p>
                </div>
              </div>
              {tgSyncActive && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleTgSyncNow}
                  disabled={tgSyncStatus === "syncing"}
                  className="mt-2.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${tgSyncStatus === "syncing" ? "animate-spin" : ""}`} />
                  {tgSyncStatus === "syncing"
                    ? "Синхронизация…"
                    : tgSyncStatus === "ok"
                      ? "Синхронизировано"
                      : tgSyncStatus === "err"
                        ? "Не удалось, повторить"
                        : "Синхронизировать сейчас"}
                </Button>
              )}
            </div>
          ) : user ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3">
              <p className="min-w-0 truncate text-sm font-medium">{user.email}</p>
              <Button variant="secondary" size="sm" onClick={logout} className="shrink-0 text-muted-foreground">
                <LogOut className="h-3.5 w-3.5" />
                Выйти
              </Button>
            </div>
          ) : (
            <button
              onClick={() => setShowAuth(true)}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3 text-left transition hover:bg-muted"
            >
              <span className="text-sm font-medium">Войти: синхронизировать прогресс</span>
              <LogIn className="h-4 w-4 shrink-0 text-primary" />
            </button>
          )}
        </Section>

        {/* Данные: полный экспорт / импорт / сброс прогресса */}
        <Section title="Данные">
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={exportProgress}>
              <Download className="h-3.5 w-3.5" />
              Экспорт
            </Button>
            <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              {importStatus === "success" ? "Импортировано" : importStatus === "error" ? "Ошибка импорта" : "Импорт"}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={importProgress}
              className="hidden"
            />
            {/* Подтверждение сбрасывается по таймеру, поэтому заливка вместо рамки */}
            <Button
              variant="danger"
              size="sm"
              onClick={handleReset}
              className={showResetConfirm ? "border-destructive bg-destructive text-destructive-foreground hover:bg-destructive" : undefined}
            >
              {showResetConfirm ? (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Подтвердить сброс?
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" />
                  Сбросить
                </>
              )}
            </Button>
          </div>
        </Section>

        {/* Конфиденциальность: режим отправки данных + документы */}
        <Section title="Конфиденциальность">
          <div className="rounded-2xl border border-border bg-card p-3">
            {profile.consentChoice === "accepted" ? (
              <>
                <p className="flex items-center gap-2 text-sm font-medium">
                  <ShieldCheck className="h-4 w-4 text-status-done-ink" />
                  Отправка данных включена
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Синхронизация, статистика и напоминания работают.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    update({ consentChoice: "local", consentVersion: CONSENT_VERSION });
                    void logout();
                  }}
                >
                  Перейти в локальный режим
                </Button>
              </>
            ) : (
              <>
                <p className="flex items-center gap-2 text-sm font-medium">
                  <CloudOff className="h-4 w-4 text-muted-foreground" />
                  Локальный режим
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Данные не отправляются на сервер. Синхронизация, статистика и
                  напоминания недоступны.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  className="mt-2"
                  onClick={() => update({ consentChoice: "accepted", consentVersion: CONSENT_VERSION })}
                >
                  Включить синхронизацию и статистику
                </Button>
              </>
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Link
              to="/privacy"
              onClick={onClose}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-card p-3 text-xs font-medium transition hover:bg-muted"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              Политика
            </Link>
            <Link
              to="/terms"
              onClick={onClose}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-card p-3 text-xs font-medium transition hover:bg-muted"
            >
              <FileText className="h-3.5 w-3.5 text-primary" />
              Условия
            </Link>
          </div>
        </Section>

        {/* Приложение бесплатное: благодарность и добровольная поддержка */}
        <button
          type="button"
          onClick={() => setShowSupport(true)}
          className="flex w-full items-center justify-between rounded-2xl border border-border bg-card p-4 text-left transition hover:bg-muted"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <Heart className="h-4 w-4 text-primary" />
            Поддержать проект
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </button>

        {/* Словарь терминов (вынесен из верхних вкладок Техники) */}
        <Link
          to="/glossary"
          onClick={onClose}
          className="flex items-center justify-between rounded-2xl border border-border bg-card p-4 transition hover:bg-muted"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <BookA className="h-4 w-4 text-primary" />
            Словарь терминов BJJ
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>

        {/* О приложении */}
        <Link
          to="/about"
          onClick={onClose}
          className="flex items-center justify-between rounded-2xl border border-border bg-card p-4 transition hover:bg-muted"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <Info className="h-4 w-4 text-primary" />
            О приложении · Как пользоваться
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
      </Sheet>

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
      {showSupport && <SupportSheet onClose={() => setShowSupport(false)} />}
    </>
  );
}
