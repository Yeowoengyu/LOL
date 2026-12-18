import { PLAYSTYLES } from "../data/playstyles";
import { PROFILES } from "../data/profiles";
import type { Timing } from "../data/profiles";
import {
  canEngage,
  damageType,
  hasCrowdControl,
  isFrontline,
} from "./composition";
import type { Champion } from "./draft";

// 프로필·대응 방향 안내. 스킬 구조 기준의 참고 정보이며 통계가 아닙니다.
// 아이템은 패치마다 이름과 효과가 바뀔 수 있어 종류만 안내합니다.

export const TIMING_NAMES: Record<Timing, string> = {
  E: "초반",
  M: "중반",
  L: "후반",
};
const TIMING_RANK: Record<Timing, number> = { E: 0, M: 1, L: 2 };

export function profileFor(champion: Champion) {
  const profile = PROFILES[champion.id];
  if (!profile) return undefined;
  const [timing, strength, weakness] = profile;
  return { timing, timingName: TIMING_NAMES[timing], strength, weakness };
}

/** 픽 전에 보여 주는 챔피언 플레이 가이드. */
export function playstyleFor(champion: Champion) {
  const entry = PLAYSTYLES[champion.id];
  if (!entry) return undefined;
  const [role, play, tip, pickWhen] = entry;
  return { role, play, tip, pickWhen };
}

const DAMAGE_NAMES ={ physical: "물리", magic: "마법", mixed: "혼합" } as const;

/** 챔피언이 조합에 더하는 요소를 짧은 꼬리표로 정리합니다. */
export function traitsOf(champion: Champion) {
  const traits = [`${DAMAGE_NAMES[damageType(champion)]} 피해`];
  if (hasCrowdControl(champion)) traits.push("군중 제어");
  if (canEngage(champion)) traits.push("진입");
  if (isFrontline(champion)) traits.push("전방 탱커");
  return traits;
}

const HEALING = new Set([
  "Aatrox", "Briar", "DrMundo", "Soraka", "Sona", "Nami", "Yuumi", "Swain",
  "Sylas", "Vladimir", "Warwick", "Fiora", "Illaoi", "Olaf", "Senna",
  "Seraphine", "Zac", "Nilah", "Kayn", "Trundle", "Volibear", "Milio",
  "Taric", "Belveth", "Renekton", "Viego", "Nasus",
]);
const SHIELDING = new Set([
  "Lulu", "Janna", "Karma", "Ivern", "Seraphine", "Sona", "Milio", "Shen",
  "Orianna", "Renata", "Rakan", "Taric",
]);
const STEALTH = new Set([
  "Akali", "Evelynn", "Khazix", "Rengar", "Shaco", "Twitch", "Talon",
  "Pyke", "Teemo", "Vayne", "MonkeyKing", "Aurora", "Viego", "Qiyana",
]);
const LOCKDOWN = new Set([
  "Malzahar", "Warwick", "Skarner", "Mordekaiser", "Vi", "Lissandra",
  "Camille", "Urgot",
]);

export interface Advice {
  label: string;
  text: string;
}

/** 이 챔피언을 상대할 때의 아이템·운영 방향 */
export function responseAdvice(enemy: Champion): Advice[] {
  const advice: Advice[] = [];
  const type = damageType(enemy);
  advice.push(
    type === "physical"
      ? {
          label: "방어력",
          text: `${enemy.name}의 피해는 대부분 물리 피해예요. 방어력 아이템과 방어력 룬이 효과적이에요.`,
        }
      : type === "magic"
        ? {
            label: "마법 저항력",
            text: `${enemy.name}의 피해는 대부분 마법 피해예요. 마법 저항력 아이템을 일찍 섞으면 교환이 편해져요.`,
          }
        : {
            label: "혼합 방어",
            text: `${enemy.name}은(는) 물리와 마법 피해를 함께 줘요. 한쪽 방어만 올리기보다 체력을 함께 챙기세요.`,
          },
  );
  if (HEALING.has(enemy.id))
    advice.push({
      label: "치유 감소",
      text: "회복량이 높은 챔피언이에요. 치유 감소 효과가 있는 아이템을 팀에서 한두 명은 갖추세요.",
    });
  if (SHIELDING.has(enemy.id))
    advice.push({
      label: "보호막 대응",
      text: "보호막을 자주 써요. 보호막이 빠진 직후에 교환하거나 보호막 감소 효과 아이템을 고려하세요.",
    });
  if (STEALTH.has(enemy.id))
    advice.push({
      label: "시야",
      text: "은신이나 위장을 써요. 제어 와드와 탐지 장신구로 진입 경로를 미리 밝혀 두세요.",
    });
  if (LOCKDOWN.has(enemy.id))
    advice.push({
      label: "군중 제어 해제",
      text: "한 명을 확실히 묶는 스킬이 있어요. 딜러는 군중 제어를 푸는 아이템이나 정화 주문을 고려하세요.",
    });
  else if (hasCrowdControl(enemy))
    advice.push({
      label: "강인함",
      text: "군중 제어가 있어요. 강인함을 올리는 신발이나 룬이 묶이는 시간을 줄여 줘요.",
    });
  if (isFrontline(enemy))
    advice.push({
      label: "탱커 대응",
      text: "단단한 챔피언이에요. 체력 비례 피해나 방어력·마법 저항력 관통 아이템이 있어야 녹일 수 있어요.",
    });
  if (enemy.tags.includes("Assassin"))
    advice.push({
      label: "암살 대비",
      text: "한 명을 순식간에 노려요. 딜러는 생존 아이템을 하나 섞고, 혼자 다니지 말고 아군 곁에 서세요.",
    });
  if (enemy.tags[0] === "Marksman")
    advice.push({
      label: "평타 견제",
      text: "평타 위주로 피해를 넣어요. 붙을 수 있다면 빠르게 물고, 탱커는 공격 속도를 낮추는 방어 아이템이 좋아요.",
    });
  return advice;
}

/** 두 챔피언의 강한 시점을 비교한 경기 흐름 안내 */
export function phasePlan(own: Champion, enemy: Champion) {
  const mine = profileFor(own);
  const theirs = profileFor(enemy);
  if (!mine || !theirs) return undefined;
  const diff = TIMING_RANK[mine.timing] - TIMING_RANK[theirs.timing];
  if (diff < 0)
    return `${own.name}은(는) ${mine.timingName}에, ${enemy.name}은(는) ${theirs.timingName}에 강해요. 먼저 강해지는 쪽이니 라인전과 초반 오브젝트에서 격차를 벌리고, 상대가 성장하기 전에 경기를 굴리세요.`;
  if (diff > 0)
    return `${enemy.name}은(는) ${theirs.timingName}에, ${own.name}은(는) ${mine.timingName}에 강해요. 상대가 먼저 강해지니 무리한 교환을 피하고 미니언과 경험치를 챙기며 내 시간이 올 때까지 버티세요.`;
  return `두 챔피언 모두 ${mine.timingName}에 힘이 실려요. 같은 시점에 강해지므로 핵심 스킬 교환과 정글 개입, 먼저 합류하는 쪽이 승부를 갈라요.`;
}
