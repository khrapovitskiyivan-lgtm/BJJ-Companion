import { describe, it, expect } from "vitest";
import { TECHNIQUES, TECH_BY_ID } from "../../../lib/bjj/data";
import { layoutFlow, layoutOverview, NODE_W, ZONE_CAP } from "./flowLayout";

describe("flowLayout (mobile 2-column)", () => {
  it("ширина раскладки всех 346 техник не превышает 320px (влазит в 375px экран)", () => {
    for (const tech of TECHNIQUES) {
      const { nodes } = layoutFlow(tech);
      const techNodes = nodes.filter((n) => n.type === "tech");
      let minX = Infinity;
      let maxX = -Infinity;
      for (const n of techNodes) {
        const w = n.width ?? NODE_W;
        if (n.position.x < minX) minX = n.position.x;
        if (n.position.x + w > maxX) maxX = n.position.x + w;
      }
      expect(maxX - minX).toBeLessThanOrEqual(320);
    }
  });

  it("включает зону Контр (counters) для атакующих техник вроде Нислайса (90)", () => {
    const kneeSlice = TECH_BY_ID[90];
    expect(kneeSlice).toBeDefined();
    const res = layoutFlow(kneeSlice);
    expect(res.zones.counters.length).toBeGreaterThan(0);
    expect(res.edges.some((e) => e.data?.kind === "counter")).toBe(true);
  });

  it("сворачивает длинные зоны до ZONE_CAP (4) и добавляет узел +Ещё, а при раскрытии показывает все", () => {
    // Закрытый гард (1) или Сайд контроль (14) имеют > 4 исходящих
    const sideTop = TECH_BY_ID[14];
    expect(sideTop).toBeDefined();
    const collapsed = layoutFlow(sideTop);
    const hasMore = collapsed.nodes.some((n) => n.type === "more");
    expect(hasMore).toBe(true);
    const downCountCollapsed = collapsed.nodes.filter(
      (n) => n.type === "tech" && (n.data as { zone?: string }).zone === "down",
    ).length;
    if (collapsed.zones.down.length > ZONE_CAP) {
      expect(downCountCollapsed).toBe(ZONE_CAP);
      const expanded = layoutFlow(sideTop, { expandedZones: new Set(["down"]) });
      const downCountExpanded = expanded.nodes.filter(
        (n) => n.type === "tech" && (n.data as { zone?: string }).zone === "down",
      ).length;
      expect(downCountExpanded).toBe(collapsed.zones.down.length);
    }
  });

  it("режим Обзор строит компактную 2-колоночную карту позиций шириной <= 320px", () => {
    const ov = layoutOverview({ 1: "done", 14: "done" }, { 14: true });
    const posNodes = ov.nodes.filter((n) => n.type === "overview");
    expect(posNodes.length).toBeGreaterThanOrEqual(10);
    let minX = Infinity;
    let maxX = -Infinity;
    for (const n of posNodes) {
      const w = n.width ?? NODE_W;
      if (n.position.x < minX) minX = n.position.x;
      if (n.position.x + w > maxX) maxX = n.position.x + w;
    }
    expect(maxX - minX).toBeLessThanOrEqual(320);
  });
});
