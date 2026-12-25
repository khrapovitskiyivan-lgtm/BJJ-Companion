import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { SplashScreen } from "../components/bjj/SplashScreen";
import { Button, buttonClass } from "../components/bjj/ui";

function NotFoundComponent() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Страница не найдена</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Такой страницы нет или она была перемещена.
        </p>
        <div className="mt-6">
          <Link to="/" className={buttonClass("primary")}>
            На главную
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Страница не загрузилась
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Что-то пошло не так. Попробуй повторить или вернись на главную.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            variant="primary"
            onClick={() => {
              router.invalidate();
              reset();
            }}
          >
            Повторить
          </Button>
          <a href="/" className={buttonClass("secondary")}>
            На главную
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "BJJ Companion - библиотека техник и умные тренировки" },
      {
        name: "description",
        content:
          "Компаньон для бразильского джиу-джитсу: библиотека техник, генератор тренировок и трекинг прогресса по поясам.",
      },
      { name: "author", content: "BJJ Companion" },
      { name: "theme-color", content: "#2b2f6b" },
      { property: "og:title", content: "BJJ Companion - библиотека техник и умные тренировки" },
      {
        property: "og:description",
        content:
          "Компаньон для бразильского джиу-джитсу: библиотека техник, генератор тренировок и трекинг прогресса по поясам.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "BJJ Companion - библиотека техник и умные тренировки" },
      {
        name: "twitter:description",
        content:
          "Компаньон для бразильского джиу-джитсу: библиотека техник, генератор тренировок и трекинг прогресса по поясам.",
      },
      { property: "og:image", content: "https://bjj-companionkhr.vercel.app/og.png" },
      { name: "twitter:image", content: "https://bjj-companionkhr.vercel.app/og.png" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        {/* Telegram Mini App SDK — синхронно в <head>, чтобы window.Telegram.WebApp
            был готов как можно раньше (вне Telegram отдаёт пустой initData, безвредно). */}
        <script src="https://telegram.org/js/telegram-web-app.js" />
        {/* Ранняя синхронизация темы и инициализация Telegram (ready→expand→fullscreen)
            до первой отрисовки, без вспышки светлой темы. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){function isDark(h){if(typeof h!=="string")return null;var m=h.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);if(!m)return null;var x=m[1];if(x.length===3)x=x[0]+x[0]+x[1]+x[1]+x[2]+x[2];var r=parseInt(x.slice(0,2),16),g=parseInt(x.slice(2,4),16),b=parseInt(x.slice(4,6),16);return (299*r+587*g+114*b)/1000<128;}function sync(){var tg=window.Telegram&&window.Telegram.WebApp;var inTg=!!(tg&&((typeof tg.initData==="string"&&tg.initData.length>0)||(typeof tg.platform==="string"&&tg.platform.length>0&&tg.platform!=="unknown")));var dark=null;if(inTg){dark=isDark(tg.themeParams&&tg.themeParams.bg_color);if(dark===null&&(tg.colorScheme==="dark"||tg.colorScheme==="light"))dark=tg.colorScheme==="dark";}if(dark===null){try{dark=!!(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);}catch(e){dark=false;}}document.documentElement.classList.toggle("dark",dark);if(inTg){var col=dark?"#060910":"#f3f4f9";try{if(tg.setHeaderColor)tg.setHeaderColor(col);}catch(e){}try{if(tg.setBackgroundColor)tg.setBackgroundColor(col);}catch(e){}}}sync();function init(n){var tg=window.Telegram&&window.Telegram.WebApp;if(!tg){if(n>0)setTimeout(function(){init(n-1)},100);return;}sync();if(window.__bjjTgInited)return;window.__bjjTgInited=true;try{tg.ready();tg.expand();if(tg.disableVerticalSwipes)tg.disableVerticalSwipes();}catch(e){}setTimeout(function(){try{if(tg.requestFullscreen)tg.requestFullscreen();}catch(e){}},120);}init(30);})();`,
          }}
        />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  // Оффлайн PWA: регистрация service worker (public/sw.js). Только прод — в dev
  // SW ломал бы HMR; гейт по наличию API (в iOS-webview Telegram его нет — молча мимо).
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* молча: оффлайн — бонус, не должен ломать запуск */
    });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <SplashScreen />
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
