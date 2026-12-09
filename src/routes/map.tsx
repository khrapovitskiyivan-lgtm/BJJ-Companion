import { useCallback } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AppShell } from "@/components/bjj/AppShell";
import { TechniqueAtlas, type AtlasMode } from "@/components/bjj/flow/TechniqueAtlas";
import { TechniquesTabs } from "@/components/bjj/TechniquesTabs";
import { PageHeader } from "@/components/bjj/ui";

interface MapSearch {
  t?: number;
  mode?: AtlasMode;
}

export const Route = createFileRoute("/map")({
  validateSearch: (search: Record<string, unknown>): MapSearch => {
    const rawT = Number(search.t);
    const t = Number.isInteger(rawT) && rawT > 0 ? rawT : undefined;
    const mode = search.mode === "overview" || search.mode === "chain" ? search.mode : undefined;
    return { t, mode };
  },
  component: MapPage,
});

function MapPage() {
  const { t, mode } = Route.useSearch();
  const navigate = useNavigate({ from: "/map" });

  const handleUrlSync = useCallback(
    (next: MapSearch) => {
      if (next.t === t && next.mode === mode) return;
      void navigate({
        search: (prev) => ({ ...prev, t: next.t, mode: next.mode }),
        replace: true,
      });
    },
    [navigate, t, mode],
  );

  return (
    <AppShell>
      <div className="space-y-3">
        <PageHeader kicker="Технический атлас" title="Карта обучения" />
        <TechniquesTabs />
        <TechniqueAtlas initialFocusId={t} initialMode={mode} onUrlSync={handleUrlSync} />
      </div>
    </AppShell>
  );
}
