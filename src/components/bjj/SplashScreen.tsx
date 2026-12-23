import { useEffect, useRef, useState } from "react";
import { getStartParam } from "@/lib/telegram";

// Полноэкранная видео-заставка при запуске.
// Показывается один раз за сессию, muted-autoplay, авто-скрытие по окончании + «Пропустить».
// SSR-safe: старт скрытым, показ включается в effect (без hydration mismatch).
// StrictMode-safe: флаг «показано» ставится ПРИ ЗАКРЫТИИ, а не при монтировании,
// иначе двойной mount в dev глушит показ на выжившем инстансе.
const SESSION_KEY = "bjj.splashShown";

export function SplashScreen() {
  const [show, setShow] = useState(false);
  const [fading, setFading] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem(SESSION_KEY)) return; // уже показывали в этой сессии
    // При переходе по диплинку или включённом reduced-motion не показываем видео-заставку
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (getStartParam() !== null || reduced) {
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        /* ignore */
      }
      return;
    }
    setShow(true);
    // Короткая заставка (~1.8с) без затяжного ожидания на холодном старте.
    const t = setTimeout(dismiss, 1800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Принудительный запуск: в webview Telegram muted-autoplay иногда не стартует сам
  // и показывает статичный кадр с кнопкой play. Дёргаем play() после появления.
  useEffect(() => {
    if (!show) return;
    const v = videoRef.current;
    if (!v) return;
    // muted ставим императивно ДО play(): React рендерит `muted` как свойство после
    // монтирования, и браузер успевает заблокировать muted-autoplay. Здесь гарантируем.
    v.muted = true;
    v.defaultMuted = true;
    const tryPlay = () => v.play?.().catch(() => {});
    tryPlay();
    setTimeout(tryPlay, 150);
  }, [show]);

  const dismiss = () => {
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      /* ignore */
    }
    setFading(true);
    setTimeout(() => setShow(false), 350);
  };

  if (!show) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-white transition-opacity duration-300 ${
        fading ? "opacity-0" : "opacity-100"
      }`}
      style={{ width: "100vw", height: "100dvh" }}
    >
      {/* Видео целиком (логотип вписан в экран). Фон ролика — чисто белый (замерено),
          поэтому белый контейнер сливается с ним в единый полноэкранный кадр без полос. */}
      <video
        ref={videoRef}
        src="/intro.mp4"
        autoPlay
        muted
        playsInline
        preload="auto"
        onEnded={dismiss}
        onError={dismiss}
        className="splash-video absolute inset-0 h-full w-full object-contain"
      />
      <button
        onClick={dismiss}
        style={{ bottom: "calc(1.5rem + env(safe-area-inset-bottom, 0px))" }}
        className="absolute right-6 rounded-full border border-white/25 bg-black/40 px-4 py-2 text-xs font-medium text-white/90 backdrop-blur transition hover:bg-black/60"
      >
        Пропустить
      </button>
    </div>
  );
}
