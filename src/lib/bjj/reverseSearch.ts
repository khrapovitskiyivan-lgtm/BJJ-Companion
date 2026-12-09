import type { Technique } from "./types";

// Обратный поиск для новичка: «опиши, что со мной случилось» -> кандидаты-техники.
// Работает на существующих данных (group + setup_from + имя/теги), без новых полей и NLP.

// Ветки «найди приём по описанию»: сабмишен, бросок, свип, проход гарда, выход.
export type Scenario = "submission" | "takedown" | "sweep" | "pass" | "escape";
export type Region = "neck" | "arm" | "leg" | "other";

// Классификатор сабмишна по региону атаки. Спец-поля в данных нет - эвристика по
// имени и тегам.
export function submissionRegion(t: Technique): Region {
  const s = `${t.nameRu} ${t.nameEn} ${t.label} ${t.tags.join(" ")}`.toLowerCase();
  if (/пятк|heel|хилхук|колен|kneebar|голеност|ankle|аши|калф|икронож|тохолд|замок стоп|toe|банан|бостонск|бостон краб|ахилл|эстима|электрическ|leg ?lock|леглок|ножн/.test(s)) return "leg";
  if (/рычаг локтя|armbar|кимура|kimura|американ|americana|омоплат|omoplata|моноплат|monoplata|тарикоплат|tarikoplata|чоибар|choi ?bar|кэттл мутилейшн|cattle mutilation|запяст|вристлок|ристлок|wristlock|бицепс|bicep|бейби арм|локтя|ude/.test(s)) return "arm";
  if (/удуш|чок|чоук|choke|треугол|triangle|гильотин|guillotin|петля|loop|анаконд|anaconda|дарс|д'арс|darce|галстук|necktie|эзекил|иезекил|ezekiel|брабо|brabo|солья|solja|распят|crucifix|крестов|collar|коллар|ворот|лапел|clock|часов|бейсбол|baseball|гогоплата|gogoplata|вон флю|фон флю|von flue|gift|гифт|bow|лук|север-юг|north.?south|rnc|сзади|arm.?triangle|арм-треуг/.test(s)) return "neck";
  return "other";
}

export interface ReverseQuery {
  scenario: Scenario;
  region?: Region;        // для submission (по умолчанию шея)
  fromPosition?: number;  // для escape (id позиции, под которой держали)
}

// Кандидаты по описанию. Просто открываем карточки: помогаем найти приём.
// Сортировка по сложности (новичку простое сверху), кап.
export function reverseCandidates(techniques: Technique[], q: ReverseQuery, cap = 8): Technique[] {
  let pool: Technique[];
  if (q.scenario === "submission") {
    const reg = q.region ?? "neck";
    pool = techniques.filter((t) => t.group === "submission" && submissionRegion(t) === reg);
  } else if (q.scenario === "escape") {
    // «держали, не мог выйти» -> выходы из этой позиции
    pool = techniques.filter(
      (t) => t.group === "escape" && (q.fromPosition == null || t.setup_from.includes(q.fromPosition)),
    );
  } else if (q.scenario === "sweep") {
    pool = techniques.filter((t) => t.group === "sweep");
  } else if (q.scenario === "pass") {
    pool = techniques.filter((t) => t.group === "guard_pass");
  } else {
    pool = techniques.filter((t) => t.group === "takedown");
  }
  return pool
    .slice()
    .sort((a, b) => a.difficulty - b.difficulty || a.id - b.id)
    .slice(0, cap);
}
