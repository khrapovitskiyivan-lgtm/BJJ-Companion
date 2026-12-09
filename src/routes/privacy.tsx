import { createFileRoute, useRouter } from "@tanstack/react-router";
import { BackButton } from "@/components/bjj/ui";
import { PolicyContent } from "@/components/bjj/legal";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
});

// Отдельная страница без AppShell: гейт согласия обёрнут в AppShell, поэтому
// оборачивать сюда нельзя (иначе гейт показался бы поверх документа). Открывается
// из настроек и по прямой ссылке.
function PrivacyPage() {
  const router = useRouter();
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header
        className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur"
        // ниже зоны кнопок Telegram (полноэкранный режим), иначе «Назад» под его «Закрыть»
        style={{ paddingTop: "calc(env(safe-area-inset-top) + var(--tg-content-safe-area-inset-top, 0px))" }}
      >
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <BackButton
            onClick={() => (window.history.length > 1 ? router.history.back() : router.navigate({ to: "/progress" }))}
          />
          <h1 className="text-base font-bold tracking-tight">Политика конфиденциальности</h1>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-4 pb-16">
        <PolicyContent />
      </main>
    </div>
  );
}
