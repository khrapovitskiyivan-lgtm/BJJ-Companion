import { describe, it, expect } from "vitest";
import {
  weekMonday,
  weekReport,
  decide,
  nextQuickLogWeek,
  canSendCatalogVideo,
  canSendCatalogFirstNudge,
  type TgChatRow,
} from "./tgRemind";
import type { DiaryEntry } from "./types";

function entry(date: string): DiaryEntry {
  return { id: date + Math.random(), date, techniqueIds: [1] };
}

// База строки чата: свежая, не замьючена, частота 3, пользователь уже вёл дневник ранее
function row(patch: Partial<TgChatRow> = {}): TgChatRow {
  return {
    tg_user_id: 1,
    frequency: 3,
    week_start: "2026-07-13",
    week_done: 0,
    last_entry: "2026-07-10",
    training_days: null,
    muted: false,
    last_ping: null,
    soft_ping_week: null,
    soft_ping_count: 0,
    paused_until: null,
    updated_at: "2026-07-16T10:00:00+00:00",
    ...patch,
  };
}

// Неделя 13-19 июля 2026 (Пн-Вс)
const MONDAY = "2026-07-13";

describe("decide: пауза", () => {
  it("на паузе (paused_until в будущем) — молчит даже когда план горит", () => {
    // среда 15.07, план горит (0 из 3), но пауза до 30.07
    expect(decide(row({ paused_until: "2026-07-30" }), "2026-07-15", 3, MONDAY)).toEqual({ kind: "none" });
  });
  it("пауза истекла (paused_until в прошлом) — обычная логика (горит)", () => {
    expect(decide(row({ paused_until: "2026-07-14" }), "2026-07-15", 3, MONDAY).kind).toBe("remind");
  });
});

describe("weekMonday / weekReport", () => {
  it("понедельник недели и счётчик тренировочных дней", () => {
    // 16 июля 2026 — четверг
    const now = new Date(2026, 6, 16);
    expect(weekMonday(now).getDate()).toBe(13);
    const r = weekReport([entry("2026-07-13"), entry("2026-07-15"), entry("2026-07-06")], now);
    expect(r.weekStart).toBe("2026-07-13");
    expect(r.weekDone).toBe(2); // прошлая неделя не считается
    expect(r.lastEntry).toBe("2026-07-15");
  });

  it("пустой дневник", () => {
    const r = weekReport([], new Date(2026, 6, 16));
    expect(r.weekDone).toBe(0);
    expect(r.lastEntry).toBeNull();
  });
});

describe("decide: напоминания Пн-Пт", () => {
  it("частота 3, неделя пустая: пн-вт рано, со среды горит", () => {
    expect(decide(row(), "2026-07-13", 1, MONDAY).kind).toBe("soft"); // пн: план не горит -> мягкий нудж
    expect(decide(row(), "2026-07-14", 2, MONDAY).kind).toBe("soft"); // вт: тоже мягкий
    const wed = decide(row(), "2026-07-15", 3, MONDAY); // ср: осталось 3 = need 3
    expect(wed.kind).toBe("remind");
    expect(wed.kind === "remind" && wed.text).toContain("0 из 3");
    expect(wed.kind === "remind" && wed.text).toContain("3 дня");
  });

  it("план добит — молчим; сегодня уже отметился — молчим", () => {
    expect(decide(row({ week_done: 3 }), "2026-07-17", 5, MONDAY).kind).toBe("none");
    expect(decide(row({ last_entry: "2026-07-17" }), "2026-07-17", 5, MONDAY).kind).toBe("none");
  });

  it("частичный прогресс сдвигает точку горения", () => {
    // 1 из 3: need 2 — горит с чт (осталось 2); в ср не горит -> мягкий нудж
    expect(decide(row({ week_done: 1 }), "2026-07-15", 3, MONDAY).kind).toBe("soft");
    expect(decide(row({ week_done: 1 }), "2026-07-16", 4, MONDAY).kind).toBe("remind");
  });

  it("несвежая неделя (приложение не открывали) считается пустой", () => {
    const d = decide(row({ week_start: "2026-07-06", week_done: 3 }), "2026-07-15", 3, MONDAY);
    expect(d.kind).toBe("remind"); // week_done прошлой недели не в счёт
  });
});

describe("decide: суббота и воскресенье", () => {
  it("суббота — всегда тишина", () => {
    expect(decide(row(), "2026-07-18", 6, MONDAY).kind).toBe("none");
    expect(decide(row({ week_done: 3 }), "2026-07-18", 6, MONDAY).kind).toBe("none");
  });

  it("воскресенье: итог недели с призывом открыть «Сегодня»", () => {
    const gold = decide(row({ week_done: 3 }), "2026-07-19", 7, MONDAY);
    expect(gold.kind).toBe("recap");
    expect(gold.kind === "recap" && gold.text).toContain("3 из 3");
    expect(gold.kind === "recap" && gold.text).toContain("Сегодня");
    const soft = decide(row({ week_done: 2 }), "2026-07-19", 7, MONDAY);
    expect(soft.kind === "recap" && soft.text).toContain("2 из 3");
    expect(soft.kind === "recap" && soft.text).toContain("Сегодня");
  });

  it("воскресенье без активности на неделе — молчим", () => {
    expect(decide(row({ week_start: "2026-07-06" }), "2026-07-19", 7, MONDAY).kind).toBe("none");
  });
});

describe("decide: кастомные тренировочные дни", () => {
  // Пн/Ср/Пт (0,2,4), частота 3
  const mwf = { training_days: [0, 2, 4] };

  it("выходной день (вт) — тишина", () => {
    expect(decide(row(mwf), "2026-07-14", 2, MONDAY).kind).toBe("none"); // вт не тренировочный
  });

  it("горит уже в пн: 3 нужно, впереди только ср+пт (2)", () => {
    expect(decide(row(mwf), "2026-07-13", 1, MONDAY).kind).toBe("remind"); // пн, need 3 > after 2
  });

  it("пятница — последний трен. день, вечером тишина", () => {
    expect(decide(row(mwf), "2026-07-17", 5, MONDAY).kind).toBe("none"); // пт: after 0
  });

  it("воскресенье-тренировка: всё равно итог, не напоминание", () => {
    // Пн-Пт + Вс тренировочные, Сб выходной
    const sunTrain = { training_days: [0, 1, 2, 3, 4, 6] };
    expect(decide(row(sunTrain), "2026-07-18", 6, MONDAY).kind).toBe("none"); // сб — выходной
    expect(decide(row({ ...sunTrain, week_done: 2 }), "2026-07-19", 7, MONDAY).kind).toBe("recap"); // вс — итог
  });
});

describe("decide: вечерний soft-пинг", () => {
  it("трен. день, план не горит, недобор -> soft", () => {
    const d = decide(row(), "2026-07-13", 1, MONDAY); // пн, need 3 < after 5
    expect(d.kind).toBe("soft");
    expect(d.kind === "soft" && d.text).toContain("Была тренировка");
  });

  it("второй soft проходит (кап вечерних нуджей = 2)", () => {
    const r = row({ soft_ping_week: MONDAY, soft_ping_count: 1 });
    expect(decide(r, "2026-07-13", 1, MONDAY).kind).toBe("soft");
  });

  it("кап 2/нед: третий вечерний нудж -> тишина", () => {
    const r = row({ soft_ping_week: MONDAY, soft_ping_count: 2 });
    expect(decide(r, "2026-07-13", 1, MONDAY).kind).toBe("none");
  });

  it("кап распространяется и на remind (не только soft)", () => {
    // ср пустой недели: need 3 >= after 3 -> обычно remind, но недельный кап исчерпан
    const r = row({ soft_ping_week: MONDAY, soft_ping_count: 2 });
    expect(decide(r, "2026-07-15", 3, MONDAY).kind).toBe("none");
  });

  it("не пингуем два вечера подряд (минимум через день)", () => {
    const r = row({ last_ping: "2026-07-14" });
    expect(decide(r, "2026-07-15", 3, MONDAY).kind).toBe("none");
    expect(decide(r, "2026-07-16", 4, MONDAY).kind).toBe("remind");
  });

  it("если пользователь ни разу не вёл дневник (last_entry=null) -> тишина", () => {
    expect(decide(row({ last_entry: null }), "2026-07-15", 3, MONDAY).kind).toBe("none");
  });

  it("счётчик прошлой недели не считается (сброс)", () => {
    const r = row({ soft_ping_week: "2026-07-06", soft_ping_count: 5 });
    expect(decide(r, "2026-07-13", 1, MONDAY).kind).toBe("soft");
  });

  it("план горит -> remind важнее soft", () => {
    // ср пустой недели: need 3 >= after 3 -> remind
    expect(decide(row(), "2026-07-15", 3, MONDAY).kind).toBe("remind");
  });

  it("логировал сегодня -> ни soft, ни remind", () => {
    expect(decide(row({ last_entry: "2026-07-13" }), "2026-07-13", 1, MONDAY).kind).toBe("none");
  });

  it("выходной день (кастомные дни) soft не шлёт", () => {
    // Пн/Ср/Пт; вторник не тренировочный
    expect(decide(row({ training_days: [0, 2, 4] }), "2026-07-14", 2, MONDAY).kind).toBe("none");
  });
});

describe("decide: глушители", () => {
  it("muted, нет частоты, уже пинговали сегодня, ушёл 14+ дней", () => {
    expect(decide(row({ muted: true, week_done: 0 }), "2026-07-15", 3, MONDAY).kind).toBe("none");
    expect(decide(row({ frequency: null }), "2026-07-15", 3, MONDAY).kind).toBe("none");
    expect(decide(row({ last_ping: "2026-07-15" }), "2026-07-15", 3, MONDAY).kind).toBe("none");
    expect(decide(row({ updated_at: "2026-06-30T10:00:00+00:00" }), "2026-07-15", 3, MONDAY).kind).toBe("none");
  });
});

describe("nextQuickLogWeek", () => {
  it("та же неделя: инкрементирует week_done", () => {
    expect(nextQuickLogWeek("2026-07-13", 2, "2026-07-15")).toEqual({
      week_start: "2026-07-13",
      week_done: 3,
    });
  });

  it("новая неделя или пустой week_start: сбрасывает счётчик до 1", () => {
    expect(nextQuickLogWeek("2026-07-06", 4, "2026-07-13")).toEqual({
      week_start: "2026-07-13",
      week_done: 1,
    });
    expect(nextQuickLogWeek(null, 3, "2026-07-15")).toEqual({
      week_start: "2026-07-13",
      week_done: 1,
    });
  });

  it("воскресенье относится к понедельнику своей недели", () => {
    expect(nextQuickLogWeek("2026-07-13", 1, "2026-07-19")).toEqual({
      week_start: "2026-07-13",
      week_done: 2,
    });
  });
});

describe("canSendCatalogVideo", () => {
  const baseCatalog = (patch: Partial<TgChatRow> = {}) =>
    row({ last_entry: null, last_ping: null, updated_at: "2026-07-10T10:00:00+00:00", ...patch });

  it("разрешает пуш активному каталогизатору с >= 3 техниками и без last_entry", () => {
    expect(canSendCatalogVideo(baseCatalog(), 5, "2026-07-15")).toBe(true);
  });

  it("молчит, если отмечено меньше 3 техник", () => {
    expect(canSendCatalogVideo(baseCatalog(), 2, "2026-07-15")).toBe(false);
  });

  it("молчит для дневниковых пользователей (их ведёт decide)", () => {
    expect(canSendCatalogVideo(baseCatalog({ last_entry: "2026-07-10" }), 10, "2026-07-15")).toBe(false);
  });

  it("соблюдает muted, паузу и кулдаун 10 дней", () => {
    expect(canSendCatalogVideo(baseCatalog({ muted: true }), 10, "2026-07-15")).toBe(false);
    expect(canSendCatalogVideo(baseCatalog({ paused_until: "2026-07-20" }), 10, "2026-07-15")).toBe(false);
    expect(canSendCatalogVideo(baseCatalog({ last_ping: "2026-07-06" }), 10, "2026-07-15")).toBe(false);
    expect(canSendCatalogVideo(baseCatalog({ last_ping: "2026-07-05" }), 10, "2026-07-15")).toBe(true);
  });

  it("молчит после 45 дней неактивности", () => {
    expect(canSendCatalogVideo(baseCatalog({ updated_at: "2026-05-20T10:00:00+00:00" }), 10, "2026-07-15")).toBe(false);
  });
});

describe("canSendCatalogFirstNudge", () => {
  const baseCatalog = (patch: Partial<TgChatRow> = {}) =>
    row({ last_entry: null, last_ping: null, updated_at: "2026-07-10T10:00:00+00:00", ...patch });

  it("молчит в первые 2 дня после отметки техник", () => {
    expect(canSendCatalogFirstNudge(baseCatalog({ updated_at: "2026-07-14T10:00:00+00:00" }), 1, "2026-07-15")).toBe(false);
    expect(canSendCatalogFirstNudge(baseCatalog({ updated_at: "2026-07-13T10:00:00+00:00" }), 1, "2026-07-15")).toBe(false);
  });

  it("разрешает ровно 1 пуш на 3-30 день при >= 1 технике и last_ping === null", () => {
    expect(canSendCatalogFirstNudge(baseCatalog({ updated_at: "2026-07-11T10:00:00+00:00" }), 1, "2026-07-15")).toBe(true);
    expect(canSendCatalogFirstNudge(baseCatalog({ updated_at: "2026-06-20T10:00:00+00:00" }), 3, "2026-07-15")).toBe(true);
  });

  it("молчит, если уже был любой пуш, есть запись, пауза, mute, 0 техник или >30 дней", () => {
    expect(canSendCatalogFirstNudge(baseCatalog({ last_ping: "2026-07-01" }), 2, "2026-07-15")).toBe(false);
    expect(canSendCatalogFirstNudge(baseCatalog({ last_entry: "2026-07-10" }), 2, "2026-07-15")).toBe(false);
    expect(canSendCatalogFirstNudge(baseCatalog({ muted: true }), 2, "2026-07-15")).toBe(false);
    expect(canSendCatalogFirstNudge(baseCatalog({ paused_until: "2026-07-20" }), 2, "2026-07-15")).toBe(false);
    expect(canSendCatalogFirstNudge(baseCatalog(), 0, "2026-07-15")).toBe(false);
    expect(canSendCatalogFirstNudge(baseCatalog({ updated_at: "2026-06-01T10:00:00+00:00" }), 2, "2026-07-15")).toBe(false);
  });
});
