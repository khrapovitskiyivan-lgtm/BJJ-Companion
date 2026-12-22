import { createFileRoute, redirect } from "@tanstack/react-router";
import { TECH_BY_ID } from "@/lib/bjj/data";
import { setPendingInvite } from "@/lib/bjj/partners";
import { markDeepLinkTech, techniqueFromStartParam } from "@/lib/bjj/share";

// Главный экран - Прогресс (с сохранением диплинков ?startapp= из веба/PWA).
export const Route = createFileRoute("/")({
  beforeLoad: ({ location }) => {
    const raw = new URLSearchParams(location.searchStr).get("startapp");
    if (raw) {
      const id = techniqueFromStartParam(raw);
      if (id !== null && TECH_BY_ID[id]) {
        if (typeof window !== "undefined") markDeepLinkTech(TECH_BY_ID[id].id);
        throw redirect({ to: "/technique/$id", params: { id: String(TECH_BY_ID[id].id) } });
      }
      if (/^[A-Z0-9]{8}$/.test(raw) && typeof window !== "undefined") {
        setPendingInvite(raw);
      }
    }
    throw redirect({ to: "/progress" });
  },
});
