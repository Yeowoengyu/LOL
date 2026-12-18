import { PART1 } from "./playstyles/part1";
import { PART2 } from "./playstyles/part2";
import { PART3 } from "./playstyles/part3";
import { PART4 } from "./playstyles/part4";

// 챔피언별 플레이 가이드: [역할, 플레이 방법, 핵심 스킬 활용, 이런 때 고르면 좋아요]
// Riot Data Dragon의 공식 스킬 설명을 바탕으로 직접 작성한 참고 정보이며 통계가 아닙니다.
export type Playstyle = [
  role: string,
  play: string,
  tip: string,
  pickWhen: string,
];
export const PLAYSTYLES: Record<string, Playstyle> = {
  ...PART1,
  ...PART2,
  ...PART3,
  ...PART4,
};
