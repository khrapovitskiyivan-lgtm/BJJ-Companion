import { createFileRoute, useRouter } from "@tanstack/react-router";
import { AppShell } from "@/components/bjj/AppShell";
import { BackButton, PageHeader } from "@/components/bjj/ui";
import { TECHNIQUES } from "@/lib/bjj/data";
import { inRealTelegram, openTelegramUrl } from "@/lib/telegram";
import {
  Map,
  BookOpen,
  Dumbbell,
  NotebookPen,
  ShieldAlert,
  Swords,
  HelpCircle,
  Users,
  Settings,
  TrendingUp,
} from "lucide-react";

export const Route = createFileRoute("/about")({
  component: AboutPage,
});

function AboutPage() {
  const router = useRouter();
  const total = TECHNIQUES.length;
  return (
    <AppShell>
      <div className="space-y-4">
        <BackButton
          onClick={() => {
            if (window.history.length > 1) router.history.back();
            else void router.navigate({ to: "/progress" });
          }}
        />
        <PageHeader kicker="BJJ Companion" title="Как пользоваться" className="px-1" />

        <Card
          icon={<BookOpen className="h-4 w-4" />}
          title="Библиотека и Словарь"
          text={
            <>
              {total} приёмов и позиций: поиск (в том числе по описанию и сленгу), фильтры по поясу, разделу и Gi/No-Gi, вкладка «Старт» для белого пояса и словарь с подчёркнутыми терминами прямо в тексте. У карточек есть разбор по шагам, ошибки, защита и контры, дриллы и видео из канала{" "}
              <ChannelLink />.
            </>
          }
        />
        <Card
          icon={<Map className="h-4 w-4" />}
          title="Карта"
          text="Вертикальный атлас вокруг выбранной техники: сверху - откуда в неё попадаешь, снизу - куда идти дальше, сабмишены, контры соперника и альтернативы. Есть режим «Обзор» по фазам схватки и кнопка смены стороны."
        />
        <Card
          icon={<HelpCircle className="h-4 w-4" />}
          title="Что если..."
          text="Два режима: «Позиция» («я под маунтом», «соперник взял спину») и «Против приёма» (чем защищаться и как контрить конкретную атаку, плюс предупреждение «когда стучать»). Быстрый разбор перед спаррингом."
        />
        <Card
          icon={<Dumbbell className="h-4 w-4" />}
          title="Отработка"
          text="Генератор собирает план под вас: разминка, техники по поясу и фокусу, заминка. Подбор по профилю или по дневнику — что учите и что давно не повторяли. Готовый план можно запустить: таймер идёт по разделам, за 5 секунд до конца раздела — короткие сигналы, в конце — громкий."
        />
        <Card
          icon={<Swords className="h-4 w-4" />}
          title="Сценарии"
          text="Спарринг из заданной позиции: выберите сценарий, договоритесь с партнёром, запустите таймер на 3 или 5 минут. Звуковые сигналы скажут, когда время на исходе."
        />
        <Card
          icon={<NotebookPen className="h-4 w-4" />}
          title="Дневник"
          text="Отмечайте тренировки: техники, заметки, интенсивность, раунды, самочувствие и травмы. Календарь месяца сверяет факт с вашим планом (частота из профиля): недоборы недель, сверхплановые тренировки и итог месяца."
        />
        <Card
          icon={<TrendingUp className="h-4 w-4" />}
          title="Моя игра"
          text="Прогресс по поясам и разделам, ваш стиль из 10 архетипов, характеристики от отмеченных техник и «Разрыв» — чем то, что вы реально тренируете, отличается от стиля, который выбрали. Тап по кружку профиля открывает лист игрока: пояс, формат, частота, стиль."
        />
        <Card
          icon={<ShieldAlert className="h-4 w-4" />}
          title="Безопасность"
          text="У техник размечен риск травмы и сигнал «когда стучать». Режим «Безопасный» в генераторе исключает сложные и травмоопасные техники. Берегите партнёров: плавность важнее финиша."
        />
        <Card
          icon={<Users className="h-4 w-4" />}
          title="Партнёры по залу"
          text="В разделе «Моя игра» (в Telegram и облачном режиме) можно пригласить партнёра по залу: вы видите недельный статус плана друг друга и можете мягко звать друг друга на ковёр."
        />
        <Card
          icon={<Settings className="h-4 w-4" />}
          title="Синхронизация и данные"
          text="В Telegram прогресс, дневник, заметки и избранное синхронизируются автоматически по аккаунту без отдельного входа. В шестерёнке - режим приватности, экспорт и импорт резервной копии и поддержка проекта."
        />

        <p className="px-1 text-xs leading-relaxed text-muted-foreground">
          База: {total} приёмов и позиций, проверена тренерским аудитом - от базы белого пояса до
          современного но-ги (HQ, K-гард, боди-треугольник, леглоки). Данные о легальности: IBJJF
          Gi/No-Gi, ADCC. Видео-разборы подтягиваются из канала <ChannelLink />.
        </p>
      </div>
    </AppShell>
  );
}

function ChannelLink() {
  const url = "https://t.me/myownbjj";
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        if (inRealTelegram()) {
          e.preventDefault();
          openTelegramUrl(url, { exitFullscreen: true });
        }
      }}
      className="font-medium text-primary hover:underline"
    >
      @myownbjj
    </a>
  );
}

function Card({ icon, title, text }: { icon: React.ReactNode; title: string; text: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
        <span className="text-primary">{icon}</span>
        {title}
      </h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
    </section>
  );
}
