import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { BottomNav } from "./BottomNav";
import { Onboarding } from "./Onboarding";
import { ConsentGate } from "./ConsentGate";
import { SupportIntro } from "./Support";
import { Logo } from "./Logo";
import { AvatarMenu } from "./AvatarMenu";
import { Button } from "./ui";
import {
  CONSENT_VERSION,
  getDeviceId,
  hasConsent,
  useDiary,
  useProfile,
  useProgress,
  useReviewed,
  useSyncStatus,
} from "@/lib/bjj/store";
import { reportPlayer } from "@/lib/bjj/globalStats";
import { reportTgPlan } from "@/lib/bjj/tgReport";
import { reportPartnerProfile } from "@/lib/bjj/reportPartnerProfile";
import { buildPublishInput } from "@/lib/bjj/partnersProfile";
import {
  listPartners,
  markPartnersJoined,
  isPartnersJoined,
  setPendingInvite,
} from "@/lib/bjj/partners";
import { track } from "@/lib/bjj/telemetry";
import { TECH_BY_ID } from "@/lib/bjj/data";
import { markDeepLinkTech, techniqueFromStartParam } from "@/lib/bjj/share";
import {
  initTelegram,
  haptic,
  markThemeManual,
  isTelegram,
  getStartParam,
  syncTelegramBackButton,
  syncTelegramChromeColors,
} from "@/lib/telegram";
import { Moon, Sun, Settings } from "lucide-react";

// Переход по ссылке на карточку из поста канала: один раз за запуск webview
// (AppShell перемонтируется на каждом переходе, start_param живёт всю сессию)
let deepLinkDone = false;

// Инициалы из имени для фоллбэк-аватара (когда фото из Telegram недоступно).
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

// Разделы для телеметрии section_open (карточки техник и /about не считаем)
const TELEMETRY_SECTIONS: Record<string, string> = {
  "/progress": "progress",
  "/diary": "diary",
  "/map": "map",
  "/library": "library",
  "/situations": "situations",
  "/glossary": "glossary",
  "/workout": "workout",
};

// Самообнаружение участия в партнёрах — раз за загрузку страницы (не на каждую навигацию)
let partnerDiscoveryTried = false;

// === APP SHELL ===
// Шапка: тема слева · лого+название по центру · аватар справа.
// Тап по аватару открывает меню (статистика · настройки · о приложении) — AvatarMenu.
export function AppShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { profile, update, hydrated } = useProfile();
  const { progress, setProgress } = useProgress();
  const { entries, practiceCount } = useDiary();
  const { reviewed } = useReviewed();
  const syncStatus = useSyncStatus();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [forceSetup, setForceSetup] = useState(false);

  // Держим системную кнопку Telegram в режиме «Закрыть» (возврат делаем своими кнопками «Назад»)
  useEffect(() => {
    return syncTelegramBackButton(false, () => {});
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.classList.toggle("dark", profile.theme === "dark");
    syncTelegramChromeColors(profile.theme);
  }, [profile.theme, hydrated]);

  // Ловим код приглашения партнёра сразу при запуске - ДО гейта/онбординга, пока
  // start_param ещё доступен. Ждём готовности Telegram SDK, если он ещё грузится.
  useEffect(() => {
    if (!hydrated) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      const code = getStartParam();
      if (code && /^[A-Z0-9]{8}$/.test(code)) {
        setPendingInvite(code);
        return;
      }
      if (!isTelegram() && tries++ < 20) {
        timer = setTimeout(check, 120);
      }
    };
    check();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [hydrated]);

  // Ссылка на карточку (startapp=t<id>): ведём сразу в карточку без блокировки по согласию
  // и онбордингу (в т.ч. в локальном режиме). Ждём загрузки Telegram SDK на медленной сети.
  useEffect(() => {
    if (!hydrated || deepLinkDone) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      const raw = getStartParam();
      const id = techniqueFromStartParam(raw);
      if (id !== null && TECH_BY_ID[id]) {
        deepLinkDone = true;
        markDeepLinkTech(TECH_BY_ID[id].id);
        void navigate({ to: "/technique/$id", params: { id: String(TECH_BY_ID[id].id) } });
        return;
      }
      if (raw !== null || isTelegram() || tries++ >= 20) {
        deepLinkDone = true;
        return;
      }
      timer = setTimeout(check, 120);
    };
    check();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [hydrated, navigate]);

  // Анонимный отчёт в глобальную статистику (device_id + пояс); троттлинг внутри
  useEffect(() => {
    if (!hydrated || !profile.onboardingDone) return;
    reportPlayer(profile.belt);
  }, [hydrated, profile.onboardingDone, profile.belt]);

  // Отчёт для напоминаний бота (только внутри Telegram; троттлинг и гейт внутри)
  useEffect(() => {
    if (!hydrated || !profile.onboardingDone) return;
    reportTgPlan(profile.frequency, entries, profile.trainingDays, profile.pauses);
  }, [hydrated, profile.onboardingDone, profile.frequency, profile.trainingDays, profile.pauses, entries]);

  // Свежесть публичного профиля партнёра (гейт/дедуп внутри). Здесь, а не в
  // PartnersBlock: AppShell смонтирован всегда и видит свежий дневник на навигации.
  useEffect(() => {
    if (!hydrated || !profile.onboardingDone) return;
    reportPartnerProfile(
      buildPublishInput({
        device: getDeviceId(),
        profile,
        progress,
        practiceCount: practiceCount(),
        entries,
        reviewed,
        today: new Date(),
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hydrated,
    profile.onboardingDone,
    profile.belt,
    profile.gi,
    profile.noGi,
    profile.frequency,
    profile.trainingDays,
    progress,
    entries,
    reviewed,
  ]);

  // Самообнаружение участия: если партнёры на сервере есть, а флаг не стоит (напр.
  // принял приглашение до появления флага, или не заходил на «Мою игру») — помечаем
  // участником и сразу публикуем актуальный статус. Раз за загрузку страницы.
  useEffect(() => {
    if (!hydrated || !profile.onboardingDone) return;
    if (partnerDiscoveryTried || !isTelegram() || !hasConsent() || isPartnersJoined()) return;
    partnerDiscoveryTried = true;
    listPartners().then((list) => {
      if (list.length === 0) return;
      markPartnersJoined();
      reportPartnerProfile(
        buildPublishInput({
          device: getDeviceId(),
          profile,
          progress,
          practiceCount: practiceCount(),
          entries,
          reviewed,
          today: new Date(),
        }),
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, profile.onboardingDone]);

  // Telegram Mini App: подтянуть имя/фото/язык из Telegram (один раз после гидратации)
  useEffect(() => {
    if (!hydrated) return;
    initTelegram(update);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Телеметрия: app_open без гейта онбординга (видна конверсия), разделы — после
  useEffect(() => {
    if (!hydrated) return;
    track("app_open", isTelegram() ? "tg" : "web", { dailyDedup: true });
    const section = TELEMETRY_SECTIONS[pathname];
    if (section && profile.onboardingDone) track("section_open", section, { dailyDedup: true });
  }, [hydrated, profile.onboardingDone, pathname]);

  if (!hydrated) {
    return <div className="min-h-dvh bg-background" />;
  }

  // Гейт согласия и онбординга: при прямом заходе на /technique/$id из канала даём
  // сначала прочитать разбор (все отправщики молчат, пока нет согласия и онбординга).
  const needsConsent = (profile.consentVersion ?? 0) < CONSENT_VERSION;
  const needsOnboarding = !profile.onboardingDone;
  const isTechPreview = pathname.startsWith("/technique/");

  if (needsConsent && (!isTechPreview || forceSetup)) {
    const stamp = () => ({ consentVersion: CONSENT_VERSION, consentAt: new Date().toISOString() });
    return (
      <ConsentGate
        onAccept={() => {
          update({ consentChoice: "accepted", ...stamp() });
          track("consent", "accept"); // hasConsent() уже true (update пишет синхронно)
        }}
        onLocal={() => update({ consentChoice: "local", ...stamp() })}
      />
    );
  }

  if (needsOnboarding && (!isTechPreview || forceSetup)) {
    return (
      <Onboarding
        onDone={(p, knownIds) => {
          // Отмеченные в опросе техники - сразу «изучено» (одной массовой записью)
          if (knownIds.length) {
            const next = { ...progress };
            for (const id of knownIds) next[id] = "done";
            setProgress(next);
          }
          setForceSetup(false);
          update({ ...p, onboardingDone: true });
          track("onboarding_done");
        }}
      />
    );
  }

  const showPreviewBanner = isTechPreview && (needsConsent || needsOnboarding);

  return (
    <div className="min-h-dvh bg-background text-foreground pb-[calc(5rem+env(safe-area-inset-bottom))]">
      {/* один раз (после 3-й тренировки): приложение бесплатное, вклад автора в сообщество */}
      <SupportIntro entriesCount={entries.length} />
      <header
        className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + var(--tg-content-safe-area-inset-top, 0px))" }}
      >
        <div className="mx-auto grid max-w-xl grid-cols-[1fr_auto_1fr] items-center px-4 py-2.5">
          {/* слева: тема */}
          <div className="justify-self-start">
            <button
              type="button"
              onClick={() => {
                haptic("light");
                markThemeManual();
                update({ theme: profile.theme === "dark" ? "light" : "dark" });
              }}
              className="grid h-10 w-10 place-items-center rounded-full text-muted-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Переключить тему"
            >
              {profile.theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
          {/* центр: лого + название - бренд-знак без действия (сообщество живёт в блоке «Партнёры») */}
          <div className="flex items-center gap-2 justify-self-center">
            <Logo size={36} />
            <span className="text-lg font-bold tracking-tight">BJJ Companion</span>
          </div>
          {/* справа: настройки и информация (язык, аккаунт, о приложении) */}
          <button
            type="button"
            onClick={() => {
              haptic("light");
              setMenuOpen(true);
            }}
            aria-label="Настройки и информация"
            className="grid h-10 w-10 place-items-center justify-self-end rounded-full text-muted-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>
      <main className={`mx-auto px-4 py-4 ${wide ? "max-w-6xl" : "max-w-xl"}`}>
        {(!syncStatus.online || (syncStatus.state === "error" && syncStatus.pending)) && (
          <div
            role="status"
            aria-live="polite"
            className="mb-3 rounded-xl border border-warning/35 bg-warning-soft px-3 py-2 text-xs font-medium text-warning-ink"
          >
            {!syncStatus.online
              ? "Нет сети - изменения сохраняются на устройстве"
              : "Нет связи с облаком - сохранено локально, отправим при подключении"}
          </div>
        )}
        {showPreviewBanner && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary-soft px-3.5 py-2.5">
            <p className="min-w-0 text-xs leading-snug text-foreground">
              Открыл разбор из канала? Настрой пояс за 20 сек - появятся дневник, прогресс и карта
            </p>
            <Button variant="soft" size="sm" className="shrink-0 bg-card" onClick={() => setForceSetup(true)}>
              Настроить
            </Button>
          </div>
        )}
        {children}
      </main>
      <BottomNav />
      {menuOpen && <AvatarMenu onClose={() => setMenuOpen(false)} />}
    </div>
  );
}
