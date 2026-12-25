import { describe, it, expect } from "vitest";
import { buildTargets, defaultTargets, findMatches } from "./glossaryMatch";
import { shortSnippet } from "./data";
import type { GlossaryTerm } from "./glossary";

const GLOSS: GlossaryTerm[] = [
  { term: "Гард", category: "positions", definition: "d" },
  { term: "Закрытый гард", category: "positions", definition: "d" },
  { term: "Давление", category: "principles", definition: "d" },
  { term: "Угол", category: "principles", definition: "d", stems: ["угол", "угл"] },
  { term: "Свип", category: "movement", definition: "d" },
];
const TECHS = [
  { id: 71, nameRu: "Флауэр свип" },
  { id: 100, nameRu: "Треугольник" },
];
const T = buildTargets(GLOSS, TECHS);

function texts(text: string, opts?: Parameters<typeof findMatches>[2]) {
  return findMatches(text, T, opts).map((m) => m.text);
}

describe("findMatches: склонения одиночных терминов", () => {
  it("гарде -> Гард", () => {
    const m = findMatches("работа в гарде важна", T);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ text: "гарде", kind: "glossary" });
    expect(m[0].term?.term).toBe("Гард");
  });
  it("давления -> Давление", () => {
    expect(texts("тут давления много")).toEqual(["давления"]);
  });
  it("свипы -> Свип", () => {
    expect(texts("делаем свипы")).toEqual(["свипы"]);
  });
});

describe("findMatches: беглый гласный через stems", () => {
  it("угол (именительный)", () => expect(texts("хороший угол атаки")).toEqual(["угол"]));
  it("угла (родительный)", () => expect(texts("из-за угла проще")).toEqual(["угла"]));
});

describe("findMatches: границы слова", () => {
  it("гард НЕ ловится внутри гардероб", () => {
    expect(findMatches("шкаф гардероб", T)).toHaveLength(0);
  });
  it("матч в начале и после запятой", () => {
    expect(texts("Гард, потом свип")).toEqual(["Гард", "свип"]);
  });
});

describe("findMatches: longest-first и перекрытия", () => {
  it("закрытого гарда -> целиком Закрытый гард, не Гард", () => {
    const m = findMatches("из закрытого гарда", T);
    expect(m).toHaveLength(1);
    expect(m[0].term?.term).toBe("Закрытый гард");
    expect(m[0].text).toBe("закрытого гарда");
  });
});

describe("findMatches: первое вхождение на термин", () => {
  it("два гарда -> один матч", () => {
    expect(texts("гард и ещё раз гард")).toEqual(["гард"]);
  });
  it("seen переносится между вызовами (per-block)", () => {
    const seen = new Set<string>();
    expect(texts("первый гард", { seen })).toEqual(["гард"]);
    expect(texts("второй гард", { seen })).toEqual([]);
  });
});

describe("findMatches: техника vs концепт", () => {
  it("флауэр свип -> техника (longest-first над Свип)", () => {
    const m = findMatches("покажи флауэр свип сейчас", T);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ kind: "technique", techId: 71 });
    expect(m[0].text).toBe("флауэр свип");
  });
  it("excludeTechId убирает матч своей техники", () => {
    const m = findMatches("флауэр свип", T, { excludeTechId: 71 });
    expect(m.every((x) => x.techId !== 71)).toBe(true);
  });
});

describe("defaultTargets: единый глоссарий на реальной базе", () => {
  it("подсвечивает новые каноничные термины и их склонения (рамку, хуками, 4/11, халф гарда)", () => {
    const real = defaultTargets();
    const m = findMatches("Поставь рамку, зацепи хуками, выйди из халф гарда в 4/11", real);
    const matchedTexts = m.map((x) => x.text.toLowerCase());
    expect(matchedTexts).toContain("рамку");
    expect(matchedTexts).toContain("хуками");
    expect(matchedTexts).toContain("халф гарда");
    expect(matchedTexts).toContain("4/11");
  });

  it("короткий термин «ги» не срабатывает внутри слова «гибкость»", () => {
    const real = defaultTargets();
    const m = findMatches("Требует гибкость в но-ги", real);
    expect(m.some((x) => x.text.toLowerCase().startsWith("гиб"))).toBe(false);
    expect(m.some((x) => x.text.toLowerCase() === "но-ги")).toBe(true);
  });

  it("при совпадении названия техники и термина словаря всегда выбирает словарь", () => {
    const real = defaultTargets();
    const m = findMatches("с коленным щитом, удерживай коленный щит", real);
    expect(m.length).toBe(1);
    expect(m[0]).toMatchObject({ kind: "glossary" });
    expect(m[0].term?.term).toBe("Коленный щит");
  });

  it("равная длина в buildTargets отдаёт приоритет словарю перед техникой", () => {
    const targets = buildTargets(
      [{ term: "Коленный щит", category: "positions", definition: "d" }],
      [{ id: 381, nameRu: "Коленный щит" }],
    );
    const m = findMatches("работа с коленным щитом", targets);
    expect(m).toHaveLength(1);
    expect(m[0].kind).toBe("glossary");
  });
});

describe("shortSnippet", () => {
  it("оставляет 1-2 полных предложения в пределах лимита", () => {
    const text = "Первое предложение. Второе предложение. Третье очень длинное предложение.";
    expect(shortSnippet(text, 45)).toBe("Первое предложение. Второе предложение.");
  });

  it("обрезает слишком длинное первое предложение по границе слова", () => {
    const text = "Очень длинное описание техники без точки которое не помещается целиком в лимит";
    const s = shortSnippet(text, 35);
    expect(s.endsWith("…")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(36);
  });
});
