import { PROFILES } from "../data/profiles";
import { SYNERGIES } from "../data/strategy";
import {
  analyzeComposition,
  canEngage,
  hasCrowdControl,
  isFrontline,
} from "./composition";
import type { Champion, Role } from "./draft";
import { playstyleFor, profileFor, responseAdvice } from "./insights";
import { ALL_COUNTERS } from "./recommend";

// 완료 화면의 조합 총평. 직접 정리한 프로필·시너지·카운터 데이터를 엮어 만든 참고 설명이며 통계가 아닙니다.

export interface ReviewPick {
  champion: Champion;
  role?: Role;
}
export interface TeamReview {
  identity: { title: string; text: string };
  timeline: { label: string; champions: Champion[]; text: string }[];
  synergies: { names: string; reason: string }[];
  laneLinks: { label: string; names: string; text: string; registered: boolean }[];
  keyPlayers: { label: string; champion: Champion; text: string }[];
  edges: { own: Champion; enemy: Champion; reason: string }[];
  threats: { own: Champion; enemy: Champion; reason: string }[];
  enemyPrep: { label: string; names: string; text: string }[];
  winCondition: string[];
}

const TIMING_RANK = { E: 0, M: 1, L: 2 } as const;
const timingOf = (c: Champion) => PROFILES[c.id]?.[0] ?? "M";
const names = (list: Champion[]) => list.map((c) => c.name).join(", ");
const averageTiming = (list: Champion[]) =>
  list.reduce((sum, c) => sum + TIMING_RANK[timingOf(c)], 0) /
  Math.max(1, list.length);

function identityOf(team: Champion[]) {
  const report = analyzeComposition(team);
  const count = (timing: "E" | "M" | "L") =>
    team.filter((c) => timingOf(c) === timing).length;
  const assassins = team.filter((c) => c.tags.includes("Assassin"));
  const marksmen = team.filter((c) => c.tags.includes("Marksman"));
  if (report.engage.length >= 3 && report.crowdControl.length >= 3)
    return {
      title: "돌진 한타 조합",
      text: `${names(report.engage)}가 연달아 진입해 한 번에 싸움을 끝내는 조합이에요. 진입 순서를 미리 정하고, 군중 제어를 한 명에게 겹쳐 넣으세요.`,
    };
  if (count("L") >= 3)
    return {
      title: "후반 성장 조합",
      text: `${names(team.filter((c) => timingOf(c) === "L"))}가 아이템을 갖출수록 강해져요. 초반에는 무리한 교전을 피하고 성장과 시야에 집중하세요.`,
    };
  if (count("E") >= 3)
    return {
      title: "초반 주도권 조합",
      text: `${names(team.filter((c) => timingOf(c) === "E"))}가 초반부터 강해요. 라인 주도권으로 오브젝트를 먼저 챙기고, 격차를 벌려 빠르게 끝내야 해요.`,
    };
  if (assassins.length >= 2)
    return {
      title: "끊어먹기 조합",
      text: `${names(assassins)}가 혼자 떨어진 상대를 노리는 조합이에요. 정면 한타보다 시야를 지우고 한 명씩 잘라낸 뒤 수적 우위로 싸우세요.`,
    };
  if (report.engage.length <= 1 && report.crowdControl.length >= 3)
    return {
      title: "받아치기 조합",
      text: "먼저 싸움을 여는 수단은 적지만 군중 제어가 넉넉해요. 좁은 길목에서 상대의 진입을 기다렸다가 들어온 챔피언부터 묶어 잡으세요.",
    };
  if (report.frontline.length >= 2 && marksmen.length >= 1)
    return {
      title: "앞라인과 원거리 딜러 조합",
      text: `${names(report.frontline)}가 앞에서 버티고 ${names(marksmen)}가 뒤에서 꾸준히 피해를 넣는 정석 구도예요. 딜러가 끝까지 살아 있는 것이 가장 중요해요.`,
    };
  return {
    title: "균형 잡힌 조합",
    text: "한쪽으로 치우치지 않아 상황에 맞춰 싸울 수 있어요. 대신 뚜렷한 강점이 덜하니, 상대 조합의 약한 시간대와 약한 자리를 골라 싸움을 거세요.",
  };
}

function timelineOf(team: Champion[]): TeamReview["timeline"] {
  const plans = {
    E: [
      "초반",
      "가 강한 시간대예요. 라인전 교환과 첫 오브젝트 싸움에서 적극적으로 이득을 보세요.",
      "초반에 뚜렷하게 강한 챔피언이 없어요. 손해를 줄이며 안전하게 성장하세요.",
    ],
    M: [
      "중반",
      "가 핵심 스킬과 아이템을 갖추는 시간대예요. 뭉쳐서 오브젝트와 타워 싸움을 유도하세요.",
      "중반에 힘이 빠지는 구간이 있어요. 이 시간대의 오브젝트 싸움은 신중하게 고르세요.",
    ],
    L: [
      "후반",
      "가 가장 위협적인 시간대예요. 이 챔피언들을 지키는 진형으로 한타를 치르세요.",
      "후반으로 갈수록 힘이 덜 늘어요. 경기를 길게 끌지 말고 유리할 때 끝내세요.",
    ],
  } as const;
  return (["E", "M", "L"] as const).map((timing) => {
    const champions = team.filter((c) => timingOf(c) === timing);
    const [label, strong, none] = plans[timing];
    return {
      label,
      champions,
      text: champions.length ? `${names(champions)}${strong}` : none,
    };
  });
}

function laneLinksOf(picks: ReviewPick[]): TeamReview["laneLinks"] {
  const byRole = (role: Role) => picks.find((p) => p.role === role)?.champion;
  const pairs: [string, Role, Role][] = [
    ["봇 듀오", "ADC", "SUPPORT"],
    ["미드–정글", "MID", "JUNGLE"],
    ["탑–정글", "TOP", "JUNGLE"],
  ];
  return pairs.flatMap(([label, roleA, roleB]): TeamReview["laneLinks"] => {
    const a = byRole(roleA);
    const b = byRole(roleB);
    if (!a || !b) return [];
    const registered = SYNERGIES.find(
      (s) => s.pair.includes(a.id) && s.pair.includes(b.id),
    );
    const pairNames = `${a.name} + ${b.name}`;
    if (registered)
      return [
        { label, names: pairNames, text: registered.reason, registered: true },
      ];
    const engager = [b, a].find(canEngage);
    const controllers = [a, b].filter(hasCrowdControl);
    const text = engager
      ? `${engager.name}가 먼저 들어가면 ${engager === a ? b.name : a.name}가 바로 따라붙어 피해를 넣는 구도예요. 진입 신호를 미리 맞춰 두세요.`
      : controllers.length === 2
        ? "둘 다 군중 제어가 있어, 한 명을 묶으면 다음 군중 제어를 이어 넣어 길게 잡아둘 수 있어요."
        : controllers.length === 1
          ? `${controllers[0].name}의 군중 제어가 맞은 순간이 ${controllers[0] === a ? b.name : a.name}가 스킬을 쏟을 타이밍이에요.`
          : "확정 군중 제어가 없는 구도예요. 먼저 걸기보다 상대의 주요 스킬이 빠진 뒤 받아치세요.";
    return [{ label, names: pairNames, text, registered: false }];
  });
}

function keyPlayersOf(picks: ReviewPick[]): TeamReview["keyPlayers"] {
  const team = picks.map((p) => p.champion);
  const describe = (c: Champion) =>
    playstyleFor(c)?.role ?? profileFor(c)?.strength ?? "";
  const players: TeamReview["keyPlayers"] = [];
  const carry =
    picks.find((p) => p.role === "ADC")?.champion ??
    team.find((c) => c.tags.includes("Marksman")) ??
    [...team].sort(
      (a, b) => TIMING_RANK[timingOf(b)] - TIMING_RANK[timingOf(a)],
    )[0];
  if (carry)
    players.push({ label: "핵심 딜러", champion: carry, text: describe(carry) });
  const engagers = team.filter(canEngage);
  const initiator = engagers.find(isFrontline) ?? engagers[0];
  if (initiator && initiator !== carry)
    players.push({
      label: "싸움을 여는 역할",
      champion: initiator,
      text: describe(initiator),
    });
  const support = picks.find((p) => p.role === "SUPPORT")?.champion;
  if (support && support !== initiator && support !== carry)
    players.push({
      label: "딜러를 돕는 역할",
      champion: support,
      text: describe(support),
    });
  return players;
}

export function reviewTeam(
  picks: ReviewPick[],
  enemyPicks: ReviewPick[],
): TeamReview {
  const team = picks.map((p) => p.champion);
  const enemies = enemyPicks.map((p) => p.champion);
  const ids = team.map((c) => c.id);
  const byName = (id: string) => [...team, ...enemies].find((c) => c.id === id)!;
  const matchups = (mine: Champion[], theirs: Champion[]) =>
    ALL_COUNTERS.filter(
      (c) =>
        mine.some((m) => m.id === c.pick) && theirs.some((t) => t.id === c.enemy),
    );
  const prep = new Map<string, { names: string[]; text: string }>();
  for (const enemy of enemies)
    for (const advice of responseAdvice(enemy)) {
      const entry = prep.get(advice.label) ?? { names: [], text: advice.text };
      entry.names.push(enemy.name);
      prep.set(advice.label, entry);
    }
  const mine = analyzeComposition(team);
  const theirs = analyzeComposition(enemies);
  const gap = averageTiming(team) - averageTiming(enemies);
  const winCondition = [
    gap <= -0.4
      ? "상대보다 강한 시점이 빨라요. 초·중반에 오브젝트와 타워로 격차를 벌리고, 경기를 길게 끌지 마세요."
      : gap >= 0.4
        ? "상대보다 후반이 강해요. 초반 교전은 피하고 손해를 줄이면, 시간이 갈수록 한타가 유리해져요."
        : "두 팀의 강한 시점이 비슷해요. 핵심 군중 제어를 먼저 맞히는 쪽이 한타를 가져갈 가능성이 커요.",
  ];
  if (mine.engage.length === 0 && theirs.engage.length >= 2)
    winCondition.push(
      `싸움을 여는 쪽은 상대(${names(theirs.engage)})예요. 시야를 넓게 잡고, 진입을 받아칠 자리를 먼저 차지하세요.`,
    );
  else if (mine.engage.length >= 2 && theirs.engage.length === 0)
    winCondition.push(
      `싸움을 거는 주도권이 우리에게 있어요. ${names(mine.engage)}의 진입 각이 나오는 좁은 지형에서 싸움을 여세요.`,
    );
  if (theirs.frontline.length === 0 && enemies.length)
    winCondition.push(
      "상대에 전방 탱커가 없어요. 앞에서 막아 줄 챔피언이 없으니 딜러에게 바로 닿는 진입이 잘 통해요.",
    );
  if (mine.frontline.length === 0)
    winCondition.push(
      "우리 팀에 전방 탱커가 없어요. 정면에서 길게 싸우기보다 짧게 치고 빠지는 교전을 고르세요.",
    );
  return {
    identity: identityOf(team),
    timeline: timelineOf(team),
    synergies: SYNERGIES.filter((s) => s.pair.every((id) => ids.includes(id))).map(
      (s) => ({
        names: s.pair.map((id) => byName(id).name).join(" + "),
        reason: s.reason,
      }),
    ),
    laneLinks: laneLinksOf(picks),
    keyPlayers: keyPlayersOf(picks),
    edges: matchups(team, enemies).map((c) => ({
      own: byName(c.pick),
      enemy: byName(c.enemy),
      reason: c.reason,
    })),
    threats: matchups(enemies, team).map((c) => ({
      own: byName(c.enemy),
      enemy: byName(c.pick),
      reason: c.reason,
    })),
    enemyPrep: [...prep].map(([label, entry]) => ({
      label,
      names: entry.names.join(", "),
      // 여러 명에게 해당하면 첫 챔피언 이름으로 시작하는 문장을 일반화합니다.
      text:
        entry.names.length > 1 && entry.text.startsWith(`${entry.names[0]}의 `)
          ? entry.text.replace(`${entry.names[0]}의 `, "이 챔피언들의 ")
          : entry.text,
    })),
    winCondition,
  };
}
