import type { Champion } from "./draft";

// 조합 분석용 분류. 스킬 구조를 기준으로 직접 정리한 참고 분류이며 통계가 아닙니다.
// 아이템 선택에 따라 실제 피해 유형은 달라질 수 있습니다.

/** 주로 마법 피해를 주는 챔피언 */
const MAGIC = new Set([
  "Galio", "Gragas", "Gwen", "Nami", "Neeko", "Nidalee", "Nunu", "Diana",
  "Ryze", "Rakan", "Rammus", "Lux", "Rumble", "Renata", "Leona", "Rell",
  "Locke", "Lulu", "Leblanc", "Lissandra", "Lillia", "Maokai", "Malzahar",
  "Malphite", "Mel", "Mordekaiser", "Morgana", "Milio", "Bard", "Veigar",
  "Vex", "Velkoz", "Braum", "Brand", "Vladimir", "Blitzcrank", "Viktor",
  "Sylas", "Seraphine", "Sejuani", "Sona", "Soraka", "Swain", "Singed",
  "Syndra", "Thresh", "Ahri", "Amumu", "AurelionSol", "Ivern", "Azir",
  "Akali", "Annie", "Anivia", "Alistar", "Ekko", "Elise", "Aurora",
  "Orianna", "Yuumi", "Evelynn", "Zyra", "Zac", "Janna", "Xerath", "Zoe",
  "Ziggs", "Zilean", "Chogath", "Karma", "Kassadin", "Karthus",
  "Cassiopeia", "Katarina", "Kennen", "Kayle", "Taric", "Taliyah",
  "TahmKench", "TwistedFate", "Teemo", "Fiddlesticks", "Fizz",
  "Heimerdinger", "Hwei", "Nautilus",
]);

/** 물리와 마법 피해를 함께 주는 챔피언 */
const MIXED = new Set([
  "Shaco", "Shen", "DrMundo", "Ornn", "Skarner", "Udyr", "Volibear",
  "Shyvana", "Warwick", "Kaisa", "KogMaw", "Corki", "Jax", "Yone",
]);

/** 먼저 싸움을 열 수 있는 진입 수단을 가진 챔피언 */
const ENGAGE = new Set([
  "Malphite", "Amumu", "Sejuani", "Zac", "JarvanIV", "Leona", "Nautilus",
  "Rell", "Rakan", "Alistar", "Ornn", "Sion", "Maokai", "Hecarim",
  "Nocturne", "Vi", "MonkeyKing", "Diana", "Kennen", "Gnar", "Galio",
  "Lissandra", "Annie", "Neeko", "Skarner", "Rammus", "Nunu", "Gragas",
  "Kled", "Camille", "Blitzcrank", "Thresh", "Pyke", "Ashe", "Varus",
  "Sett", "KSante", "Volibear", "Yone", "Fiddlesticks", "Shen", "XinZhao",
  "LeeSin", "Ambessa", "Irelia", "Briar", "Azir", "Seraphine", "Sona",
]);

/** 스킬 설명에 키워드가 드러나지 않지만 확정 군중 제어를 가진 챔피언 */
const EXTRA_CC = new Set([
  "Thresh", "Ahri", "Varus", "Sylas", "Orianna", "Soraka", "Jinx",
  "Caitlyn", "TwistedFate", "Azir", "Urgot", "Hwei", "Shyvana", "Tristana",
  "Yuumi", "Trundle", "Ziggs", "Rengar", "Kalista",
]);
const CC_KEYWORDS =
  /기절|속박|공중|띄|제압|도발|공포|매혹|수면|잠들|끌어당|끌어|밀쳐|변이|석화/;

export type DamageType = "physical" | "magic" | "mixed";

export function damageType(champion: Champion): DamageType {
  if (MAGIC.has(champion.id)) return "magic";
  if (MIXED.has(champion.id)) return "mixed";
  return "physical";
}

export function hasCrowdControl(champion: Champion) {
  return (
    EXTRA_CC.has(champion.id) ||
    CC_KEYWORDS.test(
      [champion.passive, ...champion.spells].map((s) => s.description).join(" "),
    )
  );
}

export const canEngage = (champion: Champion) => ENGAGE.has(champion.id);
export const isFrontline = (champion: Champion) =>
  champion.tags.includes("Tank");

export interface CompositionReport {
  size: number;
  /** 혼합 피해 챔피언은 양쪽에 0.5씩 반영합니다. */
  physical: number;
  magic: number;
  crowdControl: Champion[];
  engage: Champion[];
  frontline: Champion[];
  strengths: string[];
  cautions: string[];
}

export function analyzeComposition(team: Champion[]): CompositionReport {
  let physical = 0;
  let magic = 0;
  for (const c of team) {
    const type = damageType(c);
    if (type === "physical") physical += 1;
    else if (type === "magic") magic += 1;
    else {
      physical += 0.5;
      magic += 0.5;
    }
  }
  const crowdControl = team.filter(hasCrowdControl);
  const engage = team.filter(canEngage);
  const frontline = team.filter(isFrontline);
  const strengths: string[] = [];
  const cautions: string[] = [];
  const size = team.length;
  if (size >= 3) {
    // 한쪽 피해가 80% 이상일 때만 치우쳤다고 봅니다 (5명 기준 4명 이상).
    const lopsided = size * 0.8;
    if (physical >= lopsided)
      cautions.push(
        "물리 피해에 치우쳐 있어요. 상대가 방어력 아이템만으로 대응하기 쉬워요.",
      );
    else if (magic >= lopsided)
      cautions.push(
        "마법 피해에 치우쳐 있어요. 상대가 마법 저항력 아이템만으로 대응하기 쉬워요.",
      );
    else
      strengths.push(
        "물리·마법 피해가 섞여 있어 상대의 방어 아이템 선택을 어렵게 해요.",
      );
    if (engage.length >= 2)
      strengths.push(
        `진입 수단(${engage.map((c) => c.name).join(", ")})이 여럿이라 원하는 타이밍에 싸움을 열 수 있어요.`,
      );
    else if (!engage.length)
      cautions.push(
        "먼저 싸움을 여는 수단이 부족해요. 시야를 잡고 상대의 진입을 받아치는 운영이 필요해요.",
      );
    if (!frontline.length)
      cautions.push(
        "앞에서 버텨줄 탱커가 없어요. 딜러의 위치 선정과 짧은 교전이 중요해요.",
      );
    else if (frontline.length >= 2)
      strengths.push("전방이 두터워 딜러가 안전하게 피해를 넣을 수 있어요.");
    if (crowdControl.length >= size - 1)
      strengths.push(
        "군중 제어가 풍부해 한 명을 묶어 집중 공략하기 좋아요.",
      );
    else if (crowdControl.length <= 1)
      cautions.push(
        "군중 제어가 부족해요. 기동력이 좋은 상대를 붙잡기 어려울 수 있어요.",
      );
  }
  return {
    size,
    physical,
    magic,
    crowdControl,
    engage,
    frontline,
    strengths,
    cautions,
  };
}
