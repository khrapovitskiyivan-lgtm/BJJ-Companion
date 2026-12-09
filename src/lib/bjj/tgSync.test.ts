import { describe, it, expect } from "vitest";
import {
  sanitizeProgress,
  sanitizeNotes,
  sanitizeFavorites,
  sanitizeDiary,
  sanitizeProfile,
  mergeProgress,
  mergeDiary,
  mergeProfile,
} from "./tgSync";
import type { DiaryEntry, StyleProfile } from "./types";

describe("tgSync sanitize", () => {
  it("sanitizeProgress оставляет только валидные id и статусы", () => {
    expect(
      sanitizeProgress({ "1": "done", "2": "in_progress", bad: "done", "-5": "done", "3": "hacked" }),
    ).toEqual({ 1: "done", 2: "in_progress" });
  });

  it("sanitizeNotes и sanitizeFavorites фильтруют мусор", () => {
    expect(sanitizeNotes({ "10": "держи локоть", "11": "   ", bad: "x" })).toEqual({ 10: "держи локоть" });
    expect(sanitizeFavorites({ "10": true, "11": false, bad: true })).toEqual({ 10: true });
  });

  it("sanitizeDiary проверяет формат даты и дедуплицирует id", () => {
    const out = sanitizeDiary([
      { id: "a", date: "2026-12-01", techniqueIds: [1, 2, -1], rounds: 5, caughtBy: [30] },
      { id: "a", date: "2026-12-02", techniqueIds: [3] }, // дубль id
      { id: "b", date: "bad-date", techniqueIds: [1] }, // плохая дата
      { id: "c", date: "2026-12-05", techniqueIds: [90], struggle: "grip" },
    ]);
    expect(out.map((e) => e.id)).toEqual(["c", "a"]);
    expect(out[1].techniqueIds).toEqual([1, 2]);
    expect(out[1].caughtBy).toEqual([30]);
    expect(out[0].struggle).toBe("grip");
  });

  it("sanitizeProfile отсекает неизвестные значения", () => {
    expect(
      sanitizeProfile({ belt: "blue", gi: true, noGi: false, goal: "hobby", frequency: 3, trainingDays: [0, 2, 4, 9] }),
    ).toEqual({ belt: "blue", gi: true, noGi: false, goal: "hobby", frequency: 3, trainingDays: [0, 2, 4] });
  });
});

describe("tgSync merge", () => {
  it("mergeProgress отдаёт приоритет локальным статусам", () => {
    expect(mergeProgress({ 1: "in_progress", 2: "done" }, { 1: "done", 3: "in_progress" })).toEqual({
      1: "done",
      2: "done",
      3: "in_progress",
    });
  });

  it("mergeDiary объединяет по id, локальная запись главнее, сортировка по убыванию даты", () => {
    const remote: DiaryEntry[] = [
      { id: "1", date: "2026-12-01", techniqueIds: [1], note: "old" },
      { id: "2", date: "2026-12-03", techniqueIds: [2] },
    ];
    const local: DiaryEntry[] = [
      { id: "1", date: "2026-12-01", techniqueIds: [1], note: "new" },
      { id: "3", date: "2026-12-05", techniqueIds: [3] },
    ];
    const merged = mergeDiary(remote, local);
    expect(merged.map((e) => e.id)).toEqual(["3", "2", "1"]);
    expect(merged[2].note).toBe("new");
  });

  it("mergeProfile восстанавливает облачный профиль, если локальный онбординг не пройден", () => {
    const local: StyleProfile = {
      belt: "white",
      gi: true,
      noGi: true,
      theme: "light",
      locale: "ru",
      onboardingDone: false,
    };
    const merged = mergeProfile({ belt: "purple", onboardingDone: true, goal: "competition", frequency: 4 }, local);
    expect(merged.belt).toBe("purple");
    expect(merged.onboardingDone).toBe(true);
    expect(merged.goal).toBe("competition");
    expect(merged.frequency).toBe(4);
  });

  it("mergeProfile не затирает уже настроенный локальный профиль", () => {
    const local: StyleProfile = {
      belt: "blue",
      gi: true,
      noGi: false,
      theme: "dark",
      locale: "ru",
      onboardingDone: true,
      goal: "hobby",
    };
    const merged = mergeProfile({ belt: "white", onboardingDone: true, goal: "competition", frequency: 3 }, local);
    expect(merged.belt).toBe("blue");
    expect(merged.goal).toBe("hobby");
    expect(merged.frequency).toBe(3); // дополнено отсутствующее поле
  });
});
