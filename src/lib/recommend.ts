import {
  COUNTERS as BASE_COUNTERS,
  SYNERGIES,
  THREATS,
} from "../data/strategy";
import type { Counter } from "../data/strategy";
import { EXTRA_COUNTERS, EXTRA_THREATS } from "../data/guides";
import { MATCHUP_TIPS } from "../data/matchupTips";
import { canEngage, damageType } from "./composition";
import {
  nextRole,
  otherTeam,
  ROLE_NAMES,
  teamSelections,
  TURNS,
} from "./draft";
import type { Champion, Draft, Role, Team } from "./draft";

// 직접 작성한 세부 상대법(strategy.ts)을 우선하고, 나머지는 guides.ts의 카운터 후보로 채웁니다.
export const ALL_COUNTERS: Counter[] = [
  ...BASE_COUNTERS,
  ...EXTRA_COUNTERS.filter(
    ([pick, enemy]) =>
      !BASE_COUNTERS.some((c) => c.pick === pick && c.enemy === enemy),
  ).map(([pick, enemy, reason]) => ({
    pick,
    enemy,
    reason,
    tips: MATCHUP_TIPS[`${pick}>${enemy}`] ?? [],
  })),
];
const COUNTERS = ALL_COUNTERS;
const SLOT_INDEX = { Q: 0, W: 1, E: 2, R: 3 } as const;

export function threatFor(champion: Champion) {
  const base = THREATS[champion.id];
  if (base) return base;
  const extra = EXTRA_THREATS[champion.id];
  if (!extra) return undefined;
  const [slot, advice, fight] = extra;
  const skill =
    slot === "P" ? champion.passive : champion.spells[SLOT_INDEX[slot]];
  return {
    key: `${slot === "P" ? "패시브" : slot} · ${skill.name}`,
    advice,
    fight,
  };
}

/** 이 챔피언을 상대로 고려할 수 있는 픽 */
export function countersTo(enemyId: string) {
  return COUNTERS.filter((c) => c.enemy === enemyId);
}

/** 이 챔피언이 까다로워하는 상대 */
export function counteredBy(ownId: string) {
  return countersTo(ownId);
}

export interface Recommendation {
  champion: Champion;
  reasons: { label: string; text: string }[];
  /** 이 후보가 까다로워하는 상대 픽 */
  risks: { name: string; text: string }[];
  score: number;
}
const PRIORITY = [
  "Ahri",
  "Jinx",
  "LeeSin",
  "Nautilus",
  "Aatrox",
  "Orianna",
  "Vi",
  "Caitlyn",
  "Lulu",
  "Ornn",
  "Ezreal",
  "Rakan",
  "JarvanIV",
  "Syndra",
  "Renekton",
  "Ashe",
  "Braum",
  "Viego",
  "Gnar",
  "Karma",
];
/** 챔피언의 포지션 중 상대가 아직 채우지 않은 자리가 하나라도 있으면 true. */
export const canStillBePicked = (champion: Champion, filledRoles: Role[]) =>
  champion.roles.some((r) => !filledRoles.includes(r));
export function recommend(
  draft: Draft,
  champions: Champion[],
  requestedRole?: Role,
  completedTeam: Team = "blue",
  limit = 3,
): Recommendation[] {
  const turn = TURNS[draft.selections.length] ?? {
    team: completedTeam,
    action: "pick",
  };
  const allies = teamSelections(draft, turn.team, "pick");
  const enemies = teamSelections(draft, otherTeam(turn.team), "pick");
  const selected = new Set(draft.selections.map((s) => s.championId));
  const role = requestedRole ?? nextRole(draft, champions);
  // 밴 차례: 상대가 이미 채운 포지션에서만 쓰는 챔피언은 상대가 고를 이유가 없어 제외합니다.
  const enemyRoles = enemies.flatMap((s) => s.role ?? []);
  const pool = champions.filter(
    (c) =>
      !selected.has(c.id) &&
      (turn.action !== "ban" || canStillBePicked(c, enemyRoles)) &&
      ((turn.action === "ban" && !requestedRole) || c.roles.includes(role)),
  );
  const byId = new Map(champions.map((c) => [c.id, c]));
  const hasTank = allies.some((s) =>
    byId.get(s.championId)?.tags.includes("Tank"),
  );
  const allyChampions = allies.flatMap((s) => byId.get(s.championId) ?? []);
  const suggestions = pool.map((champion) => {
    let score = Math.max(0, 25 - PRIORITY.indexOf(champion.id));
    if (!PRIORITY.includes(champion.id)) score = 0;
    const reasons: Recommendation["reasons"] = [];
    if (turn.action === "ban") {
      for (const ally of allies) {
        const counter = COUNTERS.find(
          (c) => c.pick === champion.id && c.enemy === ally.championId,
        );
        if (counter) {
          score += 100;
          reasons.push({
            label: "아군 보호",
            text: `${byId.get(ally.championId)?.name}의 플레이를 방해할 수 있는 선택지를 미리 차단해요. ${counter.reason}`,
          });
        }
      }
      for (const enemy of enemies) {
        const pair = SYNERGIES.find(
          (s) =>
            s.pair.includes(champion.id) && s.pair.includes(enemy.championId),
        );
        if (pair) {
          score += 80;
          reasons.push({
            label: "시너지 차단",
            text: `상대 ${byId.get(enemy.championId)?.name}와의 연계를 막을 수 있어요. ${pair.reason}`,
          });
        }
      }
      if (!reasons.length)
        reasons.push({
          label: "밴 고려 대상",
          text: threatFor(champion)
            ? `${threatFor(champion)!.key}에 대응하기 부담스럽다면 밴을 고려해 보세요.`
            : `${ROLE_NAMES[champion.roles[0]]}에서 상대하기 까다롭다고 느끼는지, 아군 조합을 보며 밴을 결정하세요.`,
        });
    } else {
      for (const ally of allies) {
        const pair = SYNERGIES.find(
          (s) =>
            s.pair.includes(champion.id) && s.pair.includes(ally.championId),
        );
        if (pair) {
          score += 120;
          reasons.push({
            label: `${byId.get(ally.championId)?.name} 시너지`,
            text: pair.reason,
          });
        }
      }
      for (const enemy of enemies) {
        const counter = COUNTERS.find(
          (c) => c.pick === champion.id && c.enemy === enemy.championId,
        );
        if (counter) {
          score += 90;
          reasons.push({
            label: `${byId.get(enemy.championId)?.name} 대응`,
            text: counter.reason,
          });
        }
      }
      if (!hasTank && champion.tags.includes("Tank")) {
        score += 12;
        reasons.push({
          label: "조합 보완",
          text: "현재 아군에 탱커가 없어 전방에서 버티고 교전을 시작하는 역할을 보완할 수 있어요.",
        });
      }
      // 아군이 둘 이상일 때, 조합에 비어 있는 요소를 채우는 후보를 조금 더 높게 봅니다.
      if (allyChampions.length >= 2) {
        const types = allyChampions.map(damageType);
        const mine = damageType(champion);
        if (types.every((t) => t === "physical") && mine === "magic") {
          score += 10;
          reasons.push({
            label: "피해 유형 보완",
            text: "아군이 물리 피해 위주라 마법 피해를 더해 상대의 방어 아이템 선택을 어렵게 해요.",
          });
        } else if (types.every((t) => t === "magic") && mine === "physical") {
          score += 10;
          reasons.push({
            label: "피해 유형 보완",
            text: "아군이 마법 피해 위주라 물리 피해를 더해 상대의 방어 아이템 선택을 어렵게 해요.",
          });
        }
        if (!allyChampions.some(canEngage) && canEngage(champion)) {
          score += 10;
          reasons.push({
            label: "진입 보완",
            text: "아군에 먼저 싸움을 여는 수단이 없어요. 원하는 타이밍에 교전을 시작할 수 있게 해 줘요.",
          });
        }
      }
      if (!reasons.length)
        reasons.push({
          label: `${ROLE_NAMES[role]} 후보`,
          text: `${ROLE_NAMES[role]} 자리를 채울 수 있는 선택이에요. 상대의 확정 픽과 본인의 숙련도를 함께 고려하세요.`,
        });
    }
    // 픽 후보가 상대 픽에게 약한 경우를 함께 알려 줍니다.
    const risks =
      turn.action === "pick"
        ? enemies.flatMap((enemy) => {
            const counter = COUNTERS.find(
              (c) => c.pick === enemy.championId && c.enemy === champion.id,
            );
            return counter
              ? [
                  {
                    name: byId.get(enemy.championId)?.name ?? "",
                    text: counter.reason,
                  },
                ]
              : [];
          })
        : [];
    return { champion, reasons: reasons.slice(0, 4), risks, score };
  });
  return suggestions
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.champion.name.localeCompare(b.champion.name, "ko"),
    )
    .slice(0, limit);
}

export function matchup(own: Champion, enemy: Champion) {
  const counter = COUNTERS.find(
    (c) => c.pick === own.id && c.enemy === enemy.id,
  );
  const reverse = COUNTERS.find(
    (c) => c.pick === enemy.id && c.enemy === own.id,
  );
  const threat = threatFor(enemy);
  return {
    specific: !!counter,
    headline:
      counter?.reason ??
      (reverse
        ? `주의할 상호작용: ${reverse.reason}`
        : threat
          ? `${enemy.name}의 핵심은 ${threat.key}예요. 이 스킬이 빠진 타이밍에 교환을 시작해 보세요.`
          : `${enemy.name}의 핵심 스킬을 확인하고 교환 타이밍을 잡아보세요.`),
    tips: counter?.tips.length
      ? counter.tips
      : threat
        ? [threat.advice, threat.fight]
        : [],
    warning: reverse?.reason,
    key: threat?.key,
  };
}
