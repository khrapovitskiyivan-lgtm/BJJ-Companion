import { Link, useRouterState } from "@tanstack/react-router";
import { Compass, Network, List, HelpCircle } from "lucide-react";
import { useProfile } from "@/lib/bjj/store";

// Переключатель внутри раздела «Техники»: Старт (только белый) · Карта · Список · Что если.
// Словарь доступен из кликабельных терминов в тексте и из меню настроек.
export function TechniquesTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { profile, hydrated } = useProfile();
  // «Старт» - дорожная карта для новичка, видна только на белом поясе.
  const showStarter = hydrated && profile.belt === "white";
  return (
    <div className="flex w-full rounded-full border border-border bg-card p-0.5">
      {showStarter && (
        <Tab
          to="/starter"
          active={pathname.startsWith("/starter")}
          icon={<Compass className="h-3.5 w-3.5 shrink-0" />}
          label="Старт"
        />
      )}
      <Tab
        to="/map"
        active={pathname.startsWith("/map")}
        icon={<Network className="h-3.5 w-3.5 shrink-0" />}
        label="Карта"
      />
      <Tab
        to="/library"
        active={pathname.startsWith("/library")}
        icon={<List className="h-3.5 w-3.5 shrink-0" />}
        label="Список"
      />
      <Tab
        to="/situations"
        active={pathname.startsWith("/situations")}
        icon={<HelpCircle className="h-3.5 w-3.5 shrink-0" />}
        label="Что если"
      />
    </div>
  );
}

function Tab({
  to,
  active,
  icon,
  label,
}: {
  to: string;
  active: boolean;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <Link
      to={to}
      className={`flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full px-1.5 py-2.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        active
          ? "bg-primary text-primary-foreground"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}
