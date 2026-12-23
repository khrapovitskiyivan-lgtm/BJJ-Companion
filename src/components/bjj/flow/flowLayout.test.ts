import { describe, it, expect } from "vitest";
import { TECHNIQUES, TECH_BY_ID } from "../../../lib/bjj/data";
import { buildOverviewPhases, collectZones } from "./flowLayout";

describe("flowLayout (native vertical atlas)", () => {
  it(`collectZones не допускает дублей техник между зонами ни для одной из ${TECHNIQUES.length} карточек`, () => {
    for (const tech of TECHNIQUES) {
      const z = collectZones(tech);
      const all = [...z.up, ...z.down, ...z.subs, ...z.counters, ...z.alts].map((t) => t.id);
      expect(new Set(all).size).toBe(all.length);
      expect(all.includes(tech.id)).toBe(false);
    }
  });

  it("collectZones включает контры для атакующих техник (Нислайс id 90)", () => {
    const kneeSlice = TECH_BY_ID[90];
    expect(kneeSlice).toBeDefined();
    const z = collectZones(kneeSlice);
    expect(z.counters.length).toBeGreaterThan(0);
  });

  it("onlyMyProgress оставляет только изученные, в процессе и избранные", () => {
    const side = TECH_BY_ID[14];
    expect(side).toBeDefined();
    const z = collectZones(side, {
      onlyMyProgress: true,
      progress: { 16: "done", 24: "in_progress" },
      favorites: { 17: true },
    });
    const allIds = [...z.up, ...z.down, ...z.subs, ...z.counters, ...z.alts].map((t) => t.id);
    for (const id of allIds) {
      expect([16, 24, 17]).toContain(id);
    }
  });

  it("buildOverviewPhases возвращает 4 валидные фазы с прогрессом", () => {
    const phases = buildOverviewPhases({ 1: "done", 14: "done" }, { 14: true });
    expect(phases).toHaveLength(4);
    expect(phases.reduce((s, p) => s + p.items.length, 0)).toBeGreaterThanOrEqual(12);
    const sideItem = phases.flatMap((p) => p.items).find((x) => x.tech.id === 14);
    expect(sideItem?.done).toBeGreaterThanOrEqual(1);
    expect(sideItem?.hasFav).toBe(true);
  });
});
